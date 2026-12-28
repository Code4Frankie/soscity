# Phase 3 security review

Same caveat as before: Builder, Tester and reviewer are one assistant in one session. A human should read this and the admin and web code before real users arrive.

## Checked, and covered by tests
- Admin routes: admin only. Providers and customers get the same 404 as a missing route; anonymous gets 401. Malformed and unknown ids are the same 404.
- Review integrity: a full table of (state, action) pairs is tested. Moves are made in one database step conditional on the current state, so nothing can skip review (for example approving a draft) and two admins cannot clash.
- Reasons and methods come from fixed lists; unknown fields are rejected; the audit trail accepts only counts and short codes.
- The admin detail shows private phone numbers, and every view is audited. The queue and the audit viewer never show phones, names or hashed IPs (tested).
- Web: no inline script, style or event handler anywhere; no innerHTML, eval or document.write; hostile text stored in a profile is shown as plain text (tested by injecting markup directly into the database); every page has the 112 link, labelled controls and one h1; role guards redirect visitors; `next` redirects only to our own pages the role may use.
- Sessions: kept in sessionStorage (cleared with the tab); refresh is single-flight; a dead session clears storage and goes to sign-in.
- Mutation checks: opening admin routes to all users, letting approve start from draft, letting suspend repeat, writing text as HTML in the web layer, and removing the page role guard each made a test fail. The first run missed the approve-from-draft case; a state-table test now covers it.

## Open items
1. The web pages were tested in jsdom (behaviour, structure, security rules) but not in a real browser or on a real phone. Layout, colours, focus rings and touch behaviour still need a manual check on a phone and one desktop browser. Run `docker compose up` and open http://localhost:8080.
2. sessionStorage tokens can be read by any script on the page. The strict CSP and no-HTML-injection rules are the defence; if a future change adds a third-party script, revisit this.
3. The admin UI shows ids truncated; staff cannot yet search by name or phone. Add when the queue grows.
4. Admin accounts: no screen to create or remove staff; use `scripts/create-admin.js`. There is no way yet to disable an admin account other than the database.
5. Government agencies still cannot be listed (they have no login). Planned with Phase 4.
6. Verification relies on staff judgment and phone calls: there is no document upload, by design, because it would need a storage account. Revisit if volume grows.
7. Mongo repositories and the seed script remain untested against a real database here (contract test: `MONGODB_TEST_URI=mongodb://localhost:27017/soscity_test npm test`).
8. Phase 0 to 2 open items still apply.
