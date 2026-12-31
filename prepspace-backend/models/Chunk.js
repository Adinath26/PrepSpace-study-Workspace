const mongoose = require("mongoose");

// One retrievable passage. userId and notebookId are copied from the parent
// document so that Atlas Vector Search can pre-filter on them.
const ChunkSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    notebookId: { type: mongoose.Schema.Types.ObjectId, ref: "Notebook", required: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: "Document", required: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    textHash: { type: String, required: true },
    pageNumber: { type: Number, required: true },
    embedding: { type: [Number], required: true },
    embeddingModel: { type: String, required: true },
    embeddingDimensions: { type: Number, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
ChunkSchema.index({ userId: 1, documentId: 1 });
ChunkSchema.index({ userId: 1, textHash: 1 });

module.exports = mongoose.model("Chunk", ChunkSchema, "chunks");
