// Recursive, paragraph-aware chunking. Sizes are in characters.
// Chunks never cross a page boundary, so each has exactly one page number.
const crypto = require("crypto");

const SEPARATORS = ["\n\n", "\n", ". ", " "];

/** Splits on the coarsest separator that yields pieces no longer than maxLen. */
function splitRecursive(text, maxLen, level = 0) {
  if (text.length <= maxLen) return [text];
  if (level >= SEPARATORS.length) {
    const parts = [];
    for (let i = 0; i < text.length; i += maxLen) parts.push(text.slice(i, i + maxLen));
    return parts;
  }
  const sep = SEPARATORS[level];
  const pieces = text.split(sep);
  return pieces
    .map((p, i) => (i < pieces.length - 1 ? p + sep : p)) // keep the separator
    .filter(Boolean)
    .flatMap((p) => splitRecursive(p, maxLen, level + 1));
}

/** Last `overlap` characters of a chunk, starting on a word boundary. */
function overlapTail(text, overlap) {
  if (overlap <= 0 || text.length <= overlap) return "";
  const tail = text.slice(-overlap);
  const space = tail.search(/\s/);
  return space === -1 ? tail : tail.slice(space + 1);
}

function splitText(text, { chunkSize = 1200, overlap = 200 } = {}) {
  if (overlap >= chunkSize / 2) throw new Error("overlap must be less than half of chunkSize");
  const clean = (text || "").trim();
  if (!clean) return [];

  const chunks = [];
  let current = "";
  let hasNewText = false;

  // Pieces leave room for the overlap, so a chunk never exceeds chunkSize.
  for (const piece of splitRecursive(clean, chunkSize - overlap)) {
    if (hasNewText && current.length + piece.length > chunkSize) {
      chunks.push(current.trim());
      const tail = overlapTail(current.trimEnd(), overlap);
      current = tail && tail.length + 1 + piece.length <= chunkSize ? `${tail} ` : "";
      hasNewText = false;
    }
    current += piece;
    if (piece.trim()) hasNewText = true;
  }
  if (hasNewText) chunks.push(current.trim());
  return chunks;
}

const hashText = (text) => crypto.createHash("sha256").update(text).digest("hex");

function chunkPages(pages, options) {
  const out = [];
  for (const { pageNumber, text } of pages) {
    for (const piece of splitText(text, options)) {
      out.push({ chunkIndex: out.length, pageNumber, text: piece, textHash: hashText(piece) });
    }
  }
  return out;
}

module.exports = { splitText, chunkPages, hashText };
