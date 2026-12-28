# Changelog

## v1.14.1 - Clusters for friends too (2026-12-28)
- The wording now says a cluster can also be a circle of friends and mutuals. How clusters work has not changed.
No new database changes and no new settings.

## v1.14 - Clusters and sign-up by email (2026-12-28)
Clusters
- **A cluster is a street, estate, school or workplace** of up to 100 people who look out for each other. A person can be in 3.
- People ask to join with a link that lasts 14 days. A leader approves each one, and until then they see nothing. Clusters are never listed publicly.
- One press of the red circle alerts circles and clusters together. **Every member sees where the person is until the alert ends.** The join page says so first.
- Members see only the leaders' numbers, except during an alert. Up to 3 leaders, chosen by the person who runs it.
- Alerts tell people to call 112, not to attempt a rescue and not to post about it. A new answer, "I have called 112", stops everyone calling twice.
Sign-up by email
- Customers can sign up and sign in with a code by email, so BangaSOS can open before SMS does. The page offers only the kinds of code that can really be sent.
- A number typed by someone who signed up by email is shown as "Number not checked", and we never text it.
- BangaSOS alerts go by email too, to people who signed up by email. The page says how many were texted and emailed.
Limits to know
- One alert texts at most 100 people: circles first, then leaders, then other members. At most 200 sign-in codes a day go by email.
- Someone who signs up by email and later signs in with a phone code gets a second account. Joining the two is planned with the SMS set-up.
Database: run `npm run migrate` once after deploying (adds 006).

## v1.13 - New colours and a clearer red circle (2026-12-28)
- New colours from the logo: white pages, blue for everything you can press, and red only for danger (112, BangaSOS and warnings). Green now means open or safe. Dark screens have matching colours.
- The red circle says "Kidnapped? In danger? PRESS HERE".
- Someone who presses it before signing in, or before adding anyone to a circle, is told to call 112 first.
No database changes and no new settings.

## v1.12.1 - Quieter company credit (2026-12-28)
- The footer names the Banga SOS Emergency System, with "A product of Frankiecode Solutions LTD" and the website in small, faint text under it.
No database changes and no new settings.

## v1.12 - New logo, bigger BangaSOS, kidnapped or missing (2026-12-28)
- New SOS banga logo, in `web/img/`, and the logo's blue across the top of every page.
- **BangaSOS stands out:** a button beside Call 112 on every page, a large panel on the home page, and a bigger button on its own page. Providers and admins do not see it, because circles belong to customer accounts.
- **New page, "Kidnapped or missing?":** call 112 first, what to do now, police and rescue numbers from the listings, and a missing person notice to share on WhatsApp. The notice is made on the device and never sent to SOSemergency.
- New service, "Kidnapped or missing person". The page offers a help request only once a checked provider for it has joined, and always says that a request does not reach the police.
- A verified provider who adds this service goes back to staff for review.
- New request alerts now read "new request: Towing & recovery in Ikeja, Lagos".
- An eye button on every password field shows or hides what was typed. The password is hidden again when the form is sent.
- New footer: Banga SOS Emergency System by Frankiecode Solutions LTD.
The advice on the new page is a draft. Have the police or another qualified person check it before launch.
No database changes and no new settings.

## v1.11 - Desktop layouts (2026-12-27)
- From 960 pixels wide, every page now uses the space: menu on the right, search beside results, forms in two columns, details beside actions, and staff lists that line up. Phone layouts are unchanged.
- The provider profile keeps its Save buttons in view on a desktop.
- The "Text" button in BangaSOS is hidden on computers, which usually cannot send a text. Call and WhatsApp stay.
- "This phone" now says "this device" where it also applies to computers.
No API or database changes.

