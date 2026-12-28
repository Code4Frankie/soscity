# Phase 2 security review

Note: same caveat as before. Builder, Tester and this review are one assistant in one session. A human should read it.

## Checked, and covered by tests
- Scope: provider profile routes are provider-only; the profile is found by the id in the sign-in token, so there is no profile id in any URL to tamper with. Other roles get the same 404 as a missing route. Anonymous gets 401.
- Mass assignment: status, owner, role and account type are rejected as unknown fields. Data we never collect (NIN, BVN etc.) is refused before validation.
- Input: plain text only (no < or >) in descriptions, names and addresses; categories and areas are checked against fixed lists; phones are normalised and limited; hours must be sensible and non-overlapping.
- Review integrity: a verified profile returns to review if the business name or CAC number changes; suspended profiles cannot be edited or submitted.
- Privacy: audit entries and logs hold counts only (no names, phones, emails, descriptions, addresses or CAC numbers), tested.
- Mutation check: opening the routes to customers, removing the re-review rule, and letting providers set their own status each made a test fail.

## Open items
1. Plain-text storage is safe in JSON, but the web page must still insert profile text as text (never as HTML) when it is displayed in Phase 4. This needs a test in the web phase.
2. Public contact numbers will be visible to anyone once verified: provider consent wording is needed in the form and in the privacy brief (draft updated).
3. Provider profiles hold no verification documents yet. Document upload needs a storage account and a virus scan (Phase 3 decision, see decisions.md).
4. Free-text fields can still contain scam content (for example a phone number inside a description). Moderation and a report button come with the complaints work.
5. Category and area lists are a starter set. The owner should review them with real local knowledge before launch.
6. Mongo profile repository and the seed script were not run against a real database here. Contract test: `MONGODB_TEST_URI=mongodb://localhost:27017/soscity_test npm test`.
