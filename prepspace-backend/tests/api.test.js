// HTTP-level tests against a real MongoDB (TEST_MONGODB_URI). Gemini is faked.
require("./setup");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const mongoose = require("mongoose");
const createApp = require("../app");
const gemini = require("../services/geminiService");
const ingestion = require("../services/ingestionService");
const retrieval = require("../services/retrievalService");
const Chunk = require("../models/Chunk");
const Document = require("../models/Document");
const ChatHistory = require("../models/ChatHistory");
const { makePdf } = require("../lib/simplePdf");
const { createFake } = require("./fakeGemini");

const fake = createFake();
gemini.configure({ fetch: fake.fetch, sleep: async () => {} });

let server;
let base;
const state = {};

async function call(path, { token, body, method, form } = {}) {
  const res = await fetch(base + path, {
    method: method || (body || form ? "POST" : "GET"),
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: form || (body && JSON.stringify(body)),
  });
  const type = res.headers.get("content-type") || "";
  return { status: res.status, data: type.includes("json") ? await res.json() : await res.text() };
}

async function upload(user, notebookId, title, pages, raw) {
  const form = new FormData();
  form.append("file", new Blob([raw || makePdf(pages)], { type: "application/pdf" }), `${title}.pdf`);
  form.append("notebookId", notebookId);
  form.append("title", title);
  const res = await call("/api/documents", { token: user, form });
  await ingestion.idle();
  return res;
}

test.before(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;

  for (const name of ["alice", "bob"]) {
    const res = await call("/api/auth/register", { body: { name, email: `${name}@example.com`, password: "secret123" } });
    assert.equal(res.status, 201);
    state[name] = res.data.token;
    const nb = await call("/api/notebooks", { token: state[name], body: { name: "OS" } });
    state[`${name}Notebook`] = nb.data.notebook._id;
  }
});

