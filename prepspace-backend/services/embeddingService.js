// Gemini embeddings. gemini-embedding-2 has no taskType field: the retrieval
// task is written into the text itself. Vectors from different models (or
// dimensions) are not comparable, so both are stored on every chunk.
const { env } = require("../config/env");
const gemini = require("./geminiService");
const ApiError = require("../utils/ApiError");

const usesPrefixes = () => env().EMBEDDING_MODEL.startsWith("gemini-embedding-2");

const asDocument = (text, title) =>
  usesPrefixes() ? `title: ${title || "none"} | text: ${text}` : text;
const asQuery = (question) =>
  usesPrefixes() ? `task: question answering | query: ${question}` : question;

/** Unit length. A no-op for already-normalised vectors. */
function normalize(v) {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

async function embedBatch(texts, signal) {
  const { EMBEDDING_MODEL: model, EMBEDDING_DIMENSIONS: dims } = env();
  const res = await gemini.request(
    `models/${model}:batchEmbedContents`,
    {
      requests: texts.map((text) => ({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        embedContentConfig: { outputDimensionality: dims },
      })),
    },
    { signal }
  );
  const { embeddings } = await res.json();
  if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
    throw new ApiError(502, "The embedding service returned an incomplete batch.");
  }
  return embeddings.map(({ values }) => {
    if (values?.length !== dims) {
      throw new ApiError(502, `Expected ${dims}-dimensional embeddings, got ${values?.length}.`);
    }
    return normalize(values);
  });
}

const embedDocuments = (chunks, title) => embedBatch(chunks.map((c) => asDocument(c.text, title)));
const embedQuery = async (question, signal) => (await embedBatch([asQuery(question)], signal))[0];

module.exports = { embedDocuments, embedQuery, normalize, asDocument, asQuery };
