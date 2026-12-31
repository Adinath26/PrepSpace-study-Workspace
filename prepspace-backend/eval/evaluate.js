#!/usr/bin/env node
/*
 * Compares retrieval methods on a labelled dataset.
 *   node eval/evaluate.js --modes legacy,keyword                 (no API key, no database)
 *   node eval/evaluate.js                                        (all modes, Gemini key, exact search)
 *   node eval/evaluate.js --backend atlas                        (real Atlas Vector Search)
 *   node eval/evaluate.js --answers                              (also end-to-end latency and tokens)
 * Options: --k 4 --dataset file.json --docs dir-of-pdfs --min-score 0.55
 */
require("dotenv").config();
const fs = require("fs");
const os = require("os");
const path = require("path");
const { parseArgs } = require("util");

const { values: args } = parseArgs({
  options: {
    modes: { type: "string", default: "legacy,keyword,semantic,hybrid" },
    backend: { type: "string", default: "memory" },
    k: { type: "string", default: "4" },
    dataset: { type: "string", default: path.join(__dirname, "dataset.json") },
    docs: { type: "string" },
    "min-score": { type: "string" },
    answers: { type: "boolean", default: false },
  },
});

// Placeholders so that offline modes run without a configured server.
process.env.MONGODB_URI ||= "mongodb://unused";
process.env.JWT_SECRET ||= "evaluation-only-placeholder";
process.env.LOG_LEVEL ||= "warn";
if (args["min-score"]) process.env.RAG_MIN_VECTOR_SCORE = args["min-score"];

const { env } = require("../config/env");
const { extractPages } = require("../services/pdfService");
const { chunkPages } = require("../services/chunkingService");
const { bm25, legacyRank } = require("../services/keywordService");
const { retrieve, reciprocalRankFusion } = require("../services/retrievalService");
const { cosineScore } = require("../services/vectorSearchService");
const embedding = require("../services/embeddingService");
const { scoreQuestion, mean, percentile } = require("./metrics");
const { makePdf } = require("../lib/simplePdf");
const corpus = require("./corpus");

function documentFiles() {
  let dir = args.docs;
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "prepspace-eval-"));
    for (const [name, pages] of Object.entries(corpus)) fs.writeFileSync(path.join(dir, name), makePdf(pages));
  }
  return fs.readdirSync(dir).filter((f) => f.endsWith(".pdf")).map((f) => path.join(dir, f));
}

async function main() {
  const config = env();
  const k = Number(args.k);
  const modes = args.modes.split(",");
  const atlas = args.backend === "atlas";
  const needsKey = atlas || args.answers || modes.some((m) => m === "semantic" || m === "hybrid");
  if (needsKey && !config.GEMINI_API_KEY) {
    throw new Error("Set GEMINI_API_KEY, or run with --modes legacy,keyword");
  }
  const { questions } = JSON.parse(fs.readFileSync(args.dataset, "utf8"));

  const chunks = [];
  for (const file of documentFiles()) {
    const { pages } = await extractPages(file);
    const name = path.basename(file);
    for (const c of chunkPages(pages, { chunkSize: config.CHUNK_SIZE, overlap: config.CHUNK_OVERLAP })) {
      chunks.push({ ...c, _id: `${name}:${c.chunkIndex}`, document: name, page: c.pageNumber });
    }
  }

  let index = null; // Atlas fixture
  if (needsKey && modes.some((m) => m === "semantic" || m === "hybrid")) {
    for (const name of new Set(chunks.map((c) => c.document))) {
      const own = chunks.filter((c) => c.document === name);
      for (let i = 0; i < own.length; i += config.EMBEDDING_BATCH_SIZE) {
        const batch = own.slice(i, i + config.EMBEDDING_BATCH_SIZE);
        const vectors = await embedding.embedDocuments(batch, name);
        batch.forEach((c, j) => (c.embedding = vectors[j]));
      }
    }
  }
  if (atlas) index = await seedAtlas(chunks);

  try {
    const rows = [];
    for (const mode of modes) {
      const perQuestion = [];
      for (const item of questions) {
        const started = performance.now();
        const results = await run(mode, item.question, chunks, k, index);
        const latency = performance.now() - started;
        const row = { ...scoreQuestion(results, item, k), latency };
        if (args.answers) Object.assign(row, await answer(item.question, results, latency));
        perQuestion.push(row);
      }
      const col = (name) => perQuestion.map((r) => r[name]);
      rows.push({
        mode,
        [`Recall@${k}`]: +mean(col("recall")).toFixed(3),
        [`Precision@${k}`]: +mean(col("precision")).toFixed(3),
        MRR: +mean(col("reciprocalRank")).toFixed(3),
        "retrieval p50 ms": +percentile(col("latency"), 50).toFixed(2),
        "retrieval p95 ms": +percentile(col("latency"), 95).toFixed(2),
        ...(args.answers && {
          "end-to-end p50 ms": Math.round(percentile(col("total"), 50)),
          "mean tokens": Math.round(mean(col("tokens"))),
        }),
      });
    }

    console.table(rows);
    const report = {
      measuredAt: new Date().toISOString(),
      backend: args.backend,
      k,
      questions: questions.length,
      chunks: chunks.length,
      embeddingModel: needsKey ? config.EMBEDDING_MODEL : null,
      note: "Measured on this dataset and machine only.",
      rows,
    };
    const out = path.join(__dirname, "results");
    fs.mkdirSync(out, { recursive: true });
    const file = path.join(out, `${report.measuredAt.replace(/[:.]/g, "-")}.json`);
    fs.writeFileSync(file, JSON.stringify(report, null, 2));
    console.log(`Saved ${path.relative(process.cwd(), file)}`);
  } finally {
    await index?.cleanup();
  }
}

