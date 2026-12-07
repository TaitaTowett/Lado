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
- API request bodies are validated and unknown properties are rejected.
- Set a unique `AUTH_JWT_SECRET` of at least 32 characters in each environment.
- Do not use the development database password or `COOKIE_SAME_SITE=lax` in
  production when the frontend and API are on different sites. Use HTTPS,
  `COOKIE_SAME_SITE=none`, and a trusted `WEB_ORIGIN`.

Phase 1 does not implement rate limiting, email delivery, MFA, or account
recovery. Protect the API with provider-level rate limits until those controls
are added.
