# Architecture

Lado starts as a pnpm monorepo with a modular NestJS REST API and a Next.js
App Router frontend. PostgreSQL is the source of truth; Prisma owns the schema
and migrations. Redis is provisioned for future background processing and is
not yet used by Phase 1.

Organizations are tenant boundaries. Every project query is scoped by both
the authenticated user’s membership and the organization ID from the route.
Roles are `OWNER`, `ADMIN`, and `MEMBER`; organization and project mutations
require an owner or admin, while members can read projects.

The API also exposes scoped, revocable agent bearer tokens and a stateless
Streamable HTTP MCP endpoint at `/api/v1/mcp`. MCP tools call shared
Cloudflare Registrar and Pages services. Cloudflare credentials are
organization-scoped and encrypted at rest using AES-256-GCM;
`PROVIDER_ENCRYPTION_KEY` must be a private, persistent 32-byte hex key.
Domain registration checks live availability and price again and requires the
agent to pass the exact confirmed price; automatic renewal is disabled.

Cloudflare Pages deployments currently target projects already connected to an
authorized Git repository. GitHub Pages exports the frontend as static assets;
the dashboard is client-interactive when `NEXT_PUBLIC_API_URL` points to the
separately deployed API. Configure `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`, and
`PROVIDER_ENCRYPTION_KEY` for those environments. See
[agent-integrations.md](agent-integrations.md).

See [deployment.md](deployment.md) for environment and deployment steps.
