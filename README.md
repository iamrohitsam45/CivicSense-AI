# CivicSense AI

Report a civic problem in Bengaluru with a photo, your voice or a sentence, and follow it until somebody fixes it.

**This is an independent demonstration. It is not a government service, and reports are not sent to any government body.** All demo data is synthetic, and ward shapes are samples.

![Landing page: a 3D city where every beacon is a stored report](docs/screenshots/landing.png)

## Run it

You need Node.js 22 or newer. Nothing else.

```bash
npm install
npm run demo
```

The first run downloads a private copy of MongoDB. Then open http://localhost:3000. API documentation is at http://localhost:4000/docs.

| Account | Role | What to try |
|---|---|---|
| `citizen01@demo.civicsense.example` | Citizen | Report `datasets/sample-images/pothole.jpg` |
| `admin01@demo.civicsense.example` | Administrator | Review, verify, assign |
| `worker01@demo.civicsense.example` | Field worker | Start work, submit evidence |
| `super01@demo.civicsense.example` | Super administrator | Users, targets, feature flags, audit log |

The password for all of them is `CivicDemo2026`. These accounts exist only in seeded demo data.

Other ways to run it: [Docker, or your own MongoDB and Redis](docs/SETUP.md). iPhone app: [apps/ios](apps/ios/README.md).

## What it does

| | |
|---|---|
| ![Administrator dashboard](docs/screenshots/admin-dashboard.png) | ![A complaint with timeline and repair evidence](docs/screenshots/complaint-detail.png) |
| ![City map](docs/screenshots/city-map.png) | ![Insights with measured error](docs/screenshots/insights.png) |

- **Citizens** report by photo, voice or text in English, Kannada or Hindi, correct the AI draft, see similar reports nearby, track progress live, reopen bad repairs and rate good ones.
- **Administrators** review, verify, assign, merge duplicates, override the AI with a logged reason, watch targets and export reports.
- **Field workers** see their tasks on a map and submit before and after photos.
- **Super administrators** manage accounts, ward boundaries, targets, AI limits and feature flags, and read the audit log.

AI only suggests. People verify reports, assign work and confirm repairs.

## How it is built

```mermaid
flowchart LR
  Web[Next.js web app] -->|REST, WebSocket| API
  iOS[SwiftUI iPhone app] -->|REST| API
  API[Express API] --> Mongo[(MongoDB)]
  API --> Redis[(Redis)]
  API --> Files[(Disk or S3)]
  Redis --> Worker[Worker: AI, targets, push]
  Worker --> Mongo
  Worker --> AI{AI provider}
  AI --- Mock[Mock rules]
  AI --- Claude
  AI --- Gemini
  API -.optional.-> ML[Python model service]
```

TypeScript, Express 5, MongoDB, Redis, BullMQ and Socket.IO on the server. Next.js 16, Tailwind 4, React Three Fiber and Leaflet on the web. Swift, SwiftUI and SwiftData on iPhone. Redis is optional for local use.

## Status

`DEVELOPMENT_STATUS.md` lists what is tested, what is simulated and what is still missing. In short: the API and web app are tested end to end; the iOS logic is tested; the iOS screens still need a build in Xcode; and the Claude and Gemini adapters have only been tested against a local stand-in server.

## Documentation

[Setup](docs/SETUP.md), [Architecture](docs/ARCHITECTURE.md), [Database](docs/DATABASE.md), [AI](docs/AI.md), [Security](docs/SECURITY.md), [Testing](docs/TESTING.md), [Deployment](docs/DEPLOYMENT.md), [Troubleshooting](docs/TROUBLESHOOTING.md), [API: OpenAPI](docs/api/openapi.json) and [Postman](docs/api/civicsense.postman_collection.json), [Demo script and interview notes](docs/PORTFOLIO.md)
# CivicSense-AI Demo 
<img width="400" height="194" alt="Screen Recording 2026-12-27 at 5 59 38 PM" src="https://github.com/user-attachments/assets/a54ea8e5-c0ed-4e5d-90f7-674e5414e052" />





