# SOSemergency - Phase Plan v1.14.1

Launch: Lagos and Abuja | Go-live: 28 Jan 2027
SOSemergency is a directory and request channel. It does not replace 112.

## Status on 28 Dec 2026
| Phase | State |
|---|---|
| 0 Foundation | Done, pushed, CI green |
| 1 Accounts and roles | Done (v1.5) |
| 2 Provider profiles | Done (v1.6) |
| 3 Admin verification, audit viewer, web screens | Done (v1.7) |
| 4 Public search with web screens, government listings | Done (v1.8) |
| 5 Emergency requests, tracking, provider inbox | Done (v1.8) |
| BangaSOS button and trusted circles | Done (v1.9) |
| 6 Texts, email, alerts, complaints, password reset | Done (v1.10), waiting for account keys |
| Desktop layouts for every page | Done (v1.11) |
| New logo, bigger BangaSOS, "Kidnapped or missing?" page | Done (v1.12.1) |
| New colours and a clearer red circle | Done (v1.13) |
| Clusters, sign-up and alerts by email | Done (v1.14) - owner to apply, push, run the migration and confirm green |

The API is about three weeks ahead of the first plan, and the web screens for everything built so far now exist.

## Remaining work (proposed)
| Window | Work |
|---|---|
| 3-9 Jan | Owner: Africa's Talking account, sender name and email account. Then connect the keys and test with real phones |
| 10-16 Jan | Real-browser and phone testing, accessibility pass, polish, Pidgin wording review, content review of categories and areas |
| 17-25 Jan | Hardening: performance numbers, backup and restore drill, launch checklist, legal review applied |
| 26-28 Jan | Buffer, soft launch with seeded providers, go live 28 Jan |

## Risks to the date
1. **SMS sender name approval can take up to 4 weeks**, which is all the time left. Until then customers can sign up by email, once an email account is connected. Providers still need texts. Apply now.
2. **Provider seeding.** A real list of providers in both cities, with CAC numbers or contacts for a verification call, is needed by about 10 Jan or the directory is empty at launch.
3. **Admin capacity.** The owner and one staff member verify providers in two cities by phone.
4. **Pages not yet tried on a real phone.** The main journey was run in desktop Chrome at phone size. Owner to try each release on a phone.
5. **Providers are alerted only once texts or email are switched on.** Until then they see a request only while SOSemergency is open, and the pages tell customers to call.
6. **Legal review.** Privacy brief and terms need a qualified person before launch.
7. **Kidnapped or missing.** Real police numbers must be added as listings, responders vetted with great care, and the advice checked by the police or another qualified person before launch.
8. **Clusters.** Every member sees a live location, so a dishonest member could warn kidnappers. Leaders must confirm people before approving them.
9. **Accounts made by email** need a way to add a checked phone number when SMS is connected.
10. **Budget.** One cluster alert can send up to 100 texts. Free tiers cover most hosting; an always-on API plan and SMS credits are the real costs.

## Approval gates (unchanged)
Any paid service or account, anything touching production data, legal or medical wording (draft only).
