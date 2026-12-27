# Architecture

One API with clear modules, and a worker that runs the same code. Splitting into microservices would add network failures and deployment work without a scaling need. AI work already scales separately, because it goes through a queue.

```text
apps/api/src
  config/       validated environment
  db/           Mongoose models and indexes
  modules/      business logic and routes, one file per area
  ai/           providers, gateway (retry, cost, cache, validation), agents, prompts
  queue/        BullMQ, or in-process when Redis is absent
  realtime/     Socket.IO rooms with permission checks
  storage/      disk or S3, image cleaning, signed links
  openapi/      route() helper: rules, validation and docs from one definition
packages/       types, validation schemas and the state machine shared by API and web
apps/web/src    app/ (routes), features/ (by area), components/ui, lib/
apps/ios        CivicSenseCore (logic) and CivicSense (screens)
```

## Reporting an issue

```mermaid
sequenceDiagram
  actor C as Citizen
  participant A as API
  participant Q as Queue
  participant W as Worker
  participant M as AI provider
  C->>A: photo, note, location
  A->>A: decode, re-encode, strip metadata, store
  A->>Q: analyze-image
  A-->>C: 202 with job id
  Q->>W: job
  W->>M: photo, fenced note, JSON schema
  M-->>W: suggestion
  W->>W: check schema, route by rules, find duplicates
  C->>A: poll job
  A-->>C: draft, duplicates, routing
  C->>A: corrected report
  A->>A: ticket, ward, target, history
  A-->>C: live update, and administrators are notified
```

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> SUBMITTED: owner
  SUBMITTED --> UNDER_REVIEW: admin
  UNDER_REVIEW --> VERIFIED: admin
  VERIFIED --> ASSIGNED: admin assigns
  ASSIGNED --> IN_PROGRESS: worker
  IN_PROGRESS --> RESOLUTION_SUBMITTED: worker, with photos
  RESOLUTION_SUBMITTED --> RESOLVED: admin confirms
  RESOLUTION_SUBMITTED --> IN_PROGRESS: admin sends back
  RESOLVED --> CLOSED: owner or admin
  RESOLVED --> REOPENED: owner or admin
  CLOSED --> REOPENED: within 30 days
  REOPENED --> UNDER_REVIEW
  REOPENED --> ASSIGNED
```

Before work starts an administrator can also reject a report or link it as a duplicate, and can escalate it at any point up to In progress. The rules live in `packages/validation/src/state-machine.ts`. The API enforces them, and the web app reads allowed actions from the API.

## Decisions

| Decision | Why | Cost |
|---|---|---|
| Status changes are conditional updates (`where status = the one I checked`) | Two people acting at once cannot overwrite each other. Works without a replica set | History is written just after the change, so a crash between the two could lose one entry |
| The browser talks only to the web origin, which forwards `/api` | The refresh cookie can be `SameSite=Strict`, so cross-site requests never carry it | WebSockets still need the API's own address |
| Account and session are checked on every request | Logout, suspension and role changes apply at once | Two small indexed reads per request |
| Department routing uses rules, not the model | It can be explained, and follows configured boundaries | A new category needs a rule |
| Inline queue when Redis is absent | The demo needs no extra services | Unfinished jobs are lost on restart |
| iOS logic is a package with no UI | It is tested in seconds, on Linux too | Two places to look |
| Fixed-price AI estimate | A hard stop on spend without billing access | Only as right as the prices you enter |
