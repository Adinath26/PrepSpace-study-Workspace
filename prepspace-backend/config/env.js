const { z } = require("zod");

const int = (def, min, max) => z.coerce.number().int().min(min).max(max).default(def);
const num = (def, min, max) => z.coerce.number().min(min).max(max).default(def);

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: int(5000, 0, 65535),
    CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
    MONGODB_URI: z.string().min(1, "is required"),
    JWT_SECRET: z.string().min(16, "must be at least 16 characters"),
    JWT_EXPIRES_IN: z.string().default("30d"),
    MAX_UPLOAD_MB: int(25, 1, 100),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),

    GEMINI_API_KEY: z.string().default(""),
    GEMINI_BASE_URL: z.string().url().default("https://generativelanguage.googleapis.com/v1beta"),
    GEMINI_MODEL: z.string().default("gemini-3.8-flash"),
    GEMINI_REWRITE_MODEL: z.string().default("gemini-3.5-flash-lite"),
    GEMINI_THINKING_LEVEL: z.enum(["", "low", "medium", "high"]).default("low"),
    GEMINI_TIMEOUT_MS: int(60000, 1000, 300000),
    GEMINI_MAX_RETRIES: int(3, 0, 8),

    EMBEDDING_MODEL: z.string().default("gemini-embedding-2"),
    EMBEDDING_DIMENSIONS: int(768, 128, 3072),
    EMBEDDING_BATCH_SIZE: int(50, 1, 100),

    VECTOR_SEARCH_BACKEND: z.enum(["atlas", "exact"]).default("atlas"),
    VECTOR_INDEX_NAME: z.string().default("chunk_vector_index"),

    CHUNK_SIZE: int(1200, 200, 6000),
    CHUNK_OVERLAP: int(200, 0, 2000),
    MAX_CHUNKS_PER_DOCUMENT: int(1500, 1, 10000),

    RETRIEVAL_MODE: z.enum(["keyword", "semantic", "hybrid"]).default("hybrid"),
    RAG_TOP_K: int(6, 1, 20),
    RAG_CANDIDATES: int(20, 1, 100),
    RAG_NUM_CANDIDATES: int(150, 10, 10000),
    RAG_MIN_VECTOR_SCORE: num(0.55, 0, 1),
    RAG_MAX_CONTEXT_CHARS: int(12000, 1000, 100000),
    RAG_HISTORY_MESSAGES: int(8, 0, 30),
    RRF_K: int(60, 1, 1000),
  })
  .refine((e) => e.CHUNK_OVERLAP < e.CHUNK_SIZE / 2, {
    message: "must be less than half of CHUNK_SIZE",
    path: ["CHUNK_OVERLAP"],
  });

function loadEnv(source = process.env) {
  // An empty line such as `PORT=` should mean "use the default".
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ""));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    // Names and rules only: never echo values, they may be secrets.
    const problems = result.error.issues.map((i) => `${i.path.join(".")} ${i.message}`);
    throw new Error(`Invalid environment configuration: ${problems.join("; ")}`);
  }
  return result.data;
}

let cached = null;
const env = () => (cached ??= loadEnv());

module.exports = { env, loadEnv, resetEnv: () => (cached = null) };
