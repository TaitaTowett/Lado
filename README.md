# Lado

The domain and hosting infrastructure layer for AI-built applications.

This repository currently implements **Phase 1: Foundation**: a Next.js
frontend, NestJS API, PostgreSQL/Prisma tenant model, authentication,
organizations, roles, project CRUD, Docker development services, API docs,
and CI checks. GitHub Pages publishes a static preview only; account and
project operations require a separately hosted API. Domain registration,
hosting, deployments, MCP, and billing are not implemented yet.

## Requirements

- Node.js 20.11 or newer
- pnpm 10
- Docker Desktop with Compose

## Run locally

```powershell
Copy-Item .env.example .env
# Set AUTH_JWT_SECRET in .env to a random value of at least 32 characters.
docker compose up -d
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The API and interactive
OpenAPI documentation are at `http://localhost:4000` and
`http://localhost:4000/docs`.

## Tests and builds

```powershell
pnpm --filter @lado/api test
pnpm --filter @lado/api build
pnpm --filter @lado/web build
```

See [docs/deployment.md](docs/deployment.md),
[docs/architecture.md](docs/architecture.md), and
[docs/security.md](docs/security.md).
