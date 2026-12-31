const multer = require("multer");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");

const notFound = (req, res, next) => next(new ApiError(404, "Route not found."));

/** Maps any error to a status and a message that is safe to show. */
function describe(err) {
  if (err instanceof multer.MulterError) {
    return [400, err.code === "LIMIT_FILE_SIZE" ? "That file is too large." : "Invalid upload."];
  }
  if (err.name === "ValidationError") {
    return [400, Object.values(err.errors).map((e) => e.message).join(" ")];
  }
  if (err.name === "CastError") return [400, "That resource id isn't valid."];
  if (err.code === 11000) return [409, "This record already exists."];
  if (err.type === "entity.parse.failed") return [400, "The request body isn't valid JSON."];
  if (err.type === "entity.too.large") return [413, "The request is too large."];
  if (err instanceof ApiError) return [err.statusCode, err.message];
  return [500, "Something went wrong on our end."];
}

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  const [status, message] = describe(err);
  if (status >= 500) {
    logger.error("request_failed", {
      method: req.method,
      path: req.path,
      status,
      name: err.name,
      ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
    });
  }
  if (res.headersSent) return res.end();
  res.status(status).json({ message });
};

module.exports = { notFound, errorHandler, describe };
