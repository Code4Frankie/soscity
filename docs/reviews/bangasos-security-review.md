# BangaSOS security review

Builder, tester and reviewer are one assistant. A human should read this and the circle code before real users arrive.

## Checked, and covered by tests
- Outsiders get empty lists, or the same 404 as an unknown id, for every circle and alert action.
- An alert is visible only to people who share a circle it was sent to and are still in it. Being removed ends access at once.
- Two circles do not leak into each other: names and answers show only to people who share a circle.
- Joining is one database step that checks the invite, its expiry, the 12-person limit and doubles (tested with four people racing on real MongoDB).
- One live alert per person, enforced by a unique index.
- Only the latest point is kept, and ending an alert clears it. Logs and audit hold no names, notes, numbers or places.
- Only a well-formed invite code is carried through sign-in.

## Open items
1. Closed in v1.10 once texts are switched on: the circle is texted. Until then the page says so and offers text, WhatsApp and calls.
2. Closed in v1.10: people can stay signed in on their own phone.
3. Anyone holding an invite link can join until it expires or is replaced. The owner sees new members and can remove them.
4. A controlling person could pressure someone to stay in a circle. Leaving is always possible, and no location is shared outside an alert.
5. Not tried on a real phone.
