// Vector similarity search. Every query is filtered by userId AND documentId.
const mongoose = require("mongoose");
const Chunk = require("../models/Chunk");
const { env } = require("../config/env");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");

const PROJECTION = { documentId: 1, userId: 1, chunkIndex: 1, pageNumber: 1, text: 1 };
const oid = (id) => new mongoose.Types.ObjectId(String(id));

/** Atlas reports cosine similarity rescaled to [0,1]; the exact backend matches it. */
function cosineScore(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return (1 + dot / (Math.sqrt(na * nb) || 1)) / 2;
}

function buildPipeline({ userId, documentIds, queryVector, limit, numCandidates, index }) {
  return [
    {
      $vectorSearch: {
        index,
        path: "embedding",
        queryVector,
        numCandidates: Math.max(numCandidates, limit),
        limit,
        filter: {
          userId: oid(userId),
          documentId: { $in: documentIds.map(oid) },
          embeddingModel: env().EMBEDDING_MODEL,
        },
      },
    },
    { $project: { ...PROJECTION, score: { $meta: "vectorSearchScore" } } },
  ];
}

async function search({ userId, documentIds, queryVector, limit }) {
  if (!userId) throw new Error("vector search requires a userId");
  if (!documentIds.length) return [];
  const config = env();

  if (config.VECTOR_SEARCH_BACKEND === "exact") {
    // Brute force in Node. For local MongoDB without Atlas, and small corpora.
    const chunks = await Chunk.find({
      userId,
      documentId: { $in: documentIds },
      embeddingModel: config.EMBEDDING_MODEL,
      embeddingDimensions: queryVector.length,
    })
      .select({ ...PROJECTION, embedding: 1 })
      .lean();
    return chunks
      .map(({ embedding, ...c }) => ({ ...c, score: cosineScore(queryVector, embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  try {
    return await Chunk.aggregate(
      buildPipeline({
        userId,
        documentIds,
        queryVector,
        limit,
        numCandidates: config.RAG_NUM_CANDIDATES,
        index: config.VECTOR_INDEX_NAME,
      })
    );
  } catch (err) {
    logger.error("vector_search_failed", { code: err.code, name: err.name });
    throw new ApiError(503, "Vector search failed. Check the Atlas index (see SETUP_GUIDE.md).");
  }
}

module.exports = { search, buildPipeline, cosineScore };
