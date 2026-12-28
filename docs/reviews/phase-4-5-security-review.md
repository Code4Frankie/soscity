# Phases 4 and 5 security review

Builder, tester and reviewer are one assistant. A human should read this and the request code before real users arrive.

## Checked, and covered by tests
- Search returns verified entries only, built from a fixed list of public fields. CAC numbers, sign-in phones and review notes never appear.
- Providers see no customer name, number, landmark or map point before accepting, and lose them when the request closes or the provider is suspended.
- Accepting is one database step: three providers accepting at once gives one winner (tested on real MongoDB).
- A provider can only act on requests they hold. Others get the same 404 as an unknown id.
- Tracking codes are 256-bit, stored only as a hash, sent in the request body and kept after the # in the link, so they do not reach server logs.
- Database filters work with the production injection protection on (this was broken in v1.7).
- The full journey was run in Chrome with the real server and MongoDB: register, approve, list, search, request, accept, finish.

## Open items
1. Guests can send false requests. Limits are 5 a minute per address and 3 open per number, and the number is not proved to be theirs. Phone codes or a call-back would close this once an SMS provider is chosen.
2. Someone could fill another person's 3 open slots for up to 2 hours. The message then tells them to call a provider or 112.
3. People on the same mobile network may share one address and so share the per-minute limit. Watch for 429 answers after launch and raise `HELP_REQUEST_LIMIT_PER_MIN` if needed.
4. Anyone with a tracking link can see the status and cancel. It never shows the customer's number.
5. No alerts to providers yet (Phase 6).
6. Not tried on a real phone.
