// Page-by-page text extraction. Page numbers are what citations point to.
const fs = require("fs/promises");

const loadUnpdf = () => import("unpdf");

function cleanText(text) {
  return text
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/([a-z])-\n([a-z])/g, "$1$2") // re-join hyphenated line breaks
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Rebuilds lines and paragraphs from positioned PDF text items. */
function itemsToText(items) {
  let out = "";
  let lastY = null;
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    const y = item.transform?.[5];
    const height = item.height || 10;
    if (lastY !== null && y !== undefined && item.str.trim()) {
      const gap = Math.abs(lastY - y);
      if (gap > height * 1.8) out = out.replace(/\n?$/, "\n\n");
      else if (gap > height * 0.5 && !out.endsWith("\n")) out += "\n";
    }
    out += item.str;
    if (item.hasEOL && !out.endsWith("\n")) out += "\n";
    if (item.str.trim() && y !== undefined) lastY = y;
  }
  return out;
}

/** @returns {Promise<{pages: {pageNumber:number,text:string}[], pageCount:number}>} */
async function extractPages(filePath) {
  const buffer = await fs.readFile(filePath);
  if (buffer.subarray(0, 5).toString() !== "%PDF-") throw new Error("Not a PDF file");

  const { getDocumentProxy } = await loadUnpdf();
  const pdf = await getDocumentProxy(new Uint8Array(buffer), { isEvalSupported: false, verbosity: 0 });
  const pages = [];
  try {
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const text = cleanText(itemsToText(content.items));
      if (text) pages.push({ pageNumber: n, text });
    }
    return { pages, pageCount: pdf.numPages };
  } finally {
    await pdf.destroy?.();
  }
}

module.exports = { extractPages, cleanText, itemsToText };
