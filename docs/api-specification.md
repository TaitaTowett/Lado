# API specification

The REST API is versioned under `/api/v1`; interactive OpenAPI documentation
is served at `/docs`.

Authentication is handled with the HTTP-only `lado_access` cookie. The web
client sends credentials with each API request. `WEB_ORIGIN` is the only
permitted browser origin.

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
| GET | `/health` | Public | API health check |

Invitation creation returns a one-time token; share it with the invited user
using the web app’s invitation link. Email delivery is not part of Phase 1.
All request bodies are validated, unknown fields are rejected, and resource
IDs are UUID-validated.
