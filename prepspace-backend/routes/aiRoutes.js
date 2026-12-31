const express = require("express");
const ai = require("../controllers/aiController");
const { protect } = require("../middleware/auth");
const { aiLimiter } = require("../middleware/rateLimit");
const { schemas, validate } = require("../validators");

const router = express.Router();
router.use(protect);

router.get("/conversations", validate(schemas.conversationQuery, "query"), ai.latestConversation);

router.post("/chat", aiLimiter, validate(schemas.chat), ai.chat);
router.post("/chat/stream", aiLimiter, validate(schemas.chat), ai.chatStream);
router.post("/flashcards", aiLimiter, validate(schemas.generation), ai.flashcards);
router.post("/quiz", aiLimiter, validate(schemas.generation), ai.quiz);
router.post("/summary", aiLimiter, validate(schemas.summary), ai.summary);
router.post("/explain", aiLimiter, validate(schemas.explain), ai.explain);

module.exports = router;