## v1.10 - Phase 6: Texts, email, complaints, password reset (2026-12-27)
Texts and email are built and switched off. Add the account settings in Render to turn them on (DEPLOY.md, "Turning on texts and email").
Messages
- Texts through Africa's Talking, email through any company that offers SMTP. `npm run check-messages` sends a test and explains failures.
- Providers are alerted to new requests: up to 10 who are open or take call-outs, or everyone if nobody is. Customers are texted when a provider accepts, or accepts and then cannot come.
- **BangaSOS texts everyone in your circles**, and texts them again when you are safe. The page says how many were really texted and always offers call, text and WhatsApp.
- Providers hear when their profile is approved, sent back, suspended or reinstated. Staff can get an email about new profiles and complaints.
- Daily limits protect the SMS budget. BangaSOS is outside the shared limit.
Accounts
- People can stay signed in on their own phone, and sign out everywhere from the account page. Admins are always signed out when the tab closes.
- Providers can reset a forgotten password with a phone code.
- Fixed: a weak network or two open tabs could sign people out.
Complaints
- "Report a problem" on every provider and listing, and on a request someone accepted. Admins get a **Complaints** page.
Limits to know
- Not yet tried with real SMS or email accounts, or on a real phone.
Database: run `npm run migrate` once after deploying (adds 005).

## v1.9 - BangaSOS: the SOS button and trusted circles (2026-12-27)
- A signed-in customer can start a circle (up to 12 people, 5 circles each) and invite people with a link that lasts 48 hours.
- **The BangaSOS button:** two taps alert everyone in your circles. The alert goes first and the location follows, so a slow or refused location never holds it up. Your location updates while the page is open.
- The circle sees who needs help, a map link and a call button, and can answer "I am coming" or "I have seen this".
- After sending, the page offers a ready-written text, WhatsApp message or call to each person, because the app cannot alert a closed phone yet.
- "I am safe" ends the alert and wipes the location. Only the latest point is ever kept. Removing someone from a circle ends their access at once.
- "Tell my circles I am OK" shares the time only.
Limits to know
- People see an alert only while SOSemergency is open on their phone. No SMS or push yet.
- It needs a signed-in customer, and customer sign-in needs phone codes, so BangaSOS cannot be used in production until an SMS provider is set up. Closing the browser tab signs people out.
- Shake, fall and unlock detection from the prototype need an installed phone app. They are not included.
Database: run `npm run migrate` once after deploying (adds 004).

## v1.8 - Phases 4 and 5: Public search, government listings, help requests (2026-12-27)
New name: the app is now **SOSemergency** (was SOSCity). The folder, GitHub repo, hosting and database names stay `soscity`, so nothing already set up breaks.
Fixed
- The test library `parse5` had a high-severity warning that would have failed CI. It now uses the patched version.
- **v1.7 did not work with a real database.** The query filter protection in `server.js` also blocked our own date and status filters, so phone codes, provider approval and "show more" failed as soon as MongoDB was connected. Tests missed it because they used the in-memory store. The repository tests now run against a real MongoDB with the production setting, and CI does this on every push.
- Local run: the web pages now find the API on port 4000 by themselves.
Search and listings
- `GET /providers` and `GET /providers/:id`: public search by service, city, area, open now (Nigerian time) and 24 hours. Verified providers only; no private fields.
- Admins add, edit, hide and show government and public service listings. Numbers can be mobiles, landlines or short codes. Listings have no account and stay out of the review queue.
Help requests
- Anyone can ask for help without an account. The request goes to every verified provider who covers the service and area, or to one chosen provider first.
- Providers see the job, but the customer's name, number, landmark and map point only after accepting. Only one provider can win. They can finish the job or give it back to the others.
- The customer follows progress on a private tracking link, can cancel, and is always shown providers to call at once.
- If nobody covers the area we say so, point to 112 and store nothing. Unanswered requests close after 2 hours; every request is deleted after 30 days.
- Limits: 5 new requests a minute per address, 3 open requests per phone number.
Web: new pages for search, provider details, send a request, track a request, provider requests and listings.
Not yet: providers are not alerted by SMS or push. They only see requests while SOSCity is open (Phase 6).
Database: run `npm run migrate` once after deploying (adds 003).

