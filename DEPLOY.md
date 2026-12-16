# Deploying SOSCity

Do not touch production, real users or billing until the owner has approved each step below.

## One-time setup (owner does these; nothing here is automated)
1. **GitHub:** create the public repo `soscity`, push `main`. Settings > Branches > protect `main`: require pull requests and the checks **api**, **web**, **secrets**, **analyze (CodeQL)**.
2. **MongoDB Atlas:** create a project and a cluster (free shared tier is fine to start). Create a database user with a strong password. Network access: allow Render's outbound addresses (or temporarily `0.0.0.0/0` with a strong password, then tighten). Copy the connection string; paste it only into Render.
3. **Render (API):** New > Blueprint > pick this repo (`render.yaml`). Set `MONGODB_URI` and `CORS_ORIGINS` (your Vercel URL, e.g. `https://soscity.vercel.app`). `JWT_SECRET` and `AUDIT_IP_SALT` are generated for you. In the service settings turn on deploys **after CI checks pass**.
   `render.yaml` uses the free plan as a placeholder. Free instances sleep when idle; upgrade to an always-on plan after the owner approves the cost.
4. **Vercel (web):** import the repo, set **Root Directory = web**, no build command. Edit `web/config.js` so `apiBase` is your Render URL, and tighten `connect-src` in `web/vercel.json` to that exact URL.
5. Run migrations once (Render shell or locally with the production URI in your shell only): `cd api && npm run migrate`.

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
