# Phase 1 security review

Note: Builder, Tester and this review were done in one session by the same assistant. It is a checklist pass, not an independent audit. A human reviewer should read it, and the auth code, before real users sign up.

## Checked, and covered by tests
- Access: every route is declared with an access level; non-public routes are authenticated and role-checked in one place; wrong role = same 404 as a missing route; matrix test tries every route as anonymous, customer, provider, admin.
- No existence leaks: OTP request, OTP verify, registration and password sign-in each give one answer for every failure (unknown, wrong, locked, suspended, wrong role). Password check runs against a dummy hash for unknown accounts.
- Brute force: 5 wrong passwords lock 15 minutes (also counted on password change); OTP 5 tries, 60 s cooldown, 5/hour; stricter rate limit on /auth routes.
- Tokens: HS256 only (alg=none, wrong secret, tampered and expired tokens refused); access tokens die on password change (token version); refresh tokens rotate, are stored hashed, and replay revokes the family.
- Data: OTP phone and code stored only as keyed hashes; no password hash in any response; audit and logs hold no phones, emails, codes, passwords or tokens (tested).
- Admin: no public path to admin; created by script with a one-time temporary password that blocks everything but password change.
- Mutation check: breaking the role check, the locked-account answer, and OTP phone storage each made a test fail.

## Open items
1. MongoDB repositories were not run against a real database here. Run the contract test yourself: `MONGODB_TEST_URI=mongodb://localhost:27017/soscity_test npm test` (needs a throwaway MongoDB).
2. `scripts/create-admin.js` was linted but not run against a database.
3. No real SMS provider yet. SMS delivery, sender ID registration and DND routing are untested until Phase 6 or earlier.
4. Lockout and OTP counters use database reads then writes; very high concurrency could let a few extra guesses through. Acceptable at launch scale; revisit.
5. Rate limits are per server instance and in memory.
6. Login timing: unknown-account and wrong-password paths are close but not identical (extra database writes on a real failure).
7. No account recovery for providers who lose both password and phone. Needs an admin-assisted process (later phase).
8. JWT secret rotation invalidates all sessions; a rotation procedure is not yet written.
9. Phase 0 open items still apply (SHA-pinning Actions, CSP origin, etc.).
