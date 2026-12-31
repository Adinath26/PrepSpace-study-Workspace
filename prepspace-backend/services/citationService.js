// The model may only write [S1], [S2]... Names and page numbers always come
// from stored chunk metadata, so they cannot be invented.
const snippetOf = (text) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 240 ? `${flat.slice(0, 237)}...` : flat;
};

const toSources = (chunks, names) =>
  chunks.map((c, i) => ({
    id: i + 1,
    chunkId: String(c._id),
    documentId: String(c.documentId),
    documentName: names.get(String(c.documentId)) || "Document",
    pageNumber: c.pageNumber,
    snippet: snippetOf(c.text),
  }));

/**
 * Normalises "[S1, S3]" to "[S1][S3]", removes references to sources that were
 * not supplied, and returns only the sources actually cited.
 * Code blocks and inline code are left untouched.
 */
function validateCitations(answer, sources) {
  const valid = new Set(sources.map((s) => s.id));
  const cited = new Set();
  let invalid = 0;

  const text = answer
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/ ?\[\s*S\d+(?:\s*[,;]\s*S\d+)*\s*\]/gi, (match) => {
            const ids = match.match(/\d+/g).map(Number);
            const kept = ids.filter((id) => valid.has(id));
            invalid += ids.length - kept.length;
            kept.forEach((id) => cited.add(id));
            if (!kept.length) return "";
            return (match.startsWith(" ") ? " " : "") + kept.map((id) => `[S${id}]`).join("");
          })
    )
    .join("");

  return { text, sources: sources.filter((s) => cited.has(s.id)), invalidCount: invalid };
}

module.exports = { toSources, validateCitations, snippetOf };
