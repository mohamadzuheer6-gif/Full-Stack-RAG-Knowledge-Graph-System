<h1 align="center">
  <img src="img/logo.png" alt="RagUi logo" width="240" />
</h1>

<p align="center">
  <strong>Full-stack RAG and knowledge graph system</strong><br />
  Ingest documents, retrieve grounded context, and explore relationships through a self-hosted web application.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white" alt="Python 3.12" />
  <img src="https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Next.js-14-black?logo=next.js" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL and pgvector" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
</p>

RagUi is a self-hosted, full-stack Retrieval-Augmented Generation application. It parses and chunks documents, stores text and embeddings in PostgreSQL with `pgvector`, and answers questions with retrieved context and source references. Retrieval can use semantic search, PostgreSQL full-text search, hybrid Reciprocal Rank Fusion (RRF), or an optional entity-based GraphRAG path.

The application combines a FastAPI backend with a Next.js/React interface. Models can run locally through Ollama and Sentence Transformers or use OpenAI-compatible API providers.

## Key features

- **Document ingestion:** Upload PDF, DOCX, HTML, PPTX, and Markdown files. Docling extracts document content, with optional OCR for scanned PDFs.
- **Context-aware chunking:** Docling's HybridChunker creates chunks with token counts, heading hierarchy, and page provenance.
- **Embeddings and storage:** Generate embeddings locally or through a compatible API. PostgreSQL stores file metadata, chat history, graph data, and model-specific chunk tables; `pgvector` stores vectors.
- **Multiple retrieval strategies:** Semantic vector search, PostgreSQL full-text search, hybrid search fused with configurable RRF weights, and entity-based GraphRAG with one- or two-hop relation traversal and hybrid fallback.
- **Grounded, streaming chat:** The backend retrieves document chunks, includes them in the generation prompt, streams responses over Server-Sent Events, and returns source chunks for citations.
- **Knowledge graph:** Optionally extract entities and relationships in background jobs. Explore file/chunk and entity/relation layers in an interactive graph, with filters and chat links.
- **Persistent conversations:** Save sessions and messages in PostgreSQL, resume previous sessions, and retain source metadata for chat citations.
- **Provider flexibility:** Configure local models or OpenAI-compatible providers for generation and embeddings. Provider settings and keys are configured in the app and persisted in browser storage.
- **Operational safeguards:** Upload validation and size limits, duplicate-file detection, configurable bearer-token protection, rate limiting, structured logs, and non-root production containers.
- **Docker deployment and CI:** Docker Compose supports development and production stacks, with an optional nginx reverse proxy. GitHub Actions runs backend tests, frontend type checking, and a production build.

## Architecture

```mermaid
flowchart LR
    U["Next.js / React UI"] -->|"Upload, chat, settings"| A["FastAPI REST + SSE"]
    A --> P["Docling parser"]
    P --> C["HybridChunker"]
    C --> E["Sentence Transformers or API embeddings"]
    E --> D[("PostgreSQL + pgvector")]
    A --> R["Semantic / full-text / hybrid retrieval"]
    R --> D
    A --> G["Optional entity extraction and GraphRAG"]
    G --> D
    A --> L["Ollama or OpenAI-compatible LLM"]
```

### Request workflows

**Ingestion:** file upload → type/size checks and duplicate detection → Docling parsing → contextual chunking → embedding → PostgreSQL/pgvector storage → optional background entity extraction.

**Chat:** user question → selected retrieval strategy → retrieved chunks → grounded prompt → streamed LLM response with source chunks → persisted messages and session.

**GraphRAG:** match query terms to extracted entities → traverse related entities and their source chunks → return graph-grounded context; use hybrid retrieval when graph matches or chunks are unavailable.

## Tech stack

| Area | Technologies |
|---|---|
| Backend and APIs | Python 3.12, FastAPI, Pydantic, asyncpg, Server-Sent Events |
| Document processing | Docling, Docling HybridChunker, optional PDF OCR |
| Retrieval and graph | PostgreSQL full-text search, pgvector, RRF, entity and relation tables |
| Models | Sentence Transformers, Ollama, OpenAI-compatible APIs |
| Frontend | Next.js 14, React 18, TypeScript, Zustand, D3 |
| Database | PostgreSQL 16 with the pgvector extension |
| Deployment and quality | Docker Compose, nginx, pytest, TypeScript, GitHub Actions |

## Project structure

```text
.
├── backend/
│   ├── app/
│   │   ├── routers/       # Health, ingestion, chat, knowledge, and sessions APIs
│   │   ├── services/      # Parsing, chunking, embeddings, retrieval, generation, graph
│   │   ├── models/        # Pydantic request and response schemas
│   │   └── utils/         # Auth, logging, rate limits, and model registry
│   └── tests/             # Backend tests
├── frontend/
│   └── src/
│       ├── app/           # Next.js App Router
│       ├── components/    # Chat, upload, knowledge graph, history, and settings UI
│       ├── lib/           # API client and shared utilities
│       └── stores/        # Zustand application state
├── docs/                  # Specification and implementation plan
├── scripts/               # Setup and development orchestration
├── nginx/                 # Optional reverse-proxy configuration
├── docker-compose.yml     # Development database
└── docker-compose.prod.yml
```

## Setup and run

### Prerequisites

- Docker Desktop with Docker Compose
- Node.js 20 or later
- Python 3.12

### Development

From the project root:

```bash
npm run setup
npm run dev
```

