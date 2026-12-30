# Lado

Lado is infrastructure for people building with AI coding agents. Its goal is
to let a user ask an agent to find and buy a domain, pay through M-Pesa, and
connect the project to hosting without leaving the coding environment.

## What works today

- Users can create scoped agent tokens and call Lado's stateless
  Streamable-HTTP MCP endpoint.
- `domains_quote` checks availability and the live one-year OpenSRS reseller
  price. Quotes itemize the provider charge separately from Lado's **USD $2
  service fee**, convert using the operator-entered daily CBK USD/KES selling
  rate, round the final amount up to a whole KES, and expire after 15 minutes.
- `domains_purchase` requires explicit approval of the quote's exact KES total,
  requests M-Pesa STK Push, verifies payment with Daraja before registering
  through the Lado OpenSRS reseller account, and disables auto-renewal.
- Domain contact details are encrypted at rest and removed from the order
  after successful registration.
- Hosting checkout creates Cloudflare Pages free-tier projects from GitHub
  repositories already authorized in the organization's Cloudflare account.
  The organization pays Lado's separate USD $2 service fee; paid or
  usage-based hosting is not supported.
- Existing Cloudflare Pages tools can list projects/deployments and deploy a
  branch to an already-connected Pages project.

Real transactions are disabled until Lado has its own authorized OpenSRS
reseller account, Daraja credentials, a public HTTPS callback URL, and daily FX
rate operations configured. Sandbox use is for integration testing only. An
operator must investigate payment-review and fulfillment-failure orders; the
system deliberately does not retry an uncertain payment or registrar request.

## Software requirements specification

### Product purpose

Lado is a user-authorized infrastructure service callable from compatible AI
coding agents. It presents provider availability and charges transparently,
collects the user's approval and payment, then performs the requested provider
operation using Lado's reseller account. The provider's charge is never
described as included in Lado's service fee.

### Actors

- **Customer:** owns an organization, selects a domain, reviews its itemized
  quote, supplies M-Pesa and registrant details, and authorizes purchase.
- **AI coding agent:** calls only the MCP tools allowed by its scoped token;
  it must show the exact quote and obtain customer approval before purchase.
- **Lado operator:** configures reseller/payment credentials, enters the
  current CBK USD selling rate, and investigates review/failure orders.
- **External providers:** OpenSRS is the domain registrar/reseller API;
  Safaricom Daraja is the M-Pesa payment API; Cloudflare Pages provides
  free-tier hosting and deployment.

### Functional requirements

1. **Identity and authorization**
   - Organization membership is required to request a quote or place an order.
   - Agent tokens are revocable and scope-limited. Domain purchase requires
     `domains:read` for quoting and `domains:purchase` for payment/status.
   - Secrets are returned only at creation and must not be committed.
2. **Domain availability and quote**
   - Query OpenSRS immediately for availability and one-year provider price.
     OpenSRS response code `211` means taken even when the lookup itself
     succeeded.
   - The quote records provider cost, the separate USD $2 Lado fee, FX rate,
     FX date/source, KES total, creation time, and 15-minute expiry.
   - Formula: `ceil((provider_cost_USD + 2.00) * CBK_USD_KES_rate)`.
     Provider charges (including registrar/registry/ICANN charges returned by
     OpenSRS) are additional to the Lado fee. Each displayed KES line item
     sums exactly to the payable total; the total is rounded up once.
   - The daily rate is the Central Bank of Kenya's published USD selling rate
     and is entered by an authorized operator. It is not fetched from an
     unlicensed free FX API.
3. **Payment and fulfillment**
   - The customer must approve the exact quoted KES total. The server rejects
     stale quotes, modified amounts, repeated quote orders, or missing
     confirmation.
   - Daraja STK Push is requested for that exact amount and Kenyan phone
     number. Callback data alone is not trusted: the API queries Daraja for the
     matching checkout request before marking an order paid.
   - Only verified payment triggers OpenSRS registration. Registration
     rechecks availability and provider price; a changed price fails closed.
     Auto-renew is disabled.
   - Order states are `PAYMENT_PENDING`, `PAYMENT_REVIEW`, `PAID`,
     `FULFILLING`, `COMPLETED`, `PAYMENT_FAILED`, and `FULFILLMENT_FAILED`.
     Uncertain external outcomes require operator review; they are not retried
     automatically.
4. **Hosting checkout**
   - Hosting quotes are limited to Cloudflare Pages free tier and include a
     separate $2 Lado service fee plus any disclosed provider price.
   - Project creation uses the organization's connected Cloudflare account
     and a GitHub repository already authorized in Cloudflare. Lado does not
     perform GitHub authorization or support paid/usage-based plans.
   - A custom domain can be attached when it has already been registered
     through Lado in the same organization.
5. **Agent integration**
   - The MCP server advertises tools according to token scopes and can be
     called by MCP-compatible coding agents over Streamable HTTP.
   - Agent tool calls must not silently purchase. The customer must see and
     explicitly approve the exact quote first.

### Non-functional requirements

- Never store payment-card data; M-Pesa is an external payment flow.
- Encrypt domain registrant information using AES-256-GCM.
- Keep provider credentials in deployment secrets; do not log them or commit
  them.
- Persist quote/FX snapshots and order transitions for auditability.
- Scope orders and quotes by authenticated user and organization.
- Use HTTPS for production API and payment callbacks.
- Prefer explicit review states over retrying an external operation whose
  result is uncertain.

## API documentation

The REST API prefix is `/api/v1`; interactive OpenAPI is available at
`/docs`. Browser endpoints use the HTTP-only `lado_access` cookie. Agent API
calls use `Authorization: Bearer <agent-token>`.

