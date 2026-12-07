# Agent infrastructure integrations

Lado exposes infrastructure operations through a stateless Streamable HTTP
MCP endpoint:

```text
https://<your-api-host>/api/v1/mcp
```

The API must be deployed separately from the GitHub Pages frontend; see
[deployment.md](deployment.md) for Railway setup.
Create an agent token from an authenticated browser session with
`POST /api/v1/auth/agent-tokens`. The plaintext token is returned once. Send it
to MCP clients as `Authorization: Bearer <token>` and store it in the client’s
secret manager, not in source control.

Available token scopes:

- `domains:read`: search domains and check live availability/pricing.
- `domains:purchase`: register a domain after explicit user approval and exact
  current-price confirmation. Registrations are non-refundable; auto-renew is
  disabled.
- `hosting:read`: list Cloudflare Pages projects and deployments.
- `hosting:deploy`: deploy a branch to an existing Pages project.

## Connect Cloudflare

Set `PROVIDER_ENCRYPTION_KEY` on the API to a persistent random 32-byte hex
value before connecting a provider. The organization owner or administrator
can connect a Cloudflare account with:

```text
PUT /api/v1/organizations/{organizationId}/providers/cloudflare
```

Send `accountId` and `apiToken` in the JSON body. Credentials are encrypted
before being stored and are never returned by the API. Use a Cloudflare API token
limited to the needed Registrar and Pages permissions, and make sure the
account has a default payment method and registrant contact configured before
domain registration.

Cloudflare Pages deployments require a project already connected to an
authorized Git repository. Lado can list projects, trigger a branch deployment,
and list recent deployments; it does not yet create that Git authorization or
build project setup on your behalf.

## MCP client configuration

Configure your MCP client to use the endpoint above with an HTTP bearer-token
header. Exact configuration syntax depends on the client; keep the API token in
its secret store. The endpoint advertises only the tools allowed by the token’s
scopes.

## Domain purchase safeguards

Search results are discovery hints, not availability guarantees. Always call
`domains_check` immediately before presenting the final price. Ask the user to
approve the exact price and currency before calling `domains_register`, and
pass those exact values with `userConfirmedPurchase: true`. Lado rechecks the
price and registrability immediately before submission; if either changed, no
registration is made and the user must review and approve the new price.
