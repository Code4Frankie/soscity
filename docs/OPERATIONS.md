# Operations runbook (plain language)

## Is the service up?
Open `<API address>/health`. You should see `"status":"ok"`. `/ready` tells you the database is connected.
If `/ready` says "starting up" for more than a few minutes, check the Render service logs and the Atlas cluster status.

## Demo mode
`demoMode` in `/health` must be `false` for real users. If it is `true`, stop and ask the developer.

## Logs
Logs are structured and contain request ids, routes and status codes only. They hold no names, phones or message text.
If someone reports a problem, ask for the time and what they did; the developer finds it with the request id (header `X-Request-Id`).

## Backups (Atlas)
Check that backups are enabled for the cluster. A restore drill is scheduled in the final phase before launch.

## Who to contact
[Owner to fill in: on-call person and phone, kept outside this public repo.]

## Creating the first admin (owner only)
From the `api/` folder, with `MONGODB_URI` set in your terminal only:
`node scripts/create-admin.js --phone 08012345678`
It prints a one-time temporary password. Sign in with it, then change it straight away. Clear your terminal afterwards.
Never create admins any other way, and never share an admin login.

## Locked accounts
After 5 wrong passwords an account locks for 15 minutes by itself. Nothing to do. Many locks in a short time means someone is guessing passwords: tell the developer.

## Phone codes
`/health` shows `"phoneCodes": true` when customers can sign in. If it is `false` in production, texts are not set up yet and customer sign-in will say "not available yet". See "Turning on texts and email" in DEPLOY.md.

## Texts and email
Search the Render logs for these. They never hold numbers or message text.
- `sms_daily_limit_reached`: the daily limit was hit. If the use looks real, raise `SMS_DAILY_LIMIT`. If not, tell the developer.
- `sms_refused` with a `statusCode`: one text was refused. 405 means no credit left: top up. 406 means that person has blocked such texts.
- `sending_failed` with a `code`: `http_401` is a wrong key, `nobody_accepted` is usually a sender name that is not approved.
"Accepted" means the provider took the message. It does not prove the phone received it, so also check their delivery reports.

## Clusters
Staff cannot see clusters or alerts. If someone reports a member they do not trust, tell them to ask a leader to remove that person, which ends their access at once. In danger, 112 first.
- `email_code_limit_reached` in the logs: 200 sign-in codes went by email today. If the use looks real, tell the developer.

## Complaints (admins)
Open **Complaints** every day. Handle **Unsafe or threatening** first. **Open provider** takes you to the profile, where you can suspend it. Then choose what you did and **Close complaint**. Closing a complaint does not suspend anyone by itself. Reports are deleted after 180 days.

## A provider forgot their password
They use **Forgot your password?** on the sign-in page. A code goes to their sign-in number. It needs texts to be on.

## Verifying providers (admins)
1. Open **Review queue** and choose **Review** on a profile that is waiting.
2. Check the CAC number for companies, and phone the provider on the private sign-in number shown on that page.
3. Choose how you verified them, then **Approve provider**. If something is wrong, choose a reason and **Send back to provider**: they see a plain-language message and can fix it and send it again.
4. Use **Suspend profile** (it asks you to confirm) for complaints or suspected fraud. **Reinstate for review** puts it back in the queue.
Every action and every view of a profile is recorded in the **Audit log**.

## Kidnapped or missing (admins)
- Approve "Kidnapped or missing person" only for a body you have confirmed by calling a number you found yourself, not the one on the profile. A false responder here could cost a life. If in doubt, send it back.
- Until one is approved, the page tells people to call 112 and offers no request.
- Add the real police numbers for Lagos and Abuja as listings under Police, or the page has only 112 to show.
- SOSemergency does not search for people. Send anyone who contacts staff about this to 112 or the nearest police station.

## Government listings (admins)
Open **Listings** and choose **Add a listing**. Phone each number yourself before saving: a listing is public at once. **Hide** takes it out of search without deleting it.

## Help requests
A customer who says nobody came: ask for the time and area. In the **Audit log**, filter by `request.created` and `request.accepted`. Unanswered requests close after 2 hours. Records are deleted after 30 days.
