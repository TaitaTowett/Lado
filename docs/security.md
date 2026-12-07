# Security baseline

- Passwords are hashed with bcrypt; plaintext passwords are never persisted.
- Authentication uses a signed, HTTP-only, same-site cookie.
- Sessions expire after one hour; refresh tokens and account recovery are not
  included in Phase 1, so users must sign in again after expiry.
- Mutating requests with an `Origin` header are checked against the configured
  web origin, and CORS is restricted to that origin.
- Organization membership is checked on every tenant-scoped API request.
- Invitation tokens are random, stored only as SHA-256 hashes, expire after
  seven days, and can only be accepted by a user with the invited email.
- Agent bearer tokens are shown only at creation, stored as SHA-256 hashes,
  scope-limited, and individually revocable. Manage them only with a browser
  session; send them to the MCP endpoint using the `Authorization` header.
- Cloudflare API tokens are encrypted at rest with AES-256-GCM and a
  deployment-specific `PROVIDER_ENCRYPTION_KEY`. The key must be backed up
  securely and kept stable; changing it requires reconnecting provider
  credentials.
- Domain purchase tools require an exact live price match and explicit user
  approval. Registration is non-refundable and auto-renew is explicitly
  disabled.
- API request bodies are validated and unknown properties are rejected.
- Set a unique `AUTH_JWT_SECRET` of at least 32 characters in each environment.
- Do not use the development database password or `COOKIE_SAME_SITE=lax` in
  production when the frontend and API are on different sites. Use HTTPS,
  `COOKIE_SAME_SITE=none`, and a trusted `WEB_ORIGIN`.

Rate limiting, email delivery, MFA, and account recovery are not implemented.
Protect the API with provider-level rate limits and do not expose credentials
or agent tokens in logs, source control, or MCP configuration files committed
to a repository.
