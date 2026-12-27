# Database

```mermaid
erDiagram
  USER ||--o{ COMPLAINT : reports
  USER ||--o{ SESSION : has
  USER }o--o| DEPARTMENT : "works in"
  WARD ||--o{ COMPLAINT : contains
  DEPARTMENT ||--o{ COMPLAINT : handles
  COMPLAINT ||--o{ STATUS_HISTORY : records
  COMPLAINT ||--o{ COMMENT : has
  COMPLAINT ||--o{ ASSIGNMENT : has
  COMPLAINT ||--o{ RESOLUTION_EVIDENCE : has
  COMPLAINT ||--o{ SUPPORT_VOTE : has
  COMPLAINT ||--o| FEEDBACK : has
  COMPLAINT ||--o| COMPLAINT_EMBEDDING : "indexed by"
  COMPLAINT ||--o{ ATTACHMENT : shows
  COMPLAINT |o--o| AI_ANALYSIS : "drafted by"
  COMPLAINT }o--o| COMPLAINT : "duplicate of"
```

Also stored: notifications, audit logs, knowledge base documents, target settings, platform settings, AI usage per day, device tokens and ticket counters. Definitions are in `apps/api/src/db/models.ts`.

| Index | Used for |
|---|---|
| `complaints.location` 2dsphere | Nearby search, duplicates, map |
| `wards.boundary` 2dsphere | Finding the ward for a point |
| `complaints {ward, category, status}`, `{department, status}`, `{assignedWorker, status}`, `{status, createdAt}`, `{slaDueAt, status}` | Lists, dashboard, target checks |
| `complaints {reporter, clientRequestId}` unique, partial | Offline retries never create a second report |
| `supportvotes {complaint, user}` unique | One vote per person |
| `sessions.tokenHash` unique, `expiresAt` TTL | Sign-in, cleanup |
| `notifications.createdAt`, `auditlogs.createdAt` TTL | Retention |

**Deletion.** Deleting an account removes drafts, unattached photos, notifications and sessions, and blanks the name and email. Submitted reports stay, without an owner, address or public photos. The photo files themselves are kept as evidence for staff.

**Seed data.** `npm run seed` creates 260 complaints over about four months, 20 citizens, 5 administrators, 10 workers, 1 super administrator, 8 departments and 12 sample wards. The generator uses a fixed seed. It refuses to wipe a database that holds real accounts unless you add `--force`.
