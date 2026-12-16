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
