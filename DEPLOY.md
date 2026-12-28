# Deploying SOSemergency

Do not touch production, real users or billing until the owner has approved each step below.

## One-time setup (owner does these; nothing here is automated)
1. **GitHub:** create the public repo `soscity`, push `main`. Settings > Branches > protect `main`: require pull requests and the checks **api**, **web**, **secrets**, **analyze (CodeQL)**.
2. **MongoDB Atlas:** create a project and a cluster (free shared tier is fine to start). Create a database user with a strong password. Network access: allow Render's outbound addresses (or temporarily `0.0.0.0/0` with a strong password, then tighten). Copy the connection string; paste it only into Render.
3. **Render (API):** New > Blueprint > pick this repo (`render.yaml`). Set `MONGODB_URI` and `CORS_ORIGINS` (your Vercel URL, e.g. `https://soscity.vercel.app`). `JWT_SECRET` and `AUDIT_IP_SALT` are generated for you. In the service settings turn on deploys **after CI checks pass**.
   `render.yaml` uses the free plan as a placeholder. Free instances sleep when idle; upgrade to an always-on plan after the owner approves the cost.
4. **Vercel (web):** import the repo, set **Root Directory = web**, no build command. Edit `web/config.js` so `apiBase` is your Render URL, and tighten `connect-src` in `web/vercel.json` to that exact URL.
5. Run migrations once (Render shell or locally with the production URI in your shell only): `cd api && npm run migrate`.

6. Create the first admin: see docs/OPERATIONS.md ("Creating the first admin").
7. Turn on texts (next section). Until then customers and new providers cannot sign up in production.

## Turning on texts and email
Nothing needs coding. Add the settings in Render > the service > **Environment**, then save. Never put them in the repo.

**Texts (Africa's Talking)**
1. Open an account, create a team and an app. The app's user name is `AT_USERNAME`.
2. In the app, create an API key: `AT_API_KEY`. Add credit.
3. Apply for a sender name (up to 11 characters) for **transactional** messages. Network approval can take weeks, so apply first.
4. In Render set `SMS_PROVIDER=africastalking`, `AT_USERNAME`, `AT_API_KEY`, and once it is approved `AT_SENDER_ID`.
5. Optional: `SMS_DAILY_LIMIT` (1000 if not set). Codes stop at this many a day and request alerts at half. BangaSOS texts are not stopped by it: each person can set off texts 5 times a day.

**Email (any company)**
1. Open an account, verify your domain with them, and copy their SMTP host, port, user name and password.
2. Set `EMAIL_PROVIDER=smtp`, `SMTP_URL=smtp://USER:PASSWORD@HOST:PORT`, and `EMAIL_FROM`, for example `SOSemergency <hello@yourdomain>`. In the user name and password write `@` as `%40`, `:` as `%3A` and `/` as `%2F`.
   This also opens customer sign-up by email, and BangaSOS alerts by email.
3. Render's **free** plan blocks ports 25, 465 and 587. Use port 2525 if the company offers it, or a paid Render plan.
4. Optional: `STAFF_ALERT_EMAIL` gets a short note when a profile is waiting for review or a complaint comes in.

**Check it:** with the same settings in a terminal, in `api/`: `npm run check-messages -- --phone 08012345678 --email you@example.com`. It sends one real message and says what went wrong if it fails. `/health` then shows `"phoneCodes":true` and `"emailCodes":true`.
If a setting is missing, the new version refuses to start and names it; Render keeps the old version running.

## Confirm it worked
```bash
curl -s https://YOUR-API.onrender.com/health      # {"status":"ok",...,"demoMode":false}
curl -s https://YOUR-API.onrender.com/ready       # {"status":"ready"}
```
`demoMode` must be `false` in production.

## Rollback
- **API:** Render dashboard > the service > Events/Deploys > pick the last good deploy > Rollback. Or `git revert <commit>` and push to `main`.
- **Web:** Vercel > Deployments > previous good deployment > Promote to Production.
- **Database:** migrations are idempotent and forward-only. If data is damaged, restore the Atlas backup (see docs/OPERATIONS.md).

## If a secret is exposed
Rotate it at the provider immediately (Atlas password, Render env value), redeploy, and check the audit log. This repo is public, so treat any committed secret as leaked.
