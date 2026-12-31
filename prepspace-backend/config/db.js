const mongoose = require("mongoose");
const { env } = require("./env");
const logger = require("../utils/logger");

/** Opens the single Mongoose connection used by the whole app. */
const connectDB = async () => {
  mongoose.set("strictQuery", true);
  const conn = await mongoose.connect(env().MONGODB_URI);
  logger.info("db_connected", { database: conn.connection.name });
  mongoose.connection.on("error", (err) => logger.error("db_error", { name: err.name }));
  return conn;
};

module.exports = connectDB;
