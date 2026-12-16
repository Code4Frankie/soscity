# Phase 0 security review

Note: the Builder, Tester and this review were produced in one working session by the same assistant, so this is a checklist pass, not an independent audit. Have a human reviewer read it before launch.

## Checked and passing (covered by tests unless stated)
- Production refuses to start with a missing secret or with demo mode on; messages never include secret values.
- One error shape; no stack traces or user input in error bodies; malformed JSON handled.
- Strict CORS allow-list (fails closed), security headers, no `x-powered-by`, 100 KB body limit, rate limit with standard error.
- Logs: route pattern, status and timing only; no query strings, params or bodies; personal-looking values masked.
- Audit service accepts only opaque references and counts; IP stored as a salted hash.
- Fields we never collect are rejected.
- Every route must be declared with an access level and documented in OpenAPI, or the access test fails.
- `mongoose` `sanitizeFilter` on to block operator injection.
- Production dependencies: 0 known vulnerabilities at build time.

## Open items (not blocking Phase 1)
1. Dev-tool dependencies (jest and friends) show 18 moderate advisories (minimatch). Not shipped to production; CI blocks high and above.
2. Rate limit counters are in memory (one API instance). Move to a shared store if we scale out.
3. `web/vercel.json` CSP allows `https://*.onrender.com` for `connect-src`; tighten to the exact API origin at deploy.
4. GitHub Actions are pinned to major versions; pin to commit SHAs in the final hardening phase.
5. `gitleaks-action` is free for personal accounts; an organisation account may need a licence key.
6. `trust proxy` is set to 1 hop for Render; recheck if a CDN is added.
7. No authentication yet (Phase 1). `/health` shows version and demo flag by design.

## Not run in this environment
Docker build and `docker compose up`, and a headless-browser check of the web page, were not run here. See the hand-off for the commands.
