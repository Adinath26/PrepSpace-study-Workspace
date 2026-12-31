Object.assign(process.env, {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  MONGODB_URI: process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/prepspace_test",
  JWT_SECRET: "test-secret-that-is-long-enough",
  GEMINI_API_KEY: "test-key",
  GEMINI_MAX_RETRIES: "2",
  EMBEDDING_DIMENSIONS: "128",
  VECTOR_SEARCH_BACKEND: "exact",
  RAG_MIN_VECTOR_SCORE: "0.55",
  UPLOAD_DIR: require("fs").mkdtempSync(require("path").join(require("os").tmpdir(), "ps-up-")),
});
