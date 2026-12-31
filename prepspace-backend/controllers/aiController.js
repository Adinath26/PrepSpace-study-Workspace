const ChatHistory = require("../models/ChatHistory");
const ragService = require("../services/ragService");
const studyService = require("../services/studyService");
const { describe } = require("../middleware/errorHandler");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const logger = require("../utils/logger");

// POST /api/ai/chat
const chat = asyncHandler(async (req, res) => {
  res.json(await ragService.answerQuestion({ userId: req.user.id, body: req.valid }));
});

// POST /api/ai/chat/stream (server-sent events)
const chatStream = asyncHandler(async (req, res) => {
  const abort = new AbortController();
  res.on("close", () => !res.writableEnded && abort.abort());

  // Headers are sent with the first event, so scope errors still get a real status code.
  const send = (event, data) => {
    if (!res.headersSent) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
    }
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const result = await ragService.answerQuestion({
      userId: req.user.id,
      body: req.valid,
      signal: abort.signal,
      onMeta: (meta) => send("meta", meta),
      onDelta: (text) => send("delta", { text }),
    });
    send("done", result);
    res.end();
  } catch (err) {
    if (!res.headersSent) throw err;
    const [status, message] = describe(err);
    logger.warn("stream_failed", { status, name: err.name });
    if (!abort.signal.aborted) send("error", { message });
    res.end();
  }
});

const handler = (fn) => asyncHandler(async (req, res) => res.json(await fn(req.user.id, req.valid)));

// GET /api/ai/conversations?documentId= | ?notebookId=  (most recent one)
const latestConversation = asyncHandler(async (req, res) => {
  const { documentId, notebookId } = req.valid;
  if (!documentId && !notebookId) throw new ApiError(400, "documentId or notebookId is required.");
  const conversation = await ChatHistory.findOne({
    userId: req.user.id,
    ...(notebookId ? { notebookId } : { documentId }),
  })
    .sort("-updatedAt")
    .lean();
  res.json({ conversation });
});

module.exports = {
  chat,
  chatStream,
  latestConversation,
  flashcards: handler(studyService.flashcards),
  quiz: handler(studyService.quiz),
  summary: handler(studyService.summary),
  explain: handler(studyService.explain),
};
