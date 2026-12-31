# The RAG pipeline

Retrieval-Augmented Generation means: find the relevant passages first, then ask the model to answer from them.

## Embeddings
An embedding is a list of numbers (768 here) representing meaning, so texts about similar things point in similar directions. `gemini-embedding-2` expects the retrieval task inside the text:
- chunk: `title: <document> | text: <chunk>`
- question: `task: question answering | query: <question>`

Vectors from different models are not comparable, so every chunk records its model and dimensions, and changing either needs a reindex. The default output is 3072 numbers; 768 takes about a quarter of the storage.

## Chunking and overlap
A whole PDF as one vector would blur many topics together, and sending it all to the model is slow and costly. `chunkingService` splits on paragraphs, then lines, sentences and words, only going finer when a piece is too long (default 1200 characters). The last 200 characters of a chunk are repeated at the start of the next, so a definition cut at a boundary stays findable.

Chunks never cross pages. This keeps every citation to one exact page, at the cost of splitting sentences that run across pages.

## Vector similarity
Cosine similarity is `(a·b) / (|a||b|)`: the angle between vectors, ignoring length. Atlas reports it rescaled as `(1 + cos) / 2`, between 0 and 1. Atlas uses an approximate nearest-neighbour index (HNSW): `numCandidates` (150) controls how widely it searches, trading speed for recall. The `exact` backend compares every chunk, which is fine for small local data.

`RAG_MIN_VECTOR_SCORE` (0.55) drops weak matches. It is an untuned starting value: check it against your own documents.

## Keyword vs semantic
| | Keyword (BM25) | Semantic |
| --- | --- | --- |
| Good at | exact terms, abbreviations (TLB, PCB), names, code | paraphrases ("swapping instead of working" → thrashing) |
| Weak at | synonyms | rare tokens, precise identifiers |

BM25 weighs rare terms more (IDF), gives diminishing returns for repeats, and adjusts for chunk length. The original scorer only counted matching words.

## Hybrid retrieval and RRF
BM25 scores and cosine scores are on unrelated scales. Reciprocal Rank Fusion uses only positions:

`score(chunk) = Σ 1 / (60 + rank)`

A chunk ranked well by both methods rises to the top. No calibration and no paid reranker is needed.

Then near-duplicates (word-set Jaccard ≥ 0.85) are dropped and at most `RAG_TOP_K` (6) chunks within `RAG_MAX_CONTEXT_CHARS` (12000) are kept.

## Follow-ups and history
"What about its disadvantages?" retrieves nothing useful alone. If there is history and the question is short or refers back ("its", "that"), a cheaper model rewrites it as a standalone query. The last 8 messages, trimmed to about 4000 characters, are included in the prompt.

## Prompt construction
System rules, then numbered `<source>` blocks, then recent conversation, then the question. Document text is declared untrusted and cannot close its own delimiter. This reduces prompt injection but cannot rule it out. The model has no tools, and images in its output are not loaded.

## Reducing hallucination
1. The model is told to answer only from sources and to say when they are not enough.
2. If retrieval finds nothing, the model is not called at all.
3. Citations are checked by the server.
4. An answer with no citation is flagged in the UI.

None of this proves a sentence is supported by the source it cites. That would need a second verification step.

## Citations
The model only writes `[S1]`. The server maps it to the stored document title and page, removes numbers that were never supplied, and returns snippets. Names and pages therefore cannot be invented. Page numbers are PDF page positions, which may differ from numbers printed on the page. During streaming, labels appear as soon as sources are known; the final message is the validated one.

## Study tools
Without a topic, chunks are sampled evenly from start to end of each document, so generation isn't limited to the opening pages. It is a sample (about 24,000 characters), not every chunk. With a topic, hybrid retrieval picks the chunks. Output uses a JSON schema and is validated again with Zod; bad items are dropped and a fully invalid response is retried once. You may get fewer items than requested.

## Evaluation
- **Recall@K:** share of relevant pages found in the top K.
- **Precision@K:** share of the top K that is relevant.
- **MRR:** average of 1 / position of the first relevant result.

```bash
npm run evaluate -- --modes legacy,keyword   # no key needed
npm run evaluate                             # all four, needs GEMINI_API_KEY
npm run evaluate -- --backend atlas          # real Atlas index
npm run evaluate -- --answers                # end-to-end latency and tokens
```

### Measured so far (keyword methods only)
18 questions, 10 chunks from 3 sample documents:

| Method | Recall@1 | Precision@1 | MRR@1 | Recall@4 | Precision@4 | MRR@4 |
| --- | --- | --- | --- | --- | --- | --- |
| Original scorer | 0.778 | 0.833 | 0.833 | 0.944 | 0.264 | 0.880 |
| BM25 | 0.833 | 0.889 | 0.889 | 0.944 | 0.264 | 0.917 |

Read these carefully:
- The corpus is tiny and was written for this project, so scores are optimistic and a one-question change moves recall by about 0.05.
- Precision@4 is low by construction: most questions have only one relevant page.
- "Original scorer" means the old ranking function on the **new** chunks, not the complete old system.

**Semantic and hybrid have not been measured**, because no API key was available while building. I expect them to do better on paraphrased questions; treat that as a hypothesis until you run it.

### Your own dataset
```json
{ "questions": [ {
  "id": "q1",
  "question": "What is a TLB hit?",
  "relevant": [ { "document": "os-memory.pdf", "page": 2 } ],
  "expectedAnswer": "The entry is found in the TLB."
} ] }
```
`relevantChunkIds` (`"file.pdf:3"` in memory mode) can replace `relevant`. `expectedAnswer` is for your own review; answers are not scored automatically. Run with `--docs folder --dataset file.json`.
