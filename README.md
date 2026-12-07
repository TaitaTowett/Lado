# Lado

The domain and hosting infrastructure layer for AI-built applications.

The repository now includes the first **agent infrastructure slice** alongside
the Next.js frontend and NestJS API: scoped/revocable agent tokens, a remote MCP
endpoint, encrypted per-organization Cloudflare credentials, live Registrar
search/check/registration tools, and Cloudflare Pages project/deployment tools.
Domain registration rechecks the current price and requires explicit approval;
auto-renew is disabled. Pages deployments target existing projects connected
to an authorized Git repository.

GitHub Pages serves the frontend bundle; its dashboard becomes interactive when
connected to the separately hosted API. The API, PostgreSQL, and provider
integrations are not hosted by GitHub Pages. Lado is not yet a multi-provider
control plane and does not yet provision arbitrary application builds,
databases, or hosting from scratch.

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
[docs/security.md](docs/security.md), and
[docs/agent-integrations.md](docs/agent-integrations.md).
