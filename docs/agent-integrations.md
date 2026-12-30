# Agent infrastructure integrations

Lado exposes a stateless Streamable HTTP MCP endpoint:

```text
https://<your-api-host>/api/v1/mcp
```

Deploy the API separately from the GitHub Pages frontend; see
[deployment.md](deployment.md). Create an agent token from an authenticated
browser session with `POST /api/v1/auth/agent-tokens`. The plaintext token is
returned once. Send it as `Authorization: Bearer <agent-token>` and keep it in
the coding agent's secret manager.

## Scopes and tools

- `domains:read`: exposes `domains_search` and `domains_quote`.
  `domains_search` checks configured TLDs for currently available options;
  `domains_quote` queries Lado's OpenSRS reseller account and returns current
  availability, provider cost, the separate USD $2 Lado fee, daily CBK
  USD/KES selling rate, KES line items, exact total, and expiry.
- `domains:purchase`: exposes `domains_purchase` and
  `domains_order_status`. It allows a quoted domain payment to be initiated
  only after exact-total customer confirmation.
- `hosting:read`: exposes `hosting_pages_list_projects` and
  `hosting_pages_list_deployments`.
- `hosting:deploy`: exposes `hosting_pages_deploy_branch`.
- `hosting:purchase`: exposes `hosting_pages_quote`,
  `hosting_pages_purchase`, and `hosting_pages_order_status` for Cloudflare
  Pages free-tier checkout. Quotes add the separate $2 Lado service fee to any
  provider charge (currently $0 for the supported free tier).

To buy a domain, issue a token with both `domains:read` and `domains:purchase`.
Add `hosting:purchase` to let an agent quote and buy a Pages free-tier project.
Each tool also checks the scope on invocation; hiding a tool in the MCP
manifest is not the only authorization check.

## Domain purchase flow

1. Optionally call `domains_search` with `organizationId` and a search word to
   check available options among `OPENSRS_SEARCH_TLDS`.
2. Call `domains_quote` with `organizationId` and the selected fully qualified
   `domainName`.
3. Show the user the current provider charge, the separate USD $2 Lado fee,
   rate/source/date, exact KES total, and quote expiry. Provider charges are
   additional to the fee.
4. Ask the user to approve that exact total.
5. Call `domains_purchase` with `organizationId`, `quoteId`,
   `confirmedAmountKes`, `userConfirmedPurchase: true`, a Kenyan
   `phoneNumber`, and the registrant contact fields.
6. Use `domains_order_status` to resolve an uncertain response. Do not retry
   payment for the same quote or create a second order if the result may be
   pending.

Quotes expire after 15 minutes. A changed provider price or unavailable
domain fails closed. Domain registration auto-renew is disabled. Payment is
verified with a Daraja STK query before Lado submits registration to OpenSRS.
`FULFILLMENT_FAILED` or `PAYMENT_REVIEW` requires operator investigation; the
API does not repeat external operations automatically.

## FX rate operations

Lado does not use a free indicative FX feed for actual checkout totals. Each
day an authorized operator reads the CBK published USD selling rate and sets
it with:

```http
POST /api/v1/admin/fx-rates/usd-kes
x-lado-admin-key: <FX_ADMIN_API_KEY>
content-type: application/json

{"rate":"130.250000"}
```

The rate is date-stamped in the `Africa/Nairobi` time zone. New quotes fail
closed until today's rate has been entered. Existing quotes retain their
original rate until expiry.

## Configure domain purchasing

Configure these API secrets before enabling purchases:

- `OPENSRS_RESELLER_USERNAME` and `OPENSRS_API_KEY`. The example endpoint is
  the OpenSRS sandbox at `https://horizon.opensrs.net:55443`. Live API requests
  require an approved reseller account and server IP allowlisting.
- `OPENSRS_SEARCH_TLDS` is a comma-separated list of TLDs enabled for the
  reseller; `domains_search` checks up to ten entries from this list.
- `MPESA_ENV=sandbox` or `production`, `MPESA_CONSUMER_KEY`,
  `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, and a reachable
  `MPESA_CALLBACK_URL`.
- A persistent random 32-byte hex `COMMERCE_ENCRYPTION_KEY` for registrant
  information and a separate random `FX_ADMIN_API_KEY`.

Production payment callbacks must use HTTPS. Configure production credentials
and account approvals outside source control. Sandbox and live provider
accounts may have different domain, shortcode, callback, and allowlist
requirements.

## Connect Cloudflare for existing hosting tools

Set `PROVIDER_ENCRYPTION_KEY` on the API to a persistent random 32-byte hex
value before connecting an account. An organization owner/admin can connect a
Cloudflare account with:

```text
PUT /api/v1/organizations/{organizationId}/providers/cloudflare
```

Send `accountId` and `apiToken` in the JSON body. Credentials are encrypted at
rest and never returned. Use a least-privilege token with the required Pages
permissions.

The hosting integration can list Pages projects/deployments, deploy a branch
to an existing project, and create a free-tier Pages project after approved
M-Pesa payment. A project uses a GitHub repository already authorized by the
organization's Cloudflare account; Lado does not authorize GitHub. An optional
custom domain must already have been registered through Lado in that
organization. Paid/usage-based hosting is not available.

## MCP client configuration

Configure an MCP-compatible client for Streamable HTTP at the endpoint above
with an HTTP bearer-token header. Exact client configuration syntax varies.
Only tools associated with granted scopes are advertised. Store the token in
the client's secret store, not source control.