## v1.7 - Phase 3: Admin verification, audit viewer, and the web screens (2026-12-17)
API
- Admins review providers: queue with status filter and paging (`GET /admin/providers`), a detail view that shows the private login phone so staff can call to verify (every view is audited), and approve, reject (send back), suspend and reinstate. Each move is checked in the database against the profile's current state, so two admins cannot clash; a move that does not fit returns a plain 409.
- Approving records who verified and how (CAC checked, phone call, site visit, referral, other). Reject and suspend take a reason code from a fixed list; the provider sees it in plain words on their profile page. No free text anywhere in the audit trail.
- Audit-log viewer (`GET /admin/audit`): newest first, filter by action, who and dates, cursor paging. Hashed IPs are not shown.
- Audit entries may now carry short lower-case codes (reason, method, from, to) as well as counts.
- In-memory ids now increase over time like MongoDB ObjectIds, so "newest first" is stable in tests and local development.
Web (new, plain HTML/CSS/JavaScript, no build step)
- Seven pages: home, sign in (customer code or provider/admin password), register (providers), account (password change, sign out), provider profile form, admin review queue, audit log.
- Built for phones first: large tap targets, keyboard and screen-reader friendly, light and dark colours, a hazard-striped "In danger now? Call 112" bar on every page.
- Strict content-security policy ready: no inline scripts, styles or handlers; all provider text is written as plain text, never HTML.
- Session lives in sessionStorage; expired access tokens are renewed quietly; wrong-role visitors are redirected; the "next" link can only lead to our own pages.
Tests
- 220 tests, including pages driven in jsdom against the real API, a script-injection test, link and boot checks, and a full state table for admin actions.
- Correction: v1.6 said 36 selectable categories. The real number is 32 (39 entries including the 7 groups).
Housekeeping: removed `web/app.js` (replaced by `web/js/`); `web/package.json` marks the folder as ES modules; CI now syntax-checks every web script.

Next: Phase 4 - public search (verified providers only) with web screens, and admin-created listings for government agencies.

## v1.6 - Phase 2: Provider profiles (2026-12-16)
- Providers manage their own profile: `GET/PUT /providers/me/profile`, `POST /providers/me/profile/submit`. The owner always comes from the sign-in token, never from the request, so one provider can never reach another's profile. Customers and admins get the same 404 as a missing route.
- Profile holds display name, plain-text description, up to 5 categories, coverage (Lagos and/or Abuja, citywide or chosen areas), up to 3 public contact numbers, optional email and address, CAC number, and availability (24 hours, after-hours call-outs, weekly opening hours with no overlaps).
- Review flow: draft -> pending_review (provider submits) -> verified / suspended (admin, Phase 3). Submit names what is missing; companies must give a CAC number. A verified profile goes back to review if the business name or CAC number changes. Status, owner and account type cannot be set from a request.
- Public reference lists: `GET /categories` (7 groups and 32 selectable categories, including government services) and `GET /areas` (Lagos 20 areas, Abuja 18). They live in code (`src/config/taxonomy.js`), not the database, so they cannot be lost or seeded wrongly in production.
- Demo seed now creates four demo providers (verified, marked as test data, no password). Removed the old Category model; migration 001 trimmed and 002 adds indexes for the auth and profile collections.
- CORS now allows PUT. OpenAPI updated. Repository contract test extended to profiles. Audit entries hold counts only (never names, phones or text).

Next: Phase 3 - admin verification, suspension and the audit-log viewer.

## v1.5 - Phase 1: Accounts and roles (2026-12-16)
- Roles: customer, provider, admin. Every non-public route is authenticated and role-checked in one place; a caller outside a route's roles gets the same 404 as a missing route.
- Customers sign in with a phone code (no password). Providers register with a phone code and a password, and sign in with phone or email + password. Admins are created by script only (`npm run create-admin`), with a one-time temporary password that must be changed first.
- One-time codes: 6 digits, 5 minutes, 5 tries, 60 s resend cooldown, 5 per hour. Phone number and code are stored only as keyed hashes. Requests look identical whether or not the number has an account.
- Sign-in: bcrypt passwords (10 to 72 characters, small denylist), 15-minute access tokens (JWT, HS256 only), 30-day rotating refresh tokens stored as hashes with replay detection, lockout after 5 wrong passwords for 15 minutes, identical errors for every sign-in failure, password change that ends all other sessions.
- Audit entries for every sign-in event and account change (opaque ids, counts only, hashed IP). Security alert log lines for account locks and OTP hourly caps.
- Phone codes can be switched off (`SMS_PROVIDER=none`, answers 503) or run in demo mode (codes shown on screen, records marked as test data, refused in production without an allow flag).
- Repository layer with in-memory and MongoDB implementations and one shared contract test.
- Fix: request ids with long digit runs were being masked in logs.
- OpenAPI updated for all new routes. Access-control test now tries every route as anonymous, customer, provider and admin.

Next: Phase 2 - provider profiles, categories, coverage areas, hours. Also needed early: a real SMS provider adapter (see decisions.md).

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
