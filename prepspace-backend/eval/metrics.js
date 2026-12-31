// A result is { _id, document, page }. A question lists relevant pages, or chunk ids.
const keyOf = (r) => `${r.document}#${r.page}`;

function scoreQuestion(results, item, k) {
  const byId = Boolean(item.relevantChunkIds?.length);
  const relevant = new Set(byId ? item.relevantChunkIds.map(String) : item.relevant.map(keyOf));
  const keys = results.slice(0, k).map((r) => (byId ? String(r._id) : keyOf(r)));
  const found = new Set(keys.filter((x) => relevant.has(x)));
  const first = keys.findIndex((x) => relevant.has(x));
  return {
    recall: relevant.size ? found.size / relevant.size : 0,
    precision: keys.filter((x) => relevant.has(x)).length / k,
    reciprocalRank: first === -1 ? 0 : 1 / (first + 1),
  };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function percentile(xs, p) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : 0;
}

module.exports = { scoreQuestion, mean, percentile };