The setup script creates local environment files from the examples and installs backend and frontend dependencies. The development command starts PostgreSQL, the FastAPI backend, and the Next.js frontend.

| Service | Address |
|---|---|
| Web application | <http://localhost:3000> |
| FastAPI backend | <http://localhost:8000> |
| PostgreSQL | `localhost:5432` |
| Interactive API docs | <http://localhost:8000/docs> |

For separate terminals, start the database with `docker compose up -d db`, the backend with `backend/run-dev.ps1` on Windows or `backend/run-dev.sh` on macOS/Linux, and the frontend with `npm run dev --prefix frontend`.

Local model inference is optional. To use Ollama, install it, pull a chat model (for example, `ollama pull llama3.2`), and configure the provider in the application. API providers can also be configured in Settings.

### Production with Docker Compose

Create and edit the root environment file, then build and start the production stack:

```bash
cp .env.example .env
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

To enable the bundled nginx reverse proxy:

```bash
docker compose -f docker-compose.prod.yml --env-file .env --profile with-proxy up -d --build
```

Set a strong `DB_PASSWORD` before starting production services. Configure `API_AUTH_TOKEN` when the API should require bearer-token authentication. By default, backend and frontend host ports bind to loopback; the optional nginx profile exposes port 80. Review the bind, CORS, and public API URL settings before deploying to a network.

## Configuration

`npm run setup` creates root `.env`, `backend/.env`, and `frontend/.env.local` from their example files if they do not already exist. These local files are ignored by Git. Never commit real credentials.

| Variable | File / purpose |
|---|---|
| `DB_PASSWORD`, `DB_PORT` | Root `.env`; PostgreSQL credentials and development host port |
| `DATABASE_URL` | `backend/.env`; backend PostgreSQL connection for native development |
| `PUBLIC_API_URL`, `NEXT_PUBLIC_API_URL` | Root / frontend environment; browser-facing API URL (frontend value is set at build time) |
| `OLLAMA_BASE_URL` | Root or backend environment; Ollama service address |
| `MAX_UPLOAD_SIZE_MB` | Root or backend environment; upload size limit |
| `ALLOWED_ORIGINS` | Root or backend environment; comma-separated CORS origins |
| `API_AUTH_TOKEN` | Root `.env`; optional bearer token for protected API routes |
| `RATE_LIMIT_PER_MINUTE` | Root `.env`; per-IP limit for mutating API requests (`0` disables it) |
| `RATE_LIMIT_GRAPH_PER_MINUTE` | Root `.env`; per-IP limit for the knowledge graph endpoint (`0` disables it) |
| `ENTITY_MAX_CONCURRENCY`, `ENTITY_MAX_RETRIES` | Root `.env`; background entity extraction worker limits |
| `BACKEND_BIND`, `FRONTEND_BIND` | Root `.env`; production host-interface bindings |
| `WEB_CONCURRENCY` | Root `.env`; number of Uvicorn workers |
| `ENVIRONMENT`, `LOG_LEVEL` | `backend/.env`; backend environment and logging level |

See `.env.example`, `backend/.env.example`, and `frontend/.env.local.example` for the supported example values.

## API overview

The API is rooted at `/api`. When bearer-token authentication is enabled, all routes except `GET /api/health` require the configured token. FastAPI's interactive documentation is available at `/docs` when authentication is not configured.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check and service status |
| `POST` | `/api/ingest` | Upload, parse, chunk, and index a document |
| `POST` | `/api/chat` | Stream a grounded response and retrieved sources over SSE |
| `POST` | `/api/test-key` | Test an API provider key |
| `GET` | `/api/knowledge/stats` | Indexed file, chunk, model, and storage statistics |
| `GET` | `/api/knowledge/files` | List indexed files and extraction status |
| `GET` | `/api/knowledge/graph` | Fetch chunk or entity graph data |
| `GET` | `/api/knowledge/entities` | List extracted entities |
| `POST` | `/api/knowledge/files/{file_id}/extract-entities` | Queue entity and relation extraction |
| `DELETE` | `/api/knowledge/files/{file_id}` | Delete an indexed file and associated data |
| `GET` | `/api/sessions` | List persisted chat sessions |
| `GET` | `/api/sessions/{session_id}/messages` | Read a session's messages and sources |
| `DELETE` | `/api/sessions/{session_id}` | Delete a chat session |

## Testing and evaluation

Run backend tests from the project root:

```bash
cd backend
python -m pytest tests -q
```

Run frontend checks:

```bash
npm run typecheck --prefix frontend
npm run build --prefix frontend
```

The GitHub Actions workflow runs the backend test suite, frontend TypeScript type check, and production build. Tests cover backend wiring, authentication, API behavior, entity extraction, and GraphRAG/retrieval logic. The repository does not currently include a separate offline retrieval benchmark or quantitative LLM evaluation harness.

## Security and error handling

- Upload type and size are validated; duplicate files are rejected with HTTP 409.
- Optional bearer-token authentication protects API routes, and rate limits can be configured for mutating requests and graph queries.
- Unexpected ingestion and chat failures are logged server-side and return generic client-facing errors; provider errors are reported where appropriate.
- Provider keys are configured in the browser and sent with requests rather than stored in backend extraction-job records. Use trusted deployments and review [SECURITY.md](SECURITY.md) before exposing the service beyond a local environment.

## Documentation

- [Specification](docs/SPECIFICATION.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Security guidance](SECURITY.md)
- [Development guidelines](CONTRIBUTING.md)
