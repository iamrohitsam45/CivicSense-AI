# Demo script and interview notes

## Five-minute demo

Run `npm run demo`. Open three browser profiles signed in as `citizen01`, `admin01` and a worker.

| Time | Show | Say |
|---|---|---|
| 0:00 | Landing page. Turn the city | "Every beacon is a stored report. It is demo data and says so. This is not a government service." |
| 0:40 | Citizen: upload `pothole.jpg`, type a line, use location | "The photo is re-encoded, which removes its GPS data. Analysis runs in a background job." |
| 1:30 | The draft | "It says Simulated, because this is demo mode. With a key it uses Claude or Gemini through the same interface. The citizen corrects it before sending." |
| 2:00 | Admin: review, verify, assign. Keep the citizen's page visible | "The citizen's page updates by itself over WebSockets." |
| 2:50 | Worker: start, upload `pothole-fixed.jpg`, submit | "The worker cannot close their own job." |
| 3:30 | Admin: comparison, confirm. Citizen: rate, close | "AI advises, a person decides." |
| 4:10 | Dashboard and Insights | "Predictions show their measured error next to a simple baseline." |
| 4:40 | Assistant: ask in Kannada | "Answers name their source, and it says when it does not know." |

## Resume lines

Use only what you can explain, and say that you built it with AI assistance if asked.

- Built CivicSense AI, a civic issue platform with an Express and MongoDB API, a Next.js web app and a SwiftUI iPhone client, covering four roles and a 13-state workflow
- Designed an AI gateway with schema checks, retries, a daily budget and human fallback across interchangeable providers
- Implemented offline reporting on iOS with idempotent sync, so retries never create duplicate reports
- Tested with 91 API tests (91% line coverage) and 22 browser tests, including accessibility checks

## Questions to expect

**How do you stop two administrators overwriting each other?** The update includes the status that was checked. If it changed meanwhile, nothing matches and the second person gets a conflict.

**Why rotate refresh tokens?** Each works once. If a used one appears again more than ten seconds later, someone copied it, so the whole session ends. The ten seconds allow for two tabs refreshing together.

**How does offline sync avoid duplicates?** The phone creates an ID with the report. The server has a unique index on it, so a retry returns the first report. The test sends three at once.

**How do you defend against prompt injection?** Assume it succeeds. The model has no tools, sees no account data, and can only fill a fixed form that a person reviews.

**What broke while building it?** A complaint page opened directly by its address joined the live channel before the connection existed, so it never updated. Unit tests missed it, and the browser test with three users caught it.

**What would you do next?** Verify against a real model, measure duplicate detection on labelled pairs, add learned multilingual embeddings, and moderate text before it is public.

## Ideas for later

Official ward boundaries and an agreed municipal integration, WhatsApp reporting, face and number-plate blurring, Live Activities, trained on-device classifier, route planning for workers.
