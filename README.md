# NexusAI — AI-Powered Customer Support Platform

NexusAI is a full-stack, multi-tenant customer support SaaS platform that combines intelligent ticket management, role-based access control, and Retrieval-Augmented Generation (RAG) to help support teams resolve customer queries efficiently.

Built using React, TypeScript, Node.js, PostgreSQL, pgvector, and Google Gemini, NexusAI provides AI-assisted ticket summarisation, classification, and knowledge-grounded response generation.

**Live Application:** https://nexusai-frontend-tq63.onrender.com

**Backend Health:** https://nexusai-api-rny4.onrender.com/health

**GitHub:** https://github.com/prathamxxh/NexusAI

---

## Features

### AI-Powered Customer Support
- AI-generated ticket summaries.
- Automatic ticket classification using Google Gemini.
- Context-aware AI response drafting.
- Retrieval-Augmented Generation using organisation-specific knowledge.
- Relevant knowledge-base source references in generated responses.

### Ticket Management
- Customer ticket creation and tracking.
- Agent assignment and ticket prioritisation.
- Status management, filtering, sorting and pagination.
- Customer-visible replies and staff-only internal notes.
- Ticket activity timeline.
- Attachment uploads and access checks.

### Knowledge Management and RAG
- Knowledge-base article management.
- PDF and TXT document ingestion.
- Text extraction and document chunking.
- Gemini embedding generation.
- Vector embeddings stored using PostgreSQL and pgvector.
- Organisation-scoped semantic retrieval.
- Background document indexing with retry handling.

### Security and Multi-Tenancy
- Cookie-based authentication.
- Role-based access control: Customer, Agent and Admin.
- CSRF protection.
- Secure session handling.
- Organisation-level data isolation.
- Protected ticket and knowledge-base access.
- Account settings and session management.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router, Tailwind CSS |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL 16, pgvector |
| ORM | Prisma |
| AI | Google Gemini API |
| Embeddings | Gemini Embedding API (`gemini-embedding-001`) |
| Embedding Dimensions | 1536 |
| RAG | Vector similarity search, semantic retrieval, document chunking |
| Testing | Vitest, Supertest |
| Infrastructure | Docker Compose, Render, Neon PostgreSQL |
| Version Control | Git, GitHub |

---

## System Architecture

```text
                 React Frontend
                 (Vite + TypeScript)
                        |
                        | HTTPS / REST API
                        |
                 Express Backend
                 (Node.js + TypeScript)
                        |
              Authentication & RBAC
                        |
                 Application Services
                  /       |       \
                 /        |        \
          Ticketing   Knowledge    Gemini AI
            System      Base       Integration
                         |
                   Document Ingestion
                         |
                   Text Extraction
                         |
                    Text Chunking
                         |
                  Gemini Embeddings
                         |
                  PostgreSQL + pgvector
                         |
                  Semantic Retrieval
                         |
                  Contextual AI Draft
```

---

## AI and RAG Workflow

NexusAI uses Retrieval-Augmented Generation to provide support agents with responses grounded in their organisation's knowledge base.

1. An agent or administrator adds a knowledge-base article or uploads a supported document.
2. The backend extracts and processes the document text.
3. The text is divided into smaller chunks.
4. Google Gemini generates embeddings for the document chunks.
5. Embeddings are stored in PostgreSQL using pgvector.
6. When an agent requests an AI-generated response, the customer's query is converted into an embedding.
7. Semantic similarity search retrieves relevant knowledge chunks within the same organisation.
8. Retrieved context is supplied to Gemini.
9. Gemini generates a contextual response.
10. The support agent reviews the suggested response before using it.

**Embedding configuration:**
- Model: `gemini-embedding-001`
- Dimensions: 1536
- Vector storage: PostgreSQL + pgvector

---

## Live Deployment

| Component | URL |
|---|---|
| Frontend | https://nexusai-frontend-tq63.onrender.com |
| Backend API | https://nexusai-api-rny4.onrender.com |
| Health Check | https://nexusai-api-rny4.onrender.com/health |

**Hosting:** Render

**Database:** Neon PostgreSQL

---

## Local Development Setup

### Requirements

- Node.js 20.6 or newer
- npm
- Docker Desktop
- Google Gemini API key for live AI functionality

### 1. Clone the Repository

```bash
git clone https://github.com/prathamxxh/NexusAI.git
cd NexusAI
```

### 2. Start PostgreSQL and pgvector

From the repository root:

