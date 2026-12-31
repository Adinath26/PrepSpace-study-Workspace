// Thin client for the Gemini REST API: timeouts, retries, quota errors.
const { env } = require("../config/env");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

let fetchImpl = (...args) => fetch(...args);
let sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Test hook. */
function configure(overrides = {}) {
  if (overrides.fetch) fetchImpl = overrides.fetch;
  if (overrides.sleep) sleep = overrides.sleep;
}

/** Exponential backoff with full jitter, never shorter than the server's hint. */
function backoffMs(attempt, retryAfterMs = 0, random = Math.random) {
  const ceiling = Math.min(1000 * 2 ** attempt, 16000);
  return Math.max(retryAfterMs, Math.round(random() * ceiling));
}

function readError(status, body) {
  const details = body?.error?.details || [];
  const retry = details.find((d) => d.retryDelay)?.retryDelay; // e.g. "17s"
  const quotaIds = details.flatMap((d) => d.violations || []).map((v) => v.quotaId || "");
  return {
    status,
    retryAfterMs: retry ? Math.ceil(parseFloat(retry) * 1000) : 0,
    daily: quotaIds.some((id) => /PerDay/i.test(id)),
  };
}

function toApiError({ status, daily }) {
  if (status === 429) {
    return new ApiError(
      429,
      daily
        ? "The Gemini daily quota is used up. It resets at midnight Pacific time."
        : "The AI service is rate limited. Wait a minute and try again."
    );
  }
  if (status === 401 || status === 403) return new ApiError(502, "The Gemini API key was rejected.");
  if (status === 404) return new ApiError(502, "The configured Gemini model was not found.");
  return new ApiError(502, "The AI service is unavailable right now. Please try again.");
}

/**
 * POSTs to the API and returns the successful Response.
 * For streams, retries happen only before the response starts.
 */
async function request(path, body, { signal, timeoutMs } = {}) {
  const config = env();
  if (!config.GEMINI_API_KEY) {
    throw new ApiError(503, "The AI features aren't configured (GEMINI_API_KEY is missing).");
  }

  for (let attempt = 0; ; attempt += 1) {
    const timeout = AbortSignal.timeout(timeoutMs || config.GEMINI_TIMEOUT_MS);
    let failure;
    try {
      const res = await fetchImpl(`${config.GEMINI_BASE_URL}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": config.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (res.ok) return res;
      failure = readError(res.status, await res.json().catch(() => null));
    } catch (err) {
      if (signal?.aborted) throw new ApiError(499, "Request cancelled.");
      failure = { status: 0, retryAfterMs: 0, network: err.name };
    }

    const retryable = failure.status === 0 || RETRYABLE.has(failure.status);
    // A daily quota, or a wait longer than 30 s, won't be fixed by retrying now.
    const hopeless = failure.daily || failure.retryAfterMs > 30000;
    logger.warn("gemini_request_failed", { status: failure.status, attempt, network: failure.network });
    if (!retryable || hopeless || attempt >= config.GEMINI_MAX_RETRIES) throw toApiError(failure);
    await sleep(backoffMs(attempt, failure.retryAfterMs));
  }
}

function buildBody({ system, prompt, schema, maxOutputTokens = 4096, thinking }) {
  const generationConfig = { maxOutputTokens }; // includes thinking tokens
  if (schema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = schema;
  }
  if (thinking) generationConfig.thinkingConfig = { thinkingLevel: thinking };
  return {
    ...(system && { systemInstruction: { parts: [{ text: system }] } }),
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig,
  };
}

const textOf = (data) =>
  (data?.candidates?.[0]?.content?.parts || [])
    .filter((p) => !p.thought)
    .map((p) => p.text || "")
    .join("");

const usageOf = (data) => {
  const u = data?.usageMetadata;
  return u
    ? {
        promptTokens: u.promptTokenCount || 0,
        outputTokens: u.candidatesTokenCount || 0,
        thinkingTokens: u.thoughtsTokenCount || 0,
        totalTokens: u.totalTokenCount || 0,
      }
    : null;
};

async function generate({ model, signal, thinking = env().GEMINI_THINKING_LEVEL, ...rest }) {
  const res = await request(
    `models/${model || env().GEMINI_MODEL}:generateContent`,
    buildBody({ ...rest, thinking }),
    { signal }
  );
  const data = await res.json();
  const text = textOf(data).trim();
  if (!text) throw new ApiError(502, "The AI assistant returned an empty answer. Please try again.");
  return { text, usage: usageOf(data), finishReason: data.candidates?.[0]?.finishReason };
}

/** Parses a server-sent-event body into JSON payloads. */
async function* readSse(body) {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true }).replace(/\r/g, "");
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const data = buffer
        .slice(0, end)
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      buffer = buffer.slice(end + 2);
      if (data) yield JSON.parse(data);
    }
  }
}

async function generateStream({ signal, onText, ...rest }) {
  const config = env();
  const res = await request(
    `models/${config.GEMINI_MODEL}:streamGenerateContent?alt=sse`,
    buildBody({ ...rest, thinking: config.GEMINI_THINKING_LEVEL }),
    { signal, timeoutMs: config.GEMINI_TIMEOUT_MS * 2 }
  );
  let text = "";
  let usage = null;
  let finishReason;
  for await (const data of readSse(res.body)) {
    const delta = textOf(data);
    if (delta) {
      text += delta;
      onText(delta);
    }
    usage = usageOf(data) || usage;
    finishReason = data.candidates?.[0]?.finishReason || finishReason;
  }
  // A stream that ends without a finish reason was cut off.
  if (!text.trim() || !finishReason) {
    throw new ApiError(502, "The answer was interrupted. Please try again.");
  }
  return { text: text.trim(), usage, finishReason };
}

module.exports = { request, generate, generateStream, readSse, backoffMs, configure };
