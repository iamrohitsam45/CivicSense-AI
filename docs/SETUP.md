# Setup

## Quickest: demo mode

`npm install`, then `npm run demo`. Data stays in `.demo/`. Rebuild it with `npm run demo -- --reset`.

## Docker

```bash
npm run setup                      # writes .env with random secrets
docker compose up --build
docker compose run --rm seed       # demo data, first time only
```

This runs MongoDB, Redis, the API, a separate worker, the Python model service and the web app.

## Your own MongoDB (and Redis)

```bash
npm install
npm run setup                      # then edit .env
npm run seed                       # demo data
npm run dev                        # web on 3000, API on 4000
```

Leave `REDIS_URL` empty to run without Redis. Jobs, cache and rate limits then live in one process and are lost on restart.

To start without demo data, load only departments, sample wards, targets and the knowledge base, then create an administrator:

```bash
npm run seed -- -- --reference
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a long password 1' npm run create-admin -w @civicsense/api
```

## Turning on a real AI model

In `.env`, set `AI_PROVIDER=anthropic` with `ANTHROPIC_API_KEY`, or `AI_PROVIDER=gemini` with `GEMINI_API_KEY`. **This costs money and sends photos and descriptions to that company.** Also set the model name, its prices (used only to estimate spend) and `AI_DAILY_COST_LIMIT_USD`. Once the estimate reaches the limit, reports fall back to human review until the next day (UTC).

## Settings

Every variable is explained in [.env.example](../.env.example). Web settings (`API_ORIGIN`, `NEXT_PUBLIC_*`, `IMAGE_ORIGIN`) are fixed when the web app is built.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | API and web with reload |
| `npm run build` | Production builds |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm test` | Unit and API tests |
| `npm run test:e2e` | Browser tests. Needs MongoDB on port 27017 or `E2E_MONGODB_URI`. **Wipes that database** |
| `npm run postman` | Regenerate the OpenAPI file and Postman collection |
| `node scripts/screenshots.mjs` | Retake the screenshots from a running app |
