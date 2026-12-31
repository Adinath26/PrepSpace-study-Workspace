const mongoose = require("mongoose");

const DocumentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    notebookId: { type: mongoose.Schema.Types.ObjectId, ref: "Notebook", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    originalFileName: { type: String, required: true },
    // "/uploads/<uuid>.pdf". Only the file name is used; files are served
    // through the authenticated /api/documents/:id/file route.
    fileUrl: { type: String, required: true },
    fileSize: { type: Number, default: 0 },
    mimeType: { type: String, default: "application/pdf" },

    // No default: records created before semantic search have no status, and
    // the UI offers to index them.
    status: { type: String, enum: ["uploading", "processing", "ready", "failed"] },
    processingError: { type: String, default: "" },
    textExtractionStatus: {
      type: String,
      enum: ["pending", "success", "empty", "failed"],
      default: "pending",
    },
    pageCount: { type: Number, default: 0 },
    chunkCount: { type: Number, default: 0 },
    embeddingModel: { type: String, default: "" },
    embeddingDimensions: { type: Number, default: 0 },
    processedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    // Older records still hold these fields. Never send them to the client.
    toJSON: {
      transform: (doc, ret) => {
        delete ret.extractedText;
        delete ret.chunks;
        delete ret.storagePath;
        return ret;
      },
    },
  }
);

DocumentSchema.index({ userId: 1, notebookId: 1, createdAt: -1 });

module.exports = mongoose.model("Document", DocumentSchema);
