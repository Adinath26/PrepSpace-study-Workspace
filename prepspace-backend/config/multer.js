const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const { env } = require("./env");
const ApiError = require("../utils/ApiError");

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  // Never trust the client-supplied filename.
  filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}.pdf`),
});

const fileFilter = (req, file, cb) => {
  const ok = file.mimetype === "application/pdf" && /\.pdf$/i.test(file.originalname);
  cb(ok ? null : new ApiError(400, "Only PDF files are supported."), ok);
};

let instance = null;
const uploadSingle = (req, res, next) => {
  instance ??= multer({
    storage,
    fileFilter,
    limits: { fileSize: env().MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 5 },
  }).single("file");
  instance(req, res, next);
};

module.exports = { uploadSingle, UPLOAD_DIR };
