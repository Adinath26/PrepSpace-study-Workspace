const fs = require("fs");
const fsp = require("fs/promises");
const Document = require("../models/Document");
const Notebook = require("../models/Notebook");
const ingestion = require("../services/ingestionService");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

const ownDocument = async (req) => {
  const document = await Document.findOne({ _id: req.params.id, userId: req.user.id });
  if (!document) throw new ApiError(404, "Document not found.");
  return document;
};

// GET /api/documents?notebookId=...
const listDocuments = asyncHandler(async (req, res) => {
  const filter = { userId: req.user.id };
  if (typeof req.query.notebookId === "string") filter.notebookId = req.query.notebookId;
  res.json({ documents: await Document.find(filter).sort("-createdAt") });
});

// POST /api/documents  (multipart: file, notebookId, title). Indexing continues in the background.
const createDocument = asyncHandler(async (req, res) => {
  const { file } = req;
  try {
    if (!file) throw new ApiError(400, "Attach a PDF file to upload.");
    const { notebookId, title } = req.body;
    if (typeof notebookId !== "string" || !notebookId) throw new ApiError(400, "notebookId is required.");
    if (!(await Notebook.exists({ _id: notebookId, userId: req.user.id }))) {
      throw new ApiError(404, "That notebook doesn't exist.");
    }

    const header = Buffer.alloc(5);
    const handle = await fsp.open(file.path, "r");
    await handle.read(header, 0, 5, 0).finally(() => handle.close());
    if (header.toString() !== "%PDF-") throw new ApiError(400, "That file isn't a valid PDF.");

    const document = await Document.create({
      userId: req.user.id,
      notebookId,
      title: (String(title || "").trim() || file.originalname).slice(0, 120),
      originalFileName: file.originalname,
      fileUrl: `/uploads/${file.filename}`,
      fileSize: file.size,
      mimeType: file.mimetype,
      status: "processing",
    });
    ingestion.enqueue(document._id);
    res.status(201).json({ document });
  } catch (err) {
    if (file) await fsp.rm(file.path, { force: true });
    throw err;
  }
});

const getDocument = asyncHandler(async (req, res) => {
  res.json({ document: await ownDocument(req) });
});

// GET /api/documents/:id/file — the only way to read an uploaded PDF.
const getDocumentFile = asyncHandler(async (req, res) => {
  const filePath = ingestion.filePathOf(await ownDocument(req));
  if (!fs.existsSync(filePath)) throw new ApiError(404, "The file is missing on the server.");
  res.set({ "Content-Type": "application/pdf", "Cache-Control": "private, no-store" });
  res.sendFile(filePath);
});

const reprocessDocument = asyncHandler(async (req, res) => {
  const document = await ownDocument(req);
  if (ingestion.enqueue(document._id)) {
    document.status = "processing";
    document.processingError = "";
    await document.save();
  }
  res.status(202).json({ document });
});

const updateDocument = asyncHandler(async (req, res) => {
  const document = await ownDocument(req);
  const { title } = req.body;
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) throw new ApiError(400, "Title can't be empty.");
    document.title = title.trim().slice(0, 120);
    await document.save();
  }
  res.json({ document });
});

const deleteDocument = asyncHandler(async (req, res) => {
  await ingestion.removeDocuments(req.user.id, [await ownDocument(req)]);
  res.json({ message: "Resource deleted." });
});

module.exports = {
  listDocuments,
  createDocument,
  getDocument,
  getDocumentFile,
  reprocessDocument,
  updateDocument,
  deleteDocument,
};
