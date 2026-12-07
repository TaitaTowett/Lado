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

The GitHub Pages deployment exports the frontend from the `main` branch. It
uses the repository name as Next.js `basePath`, so the site URL is
`https://taitatowett.github.io/Lado/`. The dashboard includes sign-in, project,
Cloudflare provider, and agent-token controls when its API URL is configured.
Without that URL, the build shows a setup preview. Pages cannot run the NestJS
API or PostgreSQL.

To enable deployment, confirm the repository’s **Settings → Pages → Build and
deployment** source is set to **GitHub Actions**. The workflow at
`.github/workflows/deploy-pages.yml` builds and publishes `apps/web/out` on
pushes to `main`.

## Railway API and database

1. In Railway, create a project, add a PostgreSQL service, and add this
   repository as a service from GitHub. Use the repository root as the service
   root; [railway.json](../railway.json) selects the API Dockerfile, migration
   command, and health check.
2. Set `DATABASE_URL` to the Railway PostgreSQL service reference. Set
   `AUTH_JWT_SECRET` to a unique random value of at least 32 characters,
   `WEB_ORIGIN` to `https://taitatowett.github.io`, and
   `COOKIE_SAME_SITE` to `none`. Railway provides `PORT`.
3. Generate `PROVIDER_ENCRYPTION_KEY` with
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
   Keep the key private and unchanged across restarts. Check Railway pricing
   before provisioning services.
4. Deploy the API and generate its public HTTPS domain. Check
   `https://<api-domain>/api/v1/health` returns `{"status":"ok"}`.
5. In GitHub repository **Settings → Secrets and variables → Actions →
   Variables**, add `NEXT_PUBLIC_API_URL` with the API origin only, e.g.
   `https://<api-domain>` (no path). Rerun the Pages workflow. The Pages build
   will then enable the interactive dashboard and point it at Railway.

The Pages workflow deliberately falls back to the setup preview until
`NEXT_PUBLIC_API_URL` is set. Browser sessions use HTTPS cross-origin cookies;
the API must allow the exact GitHub Pages origin and use
`COOKIE_SAME_SITE=none`. See [agent-integrations.md](agent-integrations.md) for
provider and MCP setup.

## CI

Pull requests run API unit and integration tests and build both applications.