| Method | Path | Authorization | Purpose |
| --- | --- | --- | --- |
| POST | `/commerce/domain-quotes` | User or `domains:read` | Check availability and create a 15-minute itemized quote |
| POST | `/commerce/domain-orders` | User or `domains:purchase` | Require exact-total confirmation and request M-Pesa STK Push |
| GET | `/commerce/domain-orders/{orderId}` | Order owner or `domains:purchase` | Read status; reconcile against Daraja where possible |
| POST | `/mpesa/callback` | Public provider callback | Query Daraja and fulfill only a verified payment |
| POST | `/admin/fx-rates/usd-kes` | `x-lado-admin-key` | Set today's CBK USD/KES selling rate |

Quote request:

```json
{
  "organizationId": "00000000-0000-4000-8000-000000000001",
  "domainName": "example.com"
}
```

The response contains the quote ID, provider USD charge, `$2.0000` Lado fee,
FX rate/date/source, provider and Lado KES line items, exact `totalKes`, and
`expiresAt`. If OpenSRS reports that the domain is unavailable, the response
contains `available: false` and no purchase quote.

Order request (registrant contact fields are required by the registrar):

```json
{
  "organizationId": "00000000-0000-4000-8000-000000000001",
  "quoteId": "00000000-0000-4000-8000-000000000002",
  "confirmedAmountKes": 2860,
  "userConfirmedPurchase": true,
  "phoneNumber": "0712345678",
  "contact": {
    "firstName": "Jane",
    "lastName": "Doe",
    "email": "jane@example.com",
    "phone": "+254712345678",
    "address1": "1 Example Road",
    "city": "Nairobi",
    "postalCode": "00100",
    "country": "KE"
  }
}
```

The sample amount is illustrative; always use the current quote response.
Status responses include the order ID, domain, exact KES amount, payment and
fulfillment state, and any actionable failure reason.

For all identity, organization, project, provider, and MCP routes, see
[docs/api-specification.md](docs/api-specification.md).

## MCP tools

Connect an MCP-compatible coding agent to:

```text
https://<api-host>/api/v1/mcp
```

Send `Authorization: Bearer <agent-token>`. Domain purchase flow:

1. Optionally call `domains_search` for available options from the configured
   TLD list, then call `domains_quote` with organization ID and the selected
   exact domain.
2. Show the provider cost, separate `$2` Lado fee, exchange-rate date, and
   exact KES total to the customer.
3. Obtain explicit customer approval for that total.
4. Call `domains_purchase` with the quote ID, exact KES amount, approval,
   Kenyan M-Pesa number, and registrant contact.
5. If the result is uncertain, call `domains_order_status`; do not start a
   second payment. The tools `hosting_pages_list_projects`,
   `hosting_pages_list_deployments`, and `hosting_pages_deploy_branch` still
   require an existing authorized Cloudflare Pages project.

Create a token with both `domains:read` and `domains:purchase` to complete a
domain purchase. Add `hosting:purchase` for Cloudflare Pages checkout. Keep
the token in the coding agent's secret manager.

## Configuration and local development

Requirements: Node.js 20.11+, pnpm 10, and Docker Desktop with Compose.

```powershell
Copy-Item .env.example .env
# Set AUTH_JWT_SECRET to a random secret of at least 32 characters.
docker compose up -d
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm dev
```

Open `http://localhost:3000`; API health and Swagger are at
`http://localhost:4000/api/v1/health` and `http://localhost:4000/docs`.

To configure domain purchases:

1. Generate independent 32-byte keys for `COMMERCE_ENCRYPTION_KEY` and
   `FX_ADMIN_API_KEY`. Keep them in deployment secrets; the encryption key
   must remain stable because it protects pending registrant data.
2. Configure `OPENSRS_RESELLER_USERNAME` and `OPENSRS_API_KEY`. The example
   endpoint is OpenSRS sandbox (`https://horizon.opensrs.net:55443`). Live
   OpenSRS access requires an authorized reseller account and server IP
   allowlisting; set `OPENSRS_API_URL` to the live endpoint only when approved.
3. Configure Daraja sandbox credentials in `MPESA_CONSUMER_KEY`,
   `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, and a reachable
   `MPESA_CALLBACK_URL`. Set `MPESA_ENV=production` only after Safaricom
   production approval and callback validation.
   `OPENSRS_SEARCH_TLDS` controls the comma-separated TLDs checked by
   `domains_search`; use only TLDs enabled for Lado's reseller account.
4. Enter today's CBK-published USD/KES selling rate using the protected
   endpoint:

   ```http
   POST /api/v1/admin/fx-rates/usd-kes
   x-lado-admin-key: <FX_ADMIN_API_KEY>
   content-type: application/json

   {"rate":"130.250000"}
   ```

`PROVIDER_ENCRYPTION_KEY` is separately required to connect existing
organization-owned Cloudflare credentials. Keep it private and persistent.

## Validation

```powershell
pnpm --filter @lado/api test
pnpm --filter @lado/api lint
pnpm --filter @lado/api build
pnpm --filter @lado/web build
```

## Documentation

- [API specification](docs/api-specification.md)
- [Agent integration setup](docs/agent-integrations.md)
- [Architecture](docs/architecture.md)
- [Deployment](docs/deployment.md)
- [Security](docs/security.md)

Provider references: [OpenSRS API documentation](https://domains.opensrs.guide/)
and [Safaricom Daraja developer portal](https://developer.safaricom.co.ke/).
