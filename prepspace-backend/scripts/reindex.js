#!/usr/bin/env node
// Indexes documents uploaded before the RAG upgrade, or re-indexes after a
// model / chunk-size change.   node scripts/reindex.js [--all]
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { env } = require("../config/env");
const Document = require("../models/Document");
const Chunk = require("../models/Chunk");
const { processDocument } = require("../services/ingestionService");

(async () => {
  const config = env();
  await connectDB();
  await Chunk.syncIndexes();
  const filter = process.argv.includes("--all")
    ? {}
    : {
        $or: [
          { status: { $ne: "ready" } },
          { status: { $exists: false } },
          { embeddingModel: { $ne: config.EMBEDDING_MODEL } },
          { embeddingDimensions: { $ne: config.EMBEDDING_DIMENSIONS } },
        ],
      };
  // .lean() so that missing fields on old records aren't hidden by schema defaults.
  const documents = await Document.find(filter).select("_id").lean();
  console.log(`${documents.length} document(s) to index`);
  let failed = 0;
  for (const [i, { _id }] of documents.entries()) {
    await processDocument(_id);
    const { status, processingError } = await Document.findById(_id).lean();
    if (status !== "ready") failed += 1;
    console.log(`[${i + 1}/${documents.length}] ${_id} ${status} ${processingError || ""}`);
  }
  await mongoose.disconnect();
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
