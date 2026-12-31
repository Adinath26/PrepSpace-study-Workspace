const express = require("express");
const cors = require("cors");
const { env } = require("./config/env");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const { generalLimiter } = require("./middleware/rateLimit");
const logger = require("./utils/logger");

function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (env().NODE_ENV === "production") app.set("trust proxy", 1);

  app.use(cors({ origin: env().CLIENT_ORIGIN.split(",").map((o) => o.trim()) }));
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    const started = performance.now();
    res.on("finish", () =>
      logger.info("http", {
        method: req.method,
        path: req.originalUrl.split("?")[0],
        status: res.statusCode,
        ms: Math.round(performance.now() - started),
      })
    );
    next();
  });

  app.get("/api/health", (req, res) => res.json({ status: "ok", service: "prepspace-backend" }));
  app.use("/api", generalLimiter);
  app.use("/api/auth", require("./routes/authRoutes"));
  app.use("/api/notebooks", require("./routes/notebookRoutes"));
  app.use("/api/documents", require("./routes/documentRoutes"));
  app.use("/api/ai", require("./routes/aiRoutes"));
  app.use("/api/flashcards", require("./routes/flashcardRoutes"));
  app.use("/api/quizzes", require("./routes/quizRoutes"));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
