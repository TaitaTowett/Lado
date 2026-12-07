# Architecture

Lado starts as a pnpm monorepo with a modular NestJS REST API and a Next.js
App Router frontend. PostgreSQL is the source of truth; Prisma owns the schema
and migrations. Redis is provisioned for future background processing and is
not yet used by Phase 1.

Organizations are tenant boundaries. Every project query is scoped by both
the authenticated user’s membership and the organization ID from the route.
Roles are `OWNER`, `ADMIN`, and `MEMBER`; organization and project mutations
require an owner or admin, while members can read projects.

The GitHub Pages build is a static preview of the web app. The API requires a
separate Node-compatible service, PostgreSQL, and Redis. Configure
`WEB_ORIGIN` and `NEXT_PUBLIC_API_URL` for those deployed origins before
enabling account and project operations.

See [deployment.md](deployment.md) for environment and deployment steps.
