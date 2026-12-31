require("dotenv").config();

const { env } = require("./config/env");
const connectDB = require("./config/db");
const logger = require("./utils/logger");

async function start() {
  const config = env(); // fail fast on bad configuration
  await connectDB();

  const { failInterrupted } = require("./services/ingestionService");
  await failInterrupted();

  require("./app")().listen(config.PORT, () =>
    logger.info("server_started", { port: config.PORT, vectorSearch: config.VECTOR_SEARCH_BACKEND })
  );
}

start().catch((err) => {
  logger.error("startup_failed", { reason: err.message });
  process.exit(1);
});
