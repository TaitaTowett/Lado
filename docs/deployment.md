# Deployment

## Local development

1. Install Node.js 20.11+ and pnpm 10.
2. Copy `.env.example` to `.env`; replace `AUTH_JWT_SECRET` with a random
   secret of at least 32 characters.
3. Run `docker compose up -d`.
4. Run `pnpm install`, `pnpm db:generate`, and `pnpm db:migrate`.
5. Run `pnpm dev` to start the API and web app.

The API listens on port 4000 and the web app on port 3000.

## GitHub Pages

The GitHub Pages deployment publishes a static frontend from the `main` branch.
It uses the repository name as Next.js `basePath`, so the site URL is
`https://taitatowett.github.io/Lado/`.

The static build clearly identifies itself as a preview and does not present
working sign-in or project-management controls. GitHub Pages cannot run the
NestJS API, PostgreSQL, or Redis. To enable those features later, deploy the API
and data services separately, set `NEXT_PUBLIC_API_URL` to its HTTPS origin,
and set `WEB_ORIGIN` and `COOKIE_SAME_SITE=none` on the API. Run `pnpm db:deploy`
as a release step.

To enable deployment, confirm the repository’s **Settings → Pages → Build and
deployment** source is set to **GitHub Actions**. The workflow at
`.github/workflows/deploy-pages.yml` builds and publishes `apps/web/out` on
pushes to `main`.

## Agent infrastructure API

The static Pages preview does not host the API. Deploy `apps/api` as a
Node-compatible service with PostgreSQL, run `pnpm db:deploy`, and configure
`AUTH_JWT_SECRET`, `WEB_ORIGIN`, `DATABASE_URL`, and `PROVIDER_ENCRYPTION_KEY`.
Generate the encryption key with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
and keep it private and unchanged across restarts. See
[agent-integrations.md](agent-integrations.md) for provider and MCP setup.

## CI

Pull requests run API unit and integration tests and build both applications.
