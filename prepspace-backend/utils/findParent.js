const Document = require("../models/Document");
const Notebook = require("../models/Notebook");
const ApiError = require("./ApiError");

/** The owned document (or notebook) that saved study material belongs to. */
module.exports = async function findParent(userId, documentId, notebookId) {
  const parent = documentId
    ? await Document.findOne({ _id: documentId, userId })
    : await Notebook.findOne({ _id: notebookId, userId });
  if (!parent) throw new ApiError(404, documentId ? "Document not found." : "Notebook not found.");
  return parent;
};
