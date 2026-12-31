const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;

const SourceSchema = new mongoose.Schema(
  {
    id: Number, // the n in [Sn]
    chunkId: ObjectId,
    documentId: ObjectId,
    documentName: String,
    pageNumber: Number,
    snippet: String,
  },
  { _id: false }
);

const MessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
    sources: { type: [SourceSchema], default: undefined },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const ChatHistorySchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    // Set for a single-document chat; older conversations only have this.
    documentId: { type: ObjectId, ref: "Document" },
    // Set for chats across several documents of a notebook.
    notebookId: { type: ObjectId, ref: "Notebook" },
    messages: { type: [MessageSchema], default: [] },
  },
  { timestamps: true }
);

ChatHistorySchema.index({ userId: 1, documentId: 1, updatedAt: -1 });
ChatHistorySchema.index({ userId: 1, notebookId: 1, updatedAt: -1 });

module.exports = mongoose.model("ChatHistory", ChatHistorySchema);
