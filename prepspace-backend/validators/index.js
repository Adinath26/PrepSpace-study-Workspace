const { z } = require("zod");
const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");

const id = z.string().refine((v) => mongoose.isValidObjectId(v) && v.length === 24, "is not a valid id");
const text = (max) => z.string().trim().min(1, "is required").max(max);

const scope = {
  documentId: id.optional(),
  documentIds: z.array(id).max(50).optional(),
  notebookId: id.optional(),
};
const generation = {
  ...scope,
  count: z.coerce.number().int().min(1).max(25).default(10),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  topic: z.string().trim().max(200).optional(),
};

const schemas = {
  register: z.object({
    name: text(100),
    email: text(200).email(),
    password: z.string().min(6, "must be at least 6 characters").max(72),
  }),
  login: z.object({ email: text(200), password: z.string().min(1).max(200) }),
  chat: z.object({
    ...scope,
    message: text(4000),
    conversationId: id.nullish(),
    mode: z.enum(["keyword", "semantic", "hybrid"]).optional(),
  }),
  generation: z.object(generation),
  summary: z.object({ ...scope, topic: z.string().trim().max(200).optional() }),
  explain: z.object({ ...scope, topic: text(200) }),
  conversationQuery: z.object({ documentId: id.optional(), notebookId: id.optional() }),
};

const validate =
  (schema, part = "body") =>
  (req, res, next) => {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const issue = result.error.issues[0];
      return next(new ApiError(400, `${issue.path.join(".") || "request"} ${issue.message}`));
    }
    req.valid = result.data;
    next();
  };

module.exports = { schemas, validate };
