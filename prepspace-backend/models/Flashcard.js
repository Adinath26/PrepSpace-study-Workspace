const mongoose = require("mongoose");

const CardSchema = new mongoose.Schema(
  {
    question: { type: String, required: true },
    answer: { type: String, required: true },
  },
  { _id: true }
);

const FlashcardSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    // documentId for a single-document set, notebookId for a multi-document one.
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: "Document", index: true },
    notebookId: { type: mongoose.Schema.Types.ObjectId, ref: "Notebook", index: true },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },
    cards: {
      type: [CardSchema],
      default: [],
      validate: {
        validator: (arr) => arr.length > 0,
        message: "A flashcard set needs at least one card.",
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Flashcard", FlashcardSchema);
