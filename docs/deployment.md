# Deployment

## Local development

1. Install Node.js 20.11+ and pnpm 10.
2. Copy `.env.example` to `.env`; replace `AUTH_JWT_SECRET` with a random
   secret of at least 32 characters.
3. Run `docker compose up -d`.
4. Run `pnpm install`, `pnpm db:generate`, and `pnpm db:migrate`.
5. Run `pnpm dev` to start the API and web app.

The API listens on port 4000 and the web app on port 3000.

## Vercel (web)

Import `TaitaTowett/Lado` into Vercel and set the project Root Directory to
`apps/web`. Configure `NEXT_PUBLIC_API_URL` with the public API origin. The
API must allow the generated Vercel URL in `WEB_ORIGIN`.

The database, Redis, and NestJS API are not deployed by Vercel’s web project.
Deploy them to a Node-compatible host and managed PostgreSQL/Redis providers,
then set `DATABASE_URL`, `REDIS_URL`, `AUTH_JWT_SECRET`, `WEB_ORIGIN`, and
`COOKIE_SAME_SITE=none` on the API. Run `pnpm db:deploy` as a release step.
Use HTTPS for both origins.

GitHub Pages is not suitable for this app because it requires server-side
rendering and an API.

## GitHub Actions

Pull requests run the API test suite and build the API and web applications.
