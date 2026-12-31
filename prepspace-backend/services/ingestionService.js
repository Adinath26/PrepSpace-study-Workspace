// PDF -> pages -> chunks -> embeddings -> chunk collection, plus cleanup.
const fs = require("fs/promises");
const path = require("path");
const Document = require("../models/Document");
const Chunk = require("../models/Chunk");
const ChatHistory = require("../models/ChatHistory");
const Flashcard = require("../models/Flashcard");
const Quiz = require("../models/Quiz");
const { env } = require("../config/env");
const { UPLOAD_DIR } = require("../config/multer");
const pdfService = require("./pdfService");
const { chunkPages } = require("./chunkingService");
const embedding = require("./embeddingService");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");

const filePathOf = (document) => path.join(UPLOAD_DIR, path.basename(document.fileUrl));

const setStatus = (id, fields) => Document.updateOne({ _id: id }, fields);

/**
 * Chunks are saved batch by batch. If a later batch fails (quota, network) the
 * document is marked failed; a retry reuses every embedding already stored.
 * Retrieval only searches "ready" documents, so partial chunks are never used.
 */
async function processDocument(documentId) {
  const started = performance.now();
  const config = env();
  const document = await Document.findById(documentId).lean();
  if (!document) return;

  try {
    await setStatus(documentId, { status: "processing", processingError: "" });

    const { pages, pageCount } = await pdfService.extractPages(filePathOf(document));
    const chunks = chunkPages(pages, { chunkSize: config.CHUNK_SIZE, overlap: config.CHUNK_OVERLAP });
    const characters = pages.reduce((s, p) => s + p.text.length, 0);

    if (characters < 40) {
      await Chunk.deleteMany({ documentId });
      await setStatus(documentId, {
        status: "failed",
        textExtractionStatus: "empty",
        pageCount,
        chunkCount: 0,
        processingError: "No selectable text found. Scanned PDFs need OCR, which isn't supported.",
      });
      return;
    }
    if (chunks.length > config.MAX_CHUNKS_PER_DOCUMENT) {
      throw new ApiError(413, "This PDF is too large to index. Split it into smaller files.");
    }

    // The title is part of the embedded text, so it is part of the reuse key too.
    const keyed = chunks.map((c) => ({ ...c, textHash: `${c.textHash}:${document.title}` }));
    const existing = await Chunk.find({
      userId: document.userId,
      textHash: { $in: keyed.map((c) => c.textHash) },
      embeddingModel: config.EMBEDDING_MODEL,
      embeddingDimensions: config.EMBEDDING_DIMENSIONS,
    })
      .select({ textHash: 1, embedding: 1 })
      .lean();
    const reusable = new Map(existing.map((c) => [c.textHash, c.embedding]));

    const base = {
      userId: document.userId,
      notebookId: document.notebookId,
      documentId: document._id,
      embeddingModel: config.EMBEDDING_MODEL,
      embeddingDimensions: config.EMBEDDING_DIMENSIONS,
    };
    const toRow = (chunk, vector) => ({ ...base, ...chunk, embedding: vector });

    await Chunk.deleteMany({ documentId });
    const reused = keyed.filter((c) => reusable.has(c.textHash));
    if (reused.length) await Chunk.insertMany(reused.map((c) => toRow(c, reusable.get(c.textHash))));

    const missing = keyed.filter((c) => !reusable.has(c.textHash));
    for (let i = 0; i < missing.length; i += config.EMBEDDING_BATCH_SIZE) {
      if (!(await Document.exists({ _id: documentId }))) break; // deleted meanwhile
      const batch = missing.slice(i, i + config.EMBEDDING_BATCH_SIZE);
      const vectors = await embedding.embedDocuments(batch, document.title);
      await Chunk.insertMany(batch.map((c, j) => toRow(c, vectors[j])));
    }

    const update = await setStatus(documentId, {
      status: "ready",
      textExtractionStatus: "success",
      pageCount,
      chunkCount: chunks.length,
      embeddingModel: config.EMBEDDING_MODEL,
      embeddingDimensions: config.EMBEDDING_DIMENSIONS,
      processedAt: new Date(),
    });
    if (!update.matchedCount) await Chunk.deleteMany({ documentId });
    // Drop the pre-upgrade copies of the text now that chunks exist.
    await Document.collection.updateOne(
      { _id: document._id },
      { $unset: { extractedText: "", chunks: "", storagePath: "" } }
    );

    logger.info("document_processed", {
      documentId: String(documentId),
      pages: pageCount,
      chunks: chunks.length,
      embedded: missing.length,
      reused: reused.length,
      ms: Math.round(performance.now() - started),
    });
  } catch (err) {
    logger.error("document_processing_failed", {
      documentId: String(documentId),
      status: err.statusCode,
      name: err.name,
    });
    await setStatus(documentId, {
      status: "failed",
      processingError: err.statusCode ? err.message : "Couldn't process this PDF. It may be damaged or protected.",
    });
  }
}

// One document at a time keeps us inside free-tier embedding rate limits.
// An in-process queue is enough for a single server instance.
const queued = new Set();
let tail = Promise.resolve();
function enqueue(documentId) {
  const id = String(documentId);
  if (queued.has(id)) return false;
  queued.add(id);
  tail = tail
    .then(() => processDocument(id))
    .catch((err) => logger.error("queue_error", { name: err.name }))
    .finally(() => queued.delete(id));
  return true;
}
const idle = () => tail;

/** Jobs don't survive a restart, so say so instead of showing "processing" forever. */
const failInterrupted = () =>
  Document.updateMany(
    { status: { $in: ["uploading", "processing"] } },
    { status: "failed", processingError: "Processing was interrupted by a server restart. Retry it." }
  );

/** Removes files, chunks and everything derived from the given documents. */
async function removeDocuments(userId, documents) {
  const ids = documents.map((d) => d._id);
  if (!ids.length) return;
  // Chunks first: they hold the text and must never outlive their document.
  await Chunk.deleteMany({ userId, documentId: { $in: ids } });
  await Promise.all([
    ChatHistory.deleteMany({ userId, documentId: { $in: ids } }),
    ChatHistory.updateMany(
      { userId, "messages.sources.documentId": { $in: ids } },
      { $pull: { "messages.$[m].sources": { documentId: { $in: ids } } } },
      { arrayFilters: [{ "m.sources": { $type: "array" } }] }
    ),
    Flashcard.deleteMany({ userId, documentId: { $in: ids } }),
    Quiz.deleteMany({ userId, documentId: { $in: ids } }),
  ]);
  await Document.deleteMany({ userId, _id: { $in: ids } });
  await Promise.all(documents.map((d) => fs.rm(filePathOf(d), { force: true })));
}

module.exports = { processDocument, enqueue, idle, failInterrupted, removeDocuments, filePathOf };
