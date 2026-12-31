# Architecture

```mermaid
flowchart LR
  UI[React app] -->|REST + SSE, JWT| API[Express]
  API --> Auth[auth, validation, rate limit]
  Auth --> C[controllers]
  C --> S[services]
  S --> M[(MongoDB Atlas)]
  S --> G[Gemini API]
  C --> F[uploads/ on disk]
```

## Backend folders
```
app.js / server.js   Express app and startup
config/              env validation, database, upload, vector index definition
routes/              URL -> middleware -> controller
controllers/         HTTP in and out
services/
  pdfService            page-by-page text extraction and cleaning
  chunkingService       recursive chunking with overlap
  embeddingService      document and query embeddings
  ingestionService      processing queue, statuses, cascade delete
  keywordService        BM25, plus the original scorer
  vectorSearchService   $vectorSearch or exact cosine
  retrievalService      keyword / semantic / hybrid, RRF, deduplication
  scopeService          which documents this user may search
  ragService            rewrite, retrieve, prompt, generate, persist
  citationService       validate [Sn] references
  studyService          summary, explain, flashcards, quiz
  geminiService         HTTP client: timeout, retry, streaming
models/  validators/  middleware/  utils/  scripts/  eval/  tests/
```

## Database
```mermaid
erDiagram
  USER ||--o{ NOTEBOOK : owns
  NOTEBOOK ||--o{ DOCUMENT : contains
  DOCUMENT ||--o{ CHUNK : "split into"
  USER ||--o{ CHATHISTORY : has
  DOCUMENT |o--o{ CHATHISTORY : "single-doc chat"
  NOTEBOOK |o--o{ CHATHISTORY : "multi-doc chat"
  DOCUMENT |o--o{ FLASHCARD : source
  DOCUMENT |o--o{ QUIZ : source
```

| Collection | Main fields | Indexes |
| --- | --- | --- |
| documents | userId, notebookId, title, fileUrl, status, processingError, pageCount, chunkCount, embeddingModel, embeddingDimensions | {userId, notebookId, createdAt} |
| chunks | userId, notebookId, documentId, chunkIndex, pageNumber, text, textHash, embedding, embeddingModel, embeddingDimensions, createdAt | unique {documentId, chunkIndex}; {userId, documentId}; {userId, textHash}; vector index |
| chathistories | userId, documentId or notebookId, messages[{role, content, sources[]}] | {userId, documentId, updatedAt}; {userId, notebookId, updatedAt} |
| flashcards, quizzes | userId, documentId or notebookId, cards or questions | userId, documentId, notebookId |

Chunks have their own collection because vector search indexes one vector per document, and large arrays inside a parent would approach MongoDB's 16 MB limit.

## Ingestion
```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant Q as Queue
  participant G as Gemini
  participant D as MongoDB
  B->>A: POST /api/documents (PDF)
  A->>D: Document status=processing
  A-->>B: 201
  A->>Q: enqueue
  Q->>Q: extract pages, chunk
  Q->>D: find reusable embeddings by hash
  loop batches
    Q->>G: batchEmbedContents
    Q->>D: insert chunks
  end
  Q->>D: status=ready (or failed)
  B->>A: poll every 3 s
```

## Question answering
```mermaid
sequenceDiagram
  participant B as Browser
  participant R as ragService
  participant D as MongoDB
  participant G as Gemini
  B->>R: POST /api/ai/chat/stream
  R->>D: verify ownership, load history
  opt follow-up
    R->>G: rewrite as standalone query
  end
  R->>G: embed query
  R->>D: vector search + keyword ranking
  R->>R: RRF, deduplicate, trim
  R-->>B: meta (sources)
  R->>G: streamGenerateContent
  G-->>B: delta events
  R->>R: validate citations
  R->>D: save messages
  R-->>B: done (final answer)
```

## API
All routes except register, login and health need `Authorization: Bearer <token>`.

| Route | Purpose |
| --- | --- |
| POST /api/auth/register, /login · GET /me | Accounts |
| /api/notebooks, /api/notebooks/:id | Notebook CRUD |
| GET, POST /api/documents · GET, PUT, DELETE /:id | Documents |
| GET /api/documents/:id/file · POST /:id/reprocess | PDF bytes, retry indexing |
| POST /api/ai/chat, /chat/stream | `{message, documentId \| notebookId + documentIds, conversationId?, mode?}` |
| GET /api/ai/conversations | Latest conversation for a document or notebook |
| POST /api/ai/summary, /explain, /flashcards, /quiz | Study tools (`topic`, `count`, `difficulty`) |
| /api/flashcards, /api/quizzes | Saved material, grading, results |

Errors are `{ "message": "..." }`. A resource you don't own returns 404, the same as a missing one.

## Security
- Every document lookup includes `userId`; vector and keyword queries filter by it again, and results are checked once more in code.
- PDFs are no longer public static files.
- Uploads are checked for type, size and `%PDF-` header, and get random names.
- Zod validates input; rate limits cover login, upload and AI routes.
- Logs hold ids, counts and timings, never document text, questions or keys.
- Known gap: the JWT is in `localStorage`, so an XSS bug would expose it. httpOnly cookies with CSRF protection would be the next step.
