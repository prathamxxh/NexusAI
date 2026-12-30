# NexusAI — AI-Powered Customer Support Platform

NexusAI is a multi-tenant customer-support application built with React, TypeScript, Node.js, Express and PostgreSQL. It combines ticket workflows with an organisation-scoped knowledge base and retrieval-augmented generation (RAG) for AI-assisted support.

> **Project status:** Portfolio/development project. The application has been run locally, but production deployment, email delivery and production operations require additional configuration. Do not use the demo setup for real customer data.

## Features

- Cookie-based authentication, role-aware access and CSRF protection.
- Customer, agent and administrator roles with organisation-scoped access.
- Ticket creation, search, combined filters, sorting, pagination, assignment, priority and status management.
- Customer-visible replies, staff-only internal notes, tags and ticket activity timeline.
- Attachment upload and access checks for supported file types.
- Knowledge-base article management and PDF/TXT document ingestion.
- Background document indexing with retry handling.
- Text extraction, chunking and OpenAI embeddings stored in PostgreSQL with pgvector.
- Semantic retrieval with organisation filtering and source metadata for AI-assisted replies.
- AI ticket summarisation and classification.
- Account settings, password changes/reset flows and session management.
- Automated backend tests using Vitest and Supertest.

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router, Tailwind CSS |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL 16, pgvector, Prisma ORM |
| AI | OpenAI chat and embedding APIs |
| Testing | Vitest, Supertest |
| Local infrastructure | Docker Compose |

## Requirements

- Node.js 20.6 or newer
- npm
- Docker Desktop
- An OpenAI API key for embedding/indexing and live AI features

## Run locally

### 1. Start PostgreSQL + pgvector

From the repository root:

```bash
docker compose up -d
docker compose ps
```

The database is exposed on host port `5433` to avoid the common local PostgreSQL port `5432`.

### 2. Configure and start the backend

```bash
cd server
cp .env.example .env
npm ci
npm run setup
npm run typecheck
npm run dev
```

Edit `server/.env` and set `OPENAI_API_KEY` to your own key if you want to use AI and RAG features. Keep this key private; never commit `.env`. The API runs on `http://localhost:4000` by default.

### 3. Configure and start the frontend

Open a second terminal from the repository root:

```bash
cd client
cp .env.example .env
npm ci
npm run typecheck
npm run build
npm run dev
```

Open `http://localhost:5173`. The frontend API URL is configured by `VITE_API_URL` in `client/.env`.

## Local demo accounts

The seed script creates a `demo` workspace and these local-only accounts (password for all: `demo12345`):

- `customer@demo.test`
- `agent@demo.test`
- `admin@demo.test`

These credentials are for local development only. Do not use them in a deployed environment.

## Tests and checks

Backend type check:

```bash
cd server
npm run typecheck
```

Backend automated tests:

```bash
npm test
```

**Important:** The test setup clears tables in its configured test database. Run tests only against a dedicated database whose name contains `test`, never against your development or production database. With the bundled Docker database, create it once from the repository root:

```bash
docker compose exec db createdb -U postgres nexusai_test
```

The default test URL is `postgresql://postgres:postgres@localhost:5433/nexusai_test`. You can override it with `TEST_DATABASE_URL`.

Frontend checks:

```bash
cd client
npm run typecheck
npm run build
```

## Environment variables

Backend configuration is documented in `server/.env.example`. Important values include:

- `DATABASE_URL` — PostgreSQL connection string.
- `CLIENT_ORIGIN` — allowed frontend origin.
- `OPENAI_API_KEY` — required for real embeddings and AI operations.
- `OPENAI_MODEL` — chat model (default: `gpt-4o-mini`).
- `OPENAI_EMBEDDING_MODEL` — embedding model (default: `text-embedding-3-small`).
- `PORT` — API port (default: `4000`).
- `RAG_MIN_SCORE` — retrieval score threshold; current default is an initial value and should be evaluated against representative queries.
- `INGEST_MAX_ATTEMPTS`, `INGEST_RETRY_BASE_SECONDS`, `INGEST_POLL_SECONDS` — ingestion retry/worker settings.

Frontend configuration is documented in `client/.env.example`.

## Security and production limitations

- Do not commit `.env` files, API keys, passwords, database dumps or customer data.
- The seed accounts and password are intentionally predictable and must not be used in production.
- Password-reset email delivery requires configuring a real email provider in `server/src/services/mailer.ts`. In local development, reset links may be printed to the server log.
- Configure HTTPS, secure production cookies, unique secrets, managed database credentials, backups, monitoring, rate limits and upload scanning before production use.
- Review `SECURITY_REVIEW.md` before any deployment.
- AI output is a suggestion and should be reviewed by a human agent. Retrieval citations identify source material but do not guarantee that every generated claim is supported.
- Scanned/image-only PDFs are not OCR-processed.

## Repository structure

```text
nexusai/
├── client/                 # React + TypeScript frontend
├── server/                 # Express + TypeScript API
│   ├── prisma/              # Prisma schema and migrations
│   ├── src/                 # Routes, controllers, services and middleware
│   └── tests/               # Backend tests and fixtures
├── docker-compose.yml       # Local PostgreSQL + pgvector
├── SECURITY_REVIEW.md       # Security review notes
└── README.md
```

## License

No license is currently specified. All rights are reserved unless a license is added to this repository.
