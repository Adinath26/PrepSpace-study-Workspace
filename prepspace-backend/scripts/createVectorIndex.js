#!/usr/bin/env node
// Creates the Atlas Vector Search index from your .env settings.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { env } = require("../config/env");
const Chunk = require("../models/Chunk");
const definition = require("../config/vectorIndex");

(async () => {
  const config = env();
  await connectDB();
  await Chunk.createCollection().catch(() => {});
  await Chunk.createIndexes();
  await Chunk.collection.createSearchIndex({
    name: config.VECTOR_INDEX_NAME,
    type: "vectorSearch",
    definition: definition(config.EMBEDDING_DIMENSIONS),
  });
  console.log(`Requested index "${config.VECTOR_INDEX_NAME}". Wait until Atlas shows it as Active.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