async function run(mode, question, chunks, k, index) {
  if (mode === "legacy") return legacyRank(chunks, question, { limit: k });
  if (index) return index.search(mode, question, k);

  const config = env();
  const candidates = Math.max(config.RAG_CANDIDATES, k);
  const rankings = [];
  if (mode !== "semantic") rankings.push(bm25(chunks, question, { limit: candidates }));
  if (mode !== "keyword") {
    const vector = await embedding.embedQuery(question);
    rankings.push(
      chunks
        .map((c) => ({ ...c, score: cosineScore(vector, c.embedding) }))
        .filter((c) => c.score >= config.RAG_MIN_VECTOR_SCORE)
        .sort((a, b) => b.score - a.score)
        .slice(0, candidates)
    );
  }
  return (rankings.length > 1 ? reciprocalRankFusion(rankings, config.RRF_K) : rankings[0]).slice(0, k);
}

/** Temporary chunks under a throwaway user id, queried through the production code path. */
async function seedAtlas(chunks) {
  const mongoose = require("mongoose");
  const Chunk = require("../models/Chunk");
  const config = env();
  process.env.VECTOR_SEARCH_BACKEND = "atlas";
  require("../config/env").resetEnv();
  await mongoose.connect(config.MONGODB_URI);

  const userId = new mongoose.Types.ObjectId();
  const notebookId = new mongoose.Types.ObjectId();
  const ids = new Map([...new Set(chunks.map((c) => c.document))].map((n) => [n, new mongoose.Types.ObjectId()]));
  const names = new Map([...ids].map(([n, id]) => [String(id), n]));
  const cleanup = async () => {
    await Chunk.deleteMany({ userId });
    await mongoose.disconnect();
  };

  try {
    await Chunk.insertMany(
      chunks.map((c) => ({
        userId,
        notebookId,
        documentId: ids.get(c.document),
        chunkIndex: c.chunkIndex,
        pageNumber: c.page,
        text: c.text,
        textHash: c.textHash,
        embedding: c.embedding || [0],
        embeddingModel: config.EMBEDDING_MODEL,
        embeddingDimensions: config.EMBEDDING_DIMENSIONS,
      }))
    );
    // Atlas indexes new documents asynchronously. Wait until they are all searchable.
    if (chunks[0].embedding) {
      const search = require("../services/vectorSearchService").search;
      const probe = { userId, documentIds: [...ids.values()], queryVector: chunks[0].embedding, limit: chunks.length };
      for (let i = 0; (await search(probe)).length < chunks.length; i += 1) {
        if (i > 60) throw new Error("Atlas index did not return the test chunks. Is it created and Active?");
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  } catch (err) {
    await cleanup();
    throw err;
  }

  return {
    cleanup,
    search: async (mode, question, k) => {
      const results = await retrieve({ userId: String(userId), documentIds: [...ids.values()] }, question, { mode, topK: k });
      return results.map((c) => ({ ...c, document: names.get(String(c.documentId)), page: c.pageNumber }));
    },
  };
}

async function answer(question, results, retrievalMs) {
  const gemini = require("../services/geminiService");
  const { buildPrompt, SYSTEM_PROMPT } = require("../services/ragService");
  if (!results.length) return { total: retrievalMs, tokens: 0 };
  const started = performance.now();
  const { usage } = await gemini.generate({
    system: SYSTEM_PROMPT,
    prompt: buildPrompt({ question, chunks: results, history: [] }),
    maxOutputTokens: 3000,
  });
  return { total: retrievalMs + performance.now() - started, tokens: usage?.totalTokens || 0 };
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
