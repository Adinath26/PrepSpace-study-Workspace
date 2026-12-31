// Keyword, semantic and hybrid retrieval over a set of already-authorised documents.
const Chunk = require("../models/Chunk");
const { env } = require("../config/env");
const { bm25, tokenize } = require("./keywordService");
const vectorSearch = require("./vectorSearchService");
const embedding = require("./embeddingService");

/**
 * Reciprocal Rank Fusion: score = sum over rankings of 1 / (k + rank).
 * Only ranks are used, so BM25 and cosine scores need no calibration.
 */
function reciprocalRankFusion(rankings, k = 60) {
  const fused = new Map();
  for (const ranking of rankings) {
    ranking.forEach((item, i) => {
      const id = String(item._id);
      const entry = fused.get(id) || { ...item, score: 0 };
      entry.score += 1 / (k + i + 1);
      fused.set(id, entry);
    });
  }
  return [...fused.values()].sort((a, b) => b.score - a.score || String(a._id).localeCompare(String(b._id)));
}

function jaccard(a, b) {
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return shared / (a.size + b.size - shared || 1);
}

/** Drops near-duplicates, then keeps at most topK within the context budget. */
function selectContext(ranked, { topK, maxChars, duplicateThreshold = 0.85 }) {
  const picked = [];
  const sets = [];
  let used = 0;
  for (const chunk of ranked) {
    if (picked.length >= topK) break;
    const set = new Set(tokenize(chunk.text));
    if (sets.some((s) => jaccard(s, set) >= duplicateThreshold)) continue;
    if (used + chunk.text.length > maxChars) continue;
    picked.push(chunk);
    sets.push(set);
    used += chunk.text.length;
  }
  return picked;
}

/**
 * @param scope.userId       authenticated user
 * @param scope.documentIds  ids already verified to belong to that user
 */
async function retrieve({ userId, documentIds }, query, options = {}) {
  if (!userId) throw new Error("retrieval requires a userId");
  if (!documentIds?.length) return [];

  const config = env();
  const mode = options.mode || config.RETRIEVAL_MODE;
  const topK = options.topK || config.RAG_TOP_K;
  const candidates = Math.max(config.RAG_CANDIDATES, topK);
  const rankings = [];

  if (mode !== "semantic") {
    const chunks = await Chunk.find({ userId, documentId: { $in: documentIds } })
      .select({ documentId: 1, userId: 1, chunkIndex: 1, pageNumber: 1, text: 1 })
      .lean();
    rankings.push(bm25(chunks, query, { limit: candidates }));
  }
  if (mode !== "keyword") {
    const queryVector = await embedding.embedQuery(query, options.signal);
    const hits = await vectorSearch.search({ userId, documentIds, queryVector, limit: candidates });
    rankings.push(hits.filter((h) => h.score >= config.RAG_MIN_VECTOR_SCORE));
  }

  const ranked = rankings.length > 1 ? reciprocalRankFusion(rankings, config.RRF_K) : rankings[0];

  // Defence in depth: nothing outside the authorised scope gets through.
  const allowed = new Set(documentIds.map(String));
  const scoped = ranked.filter(
    (c) => String(c.userId) === String(userId) && allowed.has(String(c.documentId))
  );
  return selectContext(scoped, { topK, maxChars: options.maxChars || config.RAG_MAX_CONTEXT_CHARS });
}

module.exports = { retrieve, reciprocalRankFusion, selectContext };
