# Development status

Last checked: 27 December 2026.

## Phases

| Phase | State |
|---|---|
| 1. Environment and architecture | Done |
| 2. Backend | Done, tested |
| 3. AI engine | Done, tested with the mock provider and stand-in servers. No live model calls yet |
| 4. Web app | Done, tested in Chrome |
| 5. iOS app | Logic done and tested on Linux. **Screens written but never compiled**, because no Xcode was available |
| 6. Integration | Web and API tested end to end. Swift client tested against the live API |
| 7. Quality | Done, see docs/TESTING.md |
| 8. Deployment preparation | Files written. Nothing deployed |

## Implemented and tested

Sign-up, login, refresh rotation with theft detection, instant revocation, lockout, role and ownership checks, complaint lifecycle with 13 states, history, comments, internal notes, evidence, reopening, merging, support, feedback, photo upload with metadata removal and signed links, AI drafting, duplicate suggestions, routing, target monitoring, repair comparison, assistant in three languages, live updates and in-app notifications, map, density, filters, ward boundaries, dashboard, CSV export, repeat locations, forecasts with measured error, users, departments, wards, targets, settings, audit log, data export and account deletion, offline queue and sync logic for iOS.

## Simulated

- **The default AI provider.** It reads the words people type, not their photos, and every result says "Simulated".
- **The municipal workflow.** Departments, staff and targets are invented.
- **Demo data.** People, reports and photos are generated. Photos are drawings, labelled as such.
- **Ward boundaries.** Shapes computed around well-known localities. They are not official wards.

## Written but not verified

| Item | What is missing |
|---|---|
| iOS screens, camera, speech, Face ID, SwiftData store, UI tests | A build and run in Xcode |
| Claude and Gemini adapters | A call with a real key |
| S3 storage | A real bucket |
| iPhone push (APNs) | An Apple developer account and a device |
| Atlas Vector Search | An Atlas cluster with the index in `infrastructure/deployment` |
| Docker images | A build. Base images could not be downloaded, but the same steps were run by hand and passed |
| GitHub Actions, Render, Vercel files | A run. Syntax is checked |
| Error monitoring | A DSN |
| Kannada and Hindi text | Review by a fluent speaker |

## Not built

- Web push through Firebase, and Live Activities on iPhone
- Email verification and password reset by email
- Kannada and Hindi for the web interface. Drafts, voice and the assistant do support them
- A Core ML model trained on civic issues. The app uses Apple's built-in Vision classifier for hints
- Blurring faces in photos. The iPhone app warns about faces instead
- Learned multilingual embeddings. The built-in ones match words, not meaning
- Staff features in the iPhone app
