# Changelog

## v1.4 - Phase 0: Foundation (2026-12-16)
- Repo layout: `api/`, `web/`, `docs/`.
- API: Express 5 app factory, helmet, strict CORS allow-list, rate limit, request ids, structured logs that never hold personal data, one error shape.
- Env validation that refuses to start in production without secrets or with demo mode on; `.env.example`.
- `GET /health` (liveness, shows demo flag) and `GET /ready` (database).
- Audit service (opaque references, counts only, hashed IP) and models: AuditLog, Category, Migration.
- Idempotent migration runner; seed script (non-production only, marks records as test data).
- Refuses fields we never collect (NIN, BVN, card numbers, medical records, location history).
- Access-control test that fails if a route exists without a declared access level or OpenAPI entry.
- Web shell with the 112 notice, CSP headers via `web/vercel.json`.
- CI (lint, test, npm audit, gitleaks), CodeQL, Dependabot (14-day cooldown), `docker-compose.yml`, `render.yaml`, DEPLOY.md.

Next: Phase 1 - accounts and roles (customer, provider, admin), phone OTP, password sign-in, lockout.