```bash
docker compose up -d
docker compose ps
```

The database is exposed on host port `5433` to avoid conflicts with a local PostgreSQL installation.

### 3. Configure and Start the Backend

```bash
cd server
cp .env.example .env
npm ci
npm run setup
npm run typecheck
npm run dev
```

Configure the environment variables in `server/.env`.

Add your own Google Gemini API key to enable AI features.

The backend runs at:

`http://localhost:4000`

### 4. Configure and Start the Frontend

Open a second terminal from the repository root:

```bash
cd client
cp .env.example .env
npm ci
npm run typecheck
npm run build
npm run dev
```

Open the application:

`http://localhost:5173`

---

## Local Demo Accounts

The seed script creates a local `demo` organisation with the following development accounts.

| Role | Email |
|---|---|
| Customer | customer@demo.test |
| Agent | agent@demo.test |
| Admin | admin@demo.test |

**Password for all accounts:** `demo12345`

These credentials are intended for local development only and must never be used in production.

---

## Testing

The backend uses Vitest and Supertest for automated testing.

### Backend Tests

```bash
cd server
npm test
```

**Latest recorded test result:**
- 80 tests passed.
- 1 test skipped.

### Backend Type Checking

```bash
npm run typecheck
```

### Frontend Checks

```bash
cd client
npm run typecheck
npm run build
```

**Important:** The test setup can clear tables in its configured test database. Always use a dedicated test database, never your development or production database.

With the bundled Docker database, create the test database once from the repository root:

```bash
docker compose exec db createdb -U postgres nexusai_test
```

The default test URL is:

```text
postgresql://postgres:postgres@localhost:5433/nexusai_test
```

You can override it using `TEST_DATABASE_URL`.

---

## Environment Configuration

Backend environment variables are documented in:

`server/.env.example`

Important configuration:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `CLIENT_ORIGIN` | Allowed frontend origin |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Gemini chat model |
| `GEMINI_EMBEDDING_MODEL` | Gemini embedding model; defaults to `gemini-embedding-001` |
| `PORT` | Backend server port |
| `NODE_ENV` | Application environment |
| `RAG_MIN_SCORE` | Retrieval similarity threshold |
| `INGEST_MAX_ATTEMPTS` | Maximum document ingestion attempts |
| `INGEST_RETRY_BASE_SECONDS` | Base retry delay |
| `INGEST_POLL_SECONDS` | Background ingestion polling interval |

The frontend environment configuration is documented in:

`client/.env.example`

**Security:** Never commit `.env` files, database credentials, API keys or private customer information.

---

## Security and Production Considerations

- Authentication and role-based authorisation protect application features.
- Organisation-scoped queries help prevent cross-tenant data exposure.
- CSRF protection and secure session-cookie configuration are implemented.
- AI-generated responses are suggestions and should be reviewed by support agents.
- Retrieval citations identify source material but do not guarantee that every generated claim is supported.
- Password-reset email delivery requires a configured email provider.
- Scanned or image-only PDFs are not OCR-processed.
- Production deployments should maintain backups, monitoring, rate limits, secure credentials and upload scanning.

---

## Repository Structure

```text
NexusAI/
├── client/                  # React + TypeScript frontend
├── server/                  # Express + TypeScript backend
│   ├── prisma/              # Prisma schema and migrations
│   ├── src/                 # Routes, controllers and services
│   └── tests/               # Automated backend tests
├── docs/
│   └── index.html           # Project showcase landing page
├── docker-compose.yml       # PostgreSQL + pgvector
├── SECURITY_REVIEW.md       # Security review notes
└── README.md
```

---

## Project Highlights

- Developed a full-stack multi-tenant customer support SaaS application.
- Integrated Google Gemini for AI-assisted support workflows.
- Implemented a RAG pipeline using Gemini embeddings and PostgreSQL pgvector.
- Built organisation-scoped semantic knowledge retrieval.
- Implemented authentication, CSRF protection and role-based permissions.
- Verified ticket and knowledge-base isolation across separate organisations.
- Developed automated backend tests using Vitest and Supertest.
- Deployed the frontend and backend using Render and Neon PostgreSQL.

---

## Future Improvements

- Production email-provider integration for password resets.
- OCR support for scanned documents.
- Expanded end-to-end and integration testing.
- Improved retrieval evaluation and relevance tuning.
- Monitoring, logging and operational observability.

---

## License

No open-source license has currently been specified. All rights reserved unless a license is added to this repository.