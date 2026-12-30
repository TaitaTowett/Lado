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
Streamable HTTP MCP endpoint at `/api/v1/mcp`. Domain commerce uses Lado's
OpenSRS reseller credentials rather than customer Cloudflare credentials.
Quotes persist the provider charge, separate USD $2 fee, operator-entered CBK
USD/KES selling rate, rounded KES total, and expiry. Domain registrant data is
encrypted with `COMMERCE_ENCRYPTION_KEY`. Payment requests use Daraja STK Push;
callback data is reconciled with an STK query before fulfillment. Order
transitions are persisted to PostgreSQL, and uncertain external outcomes are
not retried automatically.

Cloudflare credentials remain organization-scoped and are encrypted at rest
using AES-256-GCM; `PROVIDER_ENCRYPTION_KEY` must be a private, persistent
32-byte hex key. Cloudflare Pages checkout creates free-tier projects from
repositories already authorized in the organization's Cloudflare account after
M-Pesa payment. The organization pays Lado's separate $2 service fee; paid or
usage-based plans and GitHub authorization are not supported. Existing project
deployment tools remain available.

GitHub Pages exports the frontend as static assets;
the dashboard is client-interactive when `NEXT_PUBLIC_API_URL` points to the
separately deployed API. Configure `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`, and
`PROVIDER_ENCRYPTION_KEY` for those environments. See
[agent-integrations.md](agent-integrations.md).

See [deployment.md](deployment.md) for environment and deployment steps.
