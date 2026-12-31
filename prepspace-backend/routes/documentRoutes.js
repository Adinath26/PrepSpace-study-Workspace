const express = require("express");
const c = require("../controllers/documentController");
const { protect } = require("../middleware/auth");
const { uploadLimiter } = require("../middleware/rateLimit");
const { uploadSingle } = require("../config/multer");

const router = express.Router();
router.use(protect);

router.route("/").get(c.listDocuments).post(uploadLimiter, uploadSingle, c.createDocument);
router.get("/:id/file", c.getDocumentFile);
router.post("/:id/reprocess", uploadLimiter, c.reprocessDocument);
router.route("/:id").get(c.getDocument).put(c.updateDocument).delete(c.deleteDocument);

module.exports = router;
