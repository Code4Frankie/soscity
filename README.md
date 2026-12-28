# SOSemergency - Emergency Services Channel

By [Frankiecode solutions](https://www.frankiecode.org.ng). A directory and request channel where people and companies
find emergency service providers (towing, mechanics, medical, security, government services and more) in Lagos and Abuja.

> SOSemergency does not replace national emergency numbers. In danger, call **112** first.

## Layout
- `api/` Node.js (ES modules) + Express + Mongoose. Routes are thin, services hold rules, models hold shape, validators hold input checks.
- `web/` static files only (never put `api/` or `docs/` inside it: Vercel treats every `api/` folder as serverless functions).
- `docs/` runbook, privacy brief (draft), reviews. `DEPLOY.md`, `CHANGELOG.md` at the root.

## Run locally (from the repo root)
```bash
cp api/.env.example api/.env        # then edit; never commit .env
docker compose up --build           # API on :4000, web on :8080, MongoDB inside Docker
curl localhost:4000/health
```
Without Docker: `cd api && npm ci && npm start` (runs without a database in development).

## Test (from the repo root)
```bash
cd api && npm ci && npm run lint && npm test && npm audit --omit=dev
```

## Rules this repo follows
No personal data in logs or audit entries; one error shape `{ errorCode, message }`; secrets only in environment variables;
production refuses to start if a secret is missing or demo mode is on; every route declared with an access level and covered by a test.
This repo is **public**: never commit secrets or real provider/customer data.
