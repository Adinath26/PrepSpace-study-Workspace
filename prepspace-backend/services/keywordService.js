// Keyword retrieval. `bm25` is the upgraded ranker; `legacyRank` preserves the
// original term-count scorer so the evaluation can compare against it.
const STOPWORDS = new Set(
  ("the a an and or of to in on for is are was were be been with as by at from that this it its " +
    "what how why when which who does do did can could would should explain define describe " +
    "me my your their there these those about into between using used").split(" ")
);

// Keeps two-character terms such as "OS", "IP" and "C++".
const tokenize = (text) =>
  (String(text).toLowerCase().match(/[a-z0-9]+(?:\+\+|#)?/g) || []).filter(
    (w) => w.length > 1 && !STOPWORDS.has(w)
  );

const byScore = (a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex;

/** Okapi BM25 over the chunks in scope. */
function bm25(chunks, query, { limit = 20, k1 = 1.2, b = 0.75 } = {}) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !chunks.length) return [];

  const docs = chunks.map((chunk) => {
    const tokens = tokenize(chunk.text);
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return { chunk, tf, length: tokens.length };
  });
  const avgLength = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const idf = new Map(
    terms.map((t) => {
      const df = docs.filter((d) => d.tf.has(t)).length;
      return [t, Math.log(1 + (docs.length - df + 0.5) / (df + 0.5))];
    })
  );

  return docs
    .map(({ chunk, tf, length }) => {
      let score = 0;
      for (const t of terms) {
        const f = tf.get(t) || 0;
        if (f) score += (idf.get(t) * f * (k1 + 1)) / (f + k1 * (1 - b + (b * length) / avgLength));
      }
      return { ...chunk, score };
    })
    .filter((c) => c.score > 0)
    .sort(byScore)
    .slice(0, limit);
}

const LEGACY_STOPWORDS = new Set(
  "the a an and or of to in on for is are was were be been with as by at from that this it its what how why explain define describe".split(" ")
);
const legacyTokens = (s) =>
  (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 2 && !LEGACY_STOPWORDS.has(w));

/** The scorer PrepSpace originally shipped with. */
function legacyRank(chunks, query, { limit = 4 } = {}) {
  const words = new Set(legacyTokens(query));
  const scored = chunks.map((c) => ({
    ...c,
    score: legacyTokens(c.text).filter((w) => words.has(w)).length,
  }));
  return scored.sort(byScore).slice(0, limit);
}

module.exports = { tokenize, bm25, legacyRank };
