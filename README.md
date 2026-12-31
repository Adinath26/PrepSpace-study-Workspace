# PrepSpace — AI study workspace with semantic RAG

Upload PDF notes into notebooks and ask questions across one or many of them. Answers are built from retrieved passages and cite the document and page, and a click opens that page.

## Features
- Notebooks, PDF upload, authenticated PDF viewer
- Semantic, keyword (BM25) and hybrid (Reciprocal Rank Fusion) retrieval
- Multi-document chat with follow-up question rewriting, streaming and saved history
- Server-validated page citations
- Summaries, concept explanations, topic-specific flashcards and quizzes (schema-validated)
- Processing status and retry, light and dark themes, responsive layout
- Retrieval evaluation script and automated tests

## Stack
React 18, Vite, Tailwind CSS · Node.js, Express · MongoDB Atlas, Mongoose 9, Atlas Vector Search · Gemini (`gemini-3.8-flash`, `gemini-embedding-2`) · unpdf, Zod, JWT, bcrypt, Multer

The RAG pipeline is written directly (no LangChain), and Gemini is called over REST.

## Quick start
Needs Node 20.19+, a Gemini API key and a MongoDB database. Full steps are in [SETUP_GUIDE.md](SETUP_GUIDE.md).

```bash
cd prepspace-backend
npm ci
cp .env.example .env          # fill in MONGODB_URI, JWT_SECRET, GEMINI_API_KEY
npm run create-index          # Atlas only
npm run dev

# second terminal
cd prepspace-frontend
npm ci
cp .env.example .env
npm run dev                   # http://localhost:5173
```

## Commands (backend)
| Command | What it does |
| --- | --- |
| `npm test` | Unit and API tests. The API tests need MongoDB; they drop the test database |
| `npm run lint` | ESLint |
| `npm run evaluate` | Compare retrieval methods |
| `npm run reindex` | Index documents uploaded before this version |
| `npm run create-index` | Create the Atlas Vector Search index |

Tests use `TEST_MONGODB_URI` (default `mongodb://127.0.0.1:27017/prepspace_test`). Gemini is faked, so no key is needed.

## Deployment
- **Database:** MongoDB Atlas, with the vector index from the setup guide.
- **Backend:** any Node host that runs one long-lived instance with a **persistent disk** for `uploads/`. Set the variables from `.env.example`, `NODE_ENV=production`, `CLIENT_ORIGIN=<frontend URL>`. Start with `npm start`. Hosts with temporary disks lose uploaded PDFs on restart.
- **Frontend:** `npm run build` and serve `dist/` from any static host, with all routes rewritten to `index.html`. Set `VITE_API_BASE_URL` before building.

Indexing runs in an in-process queue and rate limits are held in memory, so run a single instance.

## Documentation
[Architecture](ARCHITECTURE.md) · [RAG pipeline](RAG_PIPELINE.md) · [Setup](SETUP_GUIDE.md) · [Interview prep](INTERVIEW_PREPARATION.md) · [Resume](RESUME.md)
