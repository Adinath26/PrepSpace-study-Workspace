// Turns a request ("these documents" / "this notebook") into documents the user owns.
const Document = require("../models/Document");
const Notebook = require("../models/Notebook");
const ApiError = require("../utils/ApiError");

async function resolveScope(userId, { documentId, documentIds, notebookId }) {
  const ids = [...new Set(documentIds?.length ? documentIds : documentId ? [documentId] : [])];
  if (!ids.length && !notebookId) throw new ApiError(400, "Choose a document or a notebook.");

  if (notebookId && !(await Notebook.exists({ _id: notebookId, userId }))) {
    throw new ApiError(404, "Notebook not found.");
  }

  const filter = { userId };
  if (notebookId) filter.notebookId = notebookId;
  if (ids.length) filter._id = { $in: ids };
  const documents = await Document.find(filter).sort("createdAt").lean();

  // One foreign or unknown id rejects the whole request.
  if (ids.length && documents.length !== ids.length) throw new ApiError(404, "Document not found.");

  const ready = documents.filter((d) => d.status === "ready");
  if (!ready.length) {
    throw new ApiError(409, "No selected document is ready yet. Wait for processing, or reprocess it.");
  }
  return {
    userId: String(userId),
    documents: ready,
    documentIds: ready.map((d) => d._id),
    names: new Map(ready.map((d) => [String(d._id), d.title])),
  };
}

module.exports = { resolveScope };
