# Setup guide

## 1. Gemini API key
1. Create a key at https://aistudio.google.com/apikey and put it in `GEMINI_API_KEY`.
2. The free tier has per-minute and per-day limits that vary by model and account. Check yours in AI Studio. Google may use free-tier content to improve its products, so don't upload private material on it.

Model choices were checked against Google's documentation and deprecation page (dated October–November 2026). If a model stops working, check https://ai.google.dev/gemini-api/docs/deprecations and change the variable. The app uses the `generateContent` REST API, which is supported but considered legacy next to Google's newer Interactions API.

## 2. MongoDB Atlas
1. Create a free cluster at https://cloud.mongodb.com.
2. Add a database user, and allow your IP under Network Access.
3. Copy the connection string into `MONGODB_URI` and add a database name, e.g. `...mongodb.net/prepspace?...`. If your existing data is in a particular database, keep that name.

The free tier has limited storage (512 MB) and a limited number of search indexes. Each 768-number embedding takes several KB, so indexes and text add up.

## 3. Environment variables
Copy both `.env.example` files to `.env`. Required: `MONGODB_URI`, `JWT_SECRET` (16+ characters; use 32+), `GEMINI_API_KEY`; frontend: `VITE_API_BASE_URL`. Everything else has a default, listed in `prepspace-backend/.env.example`.

## 4. Vector search index
Script: `npm run create-index`.

By hand: Atlas → your cluster → **Atlas Search** (or Search & Vector Search) → **Create Search Index** → **Vector Search** → JSON editor → your database, collection `chunks`, name `chunk_vector_index` → paste:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
    { "type": "filter", "path": "userId" },
    { "type": "filter", "path": "notebookId" },
    { "type": "filter", "path": "documentId" },
    { "type": "filter", "path": "embeddingModel" }
  ]
}
```
Wait for **Active**. `numDimensions` must equal `EMBEDDING_DIMENSIONS`. If the `chunks` collection doesn't exist yet, the script creates it.

### Without Atlas
Set `VECTOR_SEARCH_BACKEND=exact` to use a local MongoDB. Similarity is then computed in Node over every chunk in scope: correct, but it doesn't scale.

## 5. Existing documents
Back up your database, keep your old PDFs in `prepspace-backend/uploads/` (they are **not** in this download), then:
```bash
npm run reindex          # anything not yet indexed
npm run reindex -- --all # everything, after changing chunk settings
```
You can also press **Index** on a document in the app.

## 6. Troubleshooting
| Symptom | Fix |
| --- | --- |
| "Invalid environment configuration" | The message names the variable |
| "Vector search failed" | Index missing, still building, or wrong name |
| Semantic search finds nothing | Check the index is Active and its dimensions match; a new upload can take a few seconds to appear; try lowering `RAG_MIN_VECTOR_SCORE` |
| "API key was rejected" / "model was not found" | Check the key and model names |
| Rate limited, or document Failed during indexing | Wait, then retry; finished batches are reused |
| "No selectable text" | Scanned PDF; OCR isn't supported |
| "The file is missing on the server" | The PDF isn't in `uploads/` |
| Cannot connect to Atlas | Check IP access list and password |
| PDF pane is blank | Some mobile browsers can't show PDFs inline; use "Open in tab" |
| Browser blocks requests (CORS) | `CLIENT_ORIGIN` must match the frontend URL exactly |
