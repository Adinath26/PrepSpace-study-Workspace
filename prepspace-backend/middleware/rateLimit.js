// In-memory limits: fine for one instance. Use a shared store if you scale out.
const rateLimit = require("express-rate-limit");

const limiter = (limit, windowMinutes, byUser = false) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === "test",
    ...(byUser && { keyGenerator: (req) => req.user.id }),
    message: { message: "Too many requests. Please slow down and try again shortly." },
  });

module.exports = {
  generalLimiter: limiter(600, 15),
  authLimiter: limiter(20, 15),
  aiLimiter: limiter(20, 1, true),
  uploadLimiter: limiter(20, 10, true),
};
