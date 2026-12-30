# API specification

The REST API is versioned under `/api/v1`; interactive OpenAPI documentation
is served at `/docs`.

Authentication is handled with the HTTP-only `lado_access` cookie. The web
client sends credentials with each API request. `WEB_ORIGIN` is the only
permitted browser origin.

Agent requests use `Authorization: Bearer <agent-token>`. Agent tokens are
created, listed, and revoked through `/auth/agent-tokens`; available scopes are
`domains:read`, `domains:purchase`, `hosting:read`, `hosting:deploy`, and
`hosting:purchase`.

| Method | Path | Authorization | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/register` | Public | Create an account and start a session |
| POST | `/auth/login` | Public | Sign in |
| GET | `/auth/me` | User | Return the current profile |
| POST | `/auth/logout` | User | End the current session |
| GET | `/organizations` | User | List organizations and membership roles |
| POST | `/organizations` | User | Create an organization; caller becomes owner |
| POST | `/organizations/:id/invitations` | Owner/admin | Create a seven-day invitation |
| POST | `/organizations/invitations/accept` | User | Accept an invitation for the account email |
| GET | `/organizations/:id/projects` | Member | List tenant-scoped projects |
| POST | `/organizations/:id/projects` | Owner/admin | Create a project |
| PATCH | `/organizations/:id/projects/:projectId` | Owner/admin | Update a project |
| DELETE | `/organizations/:id/projects/:projectId` | Owner/admin | Delete a project |
| GET | `/organizations/:id/providers/cloudflare` | Member | Read Cloudflare connection status |
| PUT | `/organizations/:id/providers/cloudflare` | Owner/admin session | Connect or replace Cloudflare credentials |
| DELETE | `/organizations/:id/providers/cloudflare` | Owner/admin session | Disconnect Cloudflare credentials |
| GET | `/organizations/:id/domains` | Member or `domains:read` | List successfully registered domains in the organization |
| POST | `/commerce/domain-search` | User or `domains:read` | Search available names on configured OpenSRS TLDs |
| POST | `/commerce/domain-quotes` | User or `domains:read` | Create an itemized 15-minute OpenSRS quote |
| POST | `/commerce/domain-orders` | User or `domains:purchase` | Start an M-Pesa payment for a confirmed quote |
| GET | `/commerce/domain-orders/:orderId` | Order owner or `domains:purchase` | Get order/payment/registration status |
| POST | `/commerce/hosting-quotes` | User or `hosting:purchase` | Quote a Cloudflare Pages free-tier project and separate $2 Lado fee |
| POST | `/commerce/hosting-orders` | User or `hosting:purchase` | Start M-Pesa payment for a confirmed Pages quote |
| GET | `/commerce/hosting-orders/:orderId` | Order owner or `hosting:purchase` | Get payment/project creation status |
| POST | `/mpesa/callback` | Public Daraja callback | Query Daraja and fulfill a verified payment |
| POST | `/admin/fx-rates/usd-kes` | `x-lado-admin-key` | Set today's CBK USD/KES selling rate |
| GET | `/health` | Public | API health check |

Invitation creation returns a one-time token; share it with the invited user
using the web app’s invitation link. Email delivery is not part of Phase 1.
Commerce quote body:

```json
{
  "organizationId": "00000000-0000-4000-8000-000000000001",
  "domainName": "example.com"
}
```

The quote response snapshots the OpenSRS one-year price, the separately
itemized USD $2 Lado fee, CBK daily USD/KES selling rate and date, and whole-KES
total. Quotes expire after 15 minutes. Unavailable domains do not create a
quote.

The browser Domains workspace uses these endpoints for search, exact quotes,
M-Pesa checkout, payment status, and completed-domain listing. Domain record
and nameserver management and alternate registrars (including Namecheap and
HostAfrica) are not connected yet; they need provider APIs and credentials
before Lado can safely modify those settings.

Commerce order body includes `organizationId`, `quoteId`,
`confirmedAmountKes`, `userConfirmedPurchase: true`, `phoneNumber`, and a
registrant `contact` object (`firstName`, `lastName`, `email`, `phone`,
`address1`, `city`, `postalCode`, and two-letter `country`; `address2`, `state`,
and `organization` are optional). The amount must match the unexpired quote.
Payment callbacks are reconciled by querying Daraja for the checkout request;
callback JSON alone never marks an order paid.

Hosting quote bodies include `organizationId`, `projectName`,
`repositoryOwner`, `repositoryName`, and `productionBranch`; optional fields
are `buildCommand`, `buildDirectory`, and `customDomain`. The repository must
already be authorized through the organization's connected Cloudflare account.
If provided, the custom domain must have been purchased through Lado in that
organization. Hosting is limited to Cloudflare Pages free tier; its provider
price is shown separately from the $2 Lado fee. The hosting order body contains
the quote ID, exact confirmed KES amount, explicit approval, and M-Pesa phone.
After verified payment the API creates the Pages project.

The FX endpoint accepts `{"rate":"130.250000"}` and requires the secret
`FX_ADMIN_API_KEY` in the `x-lado-admin-key` header. The API records the rate as
the current date in the `Africa/Nairobi` time zone. Set the value to the CBK
published USD selling rate for that date.

All request bodies are validated, unknown fields are rejected, and resource
IDs are UUID-validated. The MCP endpoint is `/mcp`; see
[agent-integrations.md](agent-integrations.md) for tool schemas and purchase
safeguards.