test.after(async () => {
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("upload indexes chunks with page numbers and owner metadata", async () => {
  const res = await upload(state.alice, state.aliceNotebook, "Memory Notes", [
    "Paging divides memory into fixed size frames.",
    "Segmentation divides a program into variable size segments.",
  ]);
  assert.equal(res.status, 201);
  state.doc = res.data.document._id;
  const { data } = await call(`/api/documents/${state.doc}`, { token: state.alice });
  assert.equal(data.document.status, "ready");
  assert.equal(data.document.chunkCount, 2);
  const chunks = await Chunk.find({ documentId: state.doc }).sort("chunkIndex").lean();
  assert.deepEqual(chunks.map((c) => c.pageNumber), [1, 2]);
  assert.equal(chunks[0].embedding.length, 128);

  const bob = await upload(state.bob, state.bobNotebook, "Secret", ["Paging secret notes belonging to bob and nobody else."]);
  state.bobDoc = bob.data.document._id;
});

test("an identical upload reuses embeddings", async () => {
  const before = fake.calls.length;
  const res = await upload(state.alice, state.aliceNotebook, "Memory Notes", [
    "Paging divides memory into fixed size frames.",
    "Segmentation divides a program into variable size segments.",
  ]);
  assert.equal(fake.calls.length, before);
  await call(`/api/documents/${res.data.document._id}`, { token: state.alice, method: "DELETE" });
});

test("empty and fake PDFs fail safely", async () => {
  const empty = await upload(state.alice, state.aliceNotebook, "Blank", [""]);
  const doc = await Document.findById(empty.data.document._id);
  assert.equal(doc.status, "failed");
  assert.equal(doc.textExtractionStatus, "empty");
  const notPdf = await upload(state.alice, state.aliceNotebook, "Fake", null, "not a pdf");
  assert.equal(notPdf.status, 400);
});

test("a failed embedding call marks the document failed and retry succeeds", async () => {
  fake.failEmbeddings = true;
  const res = await upload(state.alice, state.aliceNotebook, "Retry", ["Deadlock requires a circular wait between several processes."]);
  const id = res.data.document._id;
  assert.equal((await Document.findById(id)).status, "failed");
  fake.failEmbeddings = false;
  assert.equal((await call(`/api/documents/${id}/reprocess`, { token: state.alice, method: "POST" })).status, 202);
  await ingestion.idle();
  assert.equal((await Document.findById(id)).status, "ready");
});

test("another user cannot read, query or modify a document", async () => {
  const bob = state.bob;
  for (const [path, opts] of [
    [`/api/documents/${state.doc}`, {}],
    [`/api/documents/${state.doc}/file`, {}],
    [`/api/documents/${state.doc}`, { method: "DELETE" }],
    [`/api/documents/${state.doc}/reprocess`, { method: "POST" }],
    ["/api/ai/chat", { body: { documentId: state.doc, message: "paging?" } }],
    ["/api/ai/chat", { body: { documentIds: [state.bobDoc, state.doc], message: "paging?" } }],
    ["/api/ai/chat", { body: { notebookId: state.aliceNotebook, message: "paging?" } }],
    ["/api/ai/chat/stream", { body: { documentId: state.doc, message: "paging?" } }],
    ["/api/ai/quiz", { body: { documentId: state.doc } }],
  ]) {
    assert.equal((await call(path, { token: bob, ...opts })).status, 404, path);
  }
  assert.equal((await call(`/api/documents/${state.doc}/file`)).status, 401);
  assert.equal((await call(`/uploads/anything.pdf`)).status, 404);
  assert.equal((await call(`/api/documents/${state.doc}/file`, { token: state.alice })).status, 200);
});

test("retrieval never returns chunks outside the scope", async () => {
  const alice = (await Document.findById(state.doc)).userId;
  for (const mode of ["keyword", "semantic", "hybrid"]) {
    // Even if bob's id were passed by mistake, the userId filter excludes it.
    const hits = await retrieval.retrieve({ userId: alice, documentIds: [state.doc, state.bobDoc] }, "paging", { mode });
    assert.ok(hits.length, mode);
    assert.ok(hits.every((h) => String(h.documentId) === state.doc), mode);
  }
});

test("chat returns validated citations from stored metadata and persists them", async () => {
  const res = await call("/api/ai/chat", { token: state.alice, body: { documentId: state.doc, message: "What is paging?" } });
  assert.equal(res.status, 200);
  assert.ok(!res.data.reply.includes("S99"));
  assert.deepEqual(res.data.sources.map((s) => [s.id, s.documentName, s.pageNumber]), [[1, "Memory Notes", 1]]);
  state.conversation = res.data.conversationId;

  const follow = await call("/api/ai/chat", {
    token: state.alice,
    body: { documentId: state.doc, conversationId: state.conversation, message: "and segmentation?" },
  });
  assert.equal(follow.status, 200);
  assert.ok(fake.calls.some((c) => c.url.includes("flash-lite")), "follow-up should be rewritten");

  const saved = await call(`/api/ai/conversations?documentId=${state.doc}`, { token: state.alice });
  assert.equal(saved.data.conversation.messages.length, 4);
  const other = await call(`/api/ai/conversations?documentId=${state.doc}`, { token: state.bob });
  assert.equal(other.data.conversation, null);
  const stolen = await call("/api/ai/chat", {
    token: state.bob,
    body: { documentId: state.bobDoc, conversationId: state.conversation, message: "hi there friend" },
  });
  assert.equal(stolen.status, 404);
});

test("streaming sends sources, deltas and a validated final answer", async () => {
  const res = await call("/api/ai/chat/stream", { token: state.alice, body: { notebookId: state.aliceNotebook, message: "Compare paging and segmentation" } });
  assert.equal(res.status, 200);
  const events = [...res.data.matchAll(/event: (\w+)\ndata: (.*)/g)].map((m) => [m[1], JSON.parse(m[2])]);
  assert.deepEqual([...new Set(events.map((e) => e[0]))], ["meta", "delta", "done"]);
  assert.ok(!events.at(-1)[1].reply.includes("S99"));
});

test("with no evidence the model is not called", async () => {
  const before = fake.calls.filter((c) => c.url.includes("generateContent")).length;
  const res = await call("/api/ai/chat", { token: state.alice, body: { documentId: state.doc, message: "photosynthesis chlorophyll", mode: "keyword" } });
  assert.match(res.data.reply, /couldn't find/);
  assert.equal(fake.calls.filter((c) => c.url.includes("generateContent")).length, before);
});

test("quiz generation, saving, hidden answers and grading", async () => {
  fake.reply = () => JSON.stringify({ items: [{ question: "Q?", options: ["a", "b", "c", "d"], correctIndex: 1, explanation: "because" }] });
  const gen = await call("/api/ai/quiz", { token: state.alice, body: { notebookId: state.aliceNotebook, count: 1 } });
  assert.equal(gen.status, 200);
  const saved = await call("/api/quizzes", { token: state.alice, body: { notebookId: state.aliceNotebook, questions: gen.data.quiz.questions } });
  assert.equal(saved.status, 201);
  const shown = await call(`/api/quizzes/${saved.data.quiz._id}`, { token: state.alice });
  assert.equal(shown.data.quiz.questions[0].correctAnswer, undefined);
  const graded = await call(`/api/quizzes/${saved.data.quiz._id}/submit`, {
    token: state.alice,
    body: { answers: [{ questionId: shown.data.quiz.questions[0]._id, selectedOption: "B" }] },
  });
  assert.equal(graded.data.result.score, 1);

  fake.reply = () => "not json";
  const bad = await call("/api/ai/flashcards", { token: state.alice, body: { documentId: state.doc } });
  assert.equal(bad.status, 502);
  fake.reply = () => fake.answer;
});

test("pre-upgrade records leak nothing and can be indexed", async () => {
  const current = await Document.findById(state.doc).lean();
  const _id = new mongoose.Types.ObjectId();
  const name = `legacy-${_id}.pdf`;
  fs.copyFileSync(ingestion.filePathOf(current), ingestion.filePathOf({ fileUrl: name }));
  await Document.collection.insertOne({
    _id,
    userId: current.userId,
    notebookId: current.notebookId,
    title: "Legacy",
    originalFileName: name,
    fileUrl: `/uploads/${name}`,
    storagePath: "/old/server/path.pdf",
    extractedText: "old text",
    chunks: [{ index: 0, text: "old text" }],
    createdAt: new Date(),
  });
  const before = (await call(`/api/documents/${_id}`, { token: state.alice })).data.document;
  for (const field of ["status", "storagePath", "extractedText", "chunks"]) assert.equal(before[field], undefined, field);
  await ingestion.processDocument(_id);
  const after = await Document.collection.findOne({ _id });
  assert.equal(after.status, "ready");
  assert.equal(after.chunks, undefined);
});

test("request validation", async () => {
  assert.equal((await call("/api/ai/chat", { token: state.alice, body: { documentId: "x", message: "hi" } })).status, 400);
  assert.equal((await call("/api/ai/chat", { token: state.alice, body: { documentId: state.doc, message: "" } })).status, 400);
  assert.equal((await call("/api/auth/login", { body: { email: { $ne: 1 }, password: "x" } })).status, 400);
});

test("deleting a document removes its file, chunks and history", async () => {
  const file = ingestion.filePathOf(await Document.findById(state.doc));
  assert.equal((await call(`/api/documents/${state.doc}`, { token: state.alice, method: "DELETE" })).status, 200);
  assert.equal(await Chunk.countDocuments({ documentId: state.doc }), 0);
  assert.equal(await ChatHistory.countDocuments({ documentId: state.doc }), 0);
  assert.equal(await ChatHistory.countDocuments({ "messages.sources.documentId": state.doc }), 0);
  assert.ok(!fs.existsSync(file));
});

test("deleting a notebook removes every chunk in it", async () => {
  assert.equal((await call(`/api/notebooks/${state.aliceNotebook}`, { token: state.alice, method: "DELETE" })).status, 200);
  assert.equal(await Chunk.countDocuments({ notebookId: state.aliceNotebook }), 0);
  assert.equal(await Chunk.countDocuments({ documentId: state.bobDoc }), 1);
});
