// Test double for the Gemini REST API. Embeddings are hashed bags of words, so
// similarity is deterministic. It is only ever used by the tests.
const { tokenize } = require("../services/keywordService");

function fakeVector(text, dims) {
  const v = new Array(dims).fill(0);
  for (const t of tokenize(text.replace(/^(title: .*? \| text:|task: .*? \| query:)/, ""))) {
    let h = 0;
    for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % dims] += 1;
  }
  return v.some(Boolean) ? v : v.map((_, i) => (i ? 0 : 1));
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const answerBody = (text) => ({
  candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 },
});

function createFake() {
  const state = {
    calls: [],
    failEmbeddings: false,
    answer: "Paging uses fixed-size pages [S1]. Invented [S99].",
    reply() {
      return state.answer;
    },
  };
  state.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    state.calls.push({ url, body });
    if (url.includes(":batchEmbedContents")) {
      if (state.failEmbeddings) return json({ error: {} }, 400);
      return json({
        embeddings: body.requests.map((r) => ({
          values: fakeVector(r.content.parts[0].text, r.embedContentConfig.outputDimensionality),
        })),
      });
    }
    const text = state.reply(body.contents[0].parts[0].text, body);
    if (url.includes(":streamGenerateContent")) {
      const mid = Math.ceil(text.length / 2);
      const events = [
        { candidates: [{ content: { parts: [{ text: text.slice(0, mid) }] } }] },
        answerBody(text.slice(mid)),
      ];
      return new Response(events.map((e) => `data: ${JSON.stringify(e)}\r\n\r\n`).join(""));
    }
    return json(answerBody(text));
  };
  return state;
}

module.exports = { createFake, fakeVector, json, answerBody };
