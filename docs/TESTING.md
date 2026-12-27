# Testing

Results from 27 December 2026 on Linux, with Node 22, MongoDB 7.0, Redis 7 and Chrome 159.

| Suite | Command | Result |
|---|---|---|
| Rules and schemas | `npm test -w @civicsense/validation` | 8 passed |
| API | `npm run test:coverage` | 91 passed |
| Web components | `npm test -w @civicsense/web` | 12 passed |
| Browser, end to end | `npm run test:e2e` | 22 passed |
| Python service | `python -m pytest` in `services/ai-engine` | 3 passed |
| Swift core | `swift test` in `apps/ios/CivicSenseCore` | 21 passed, including one against the live API |
| Production build, separate worker, Redis | `node tests/smoke.mjs` | Passed |
| Lint, types, `npm audit` | | Clean, 0 known vulnerabilities |
| iOS app and UI tests | Xcode | **Not run** |

**API coverage:** 91.0% of lines, 87.1% of statements, 76.2% of branches, 85.5% of functions. The least covered parts are S3, Redis and push, which need outside services. Startup files are excluded, and the smoke test covers them.

The browser tests take a report from a new citizen through administrator, worker and back, and check that open pages update live. They also check every page in light and dark, on desktop and phone sizes, for sideways scrolling, console errors and automated accessibility rules (WCAG 2.1 AA). Automated rules find only some accessibility problems. Nobody has tested with a screen reader.

**Speed.** With 260 complaints on a 2-core machine, 150 requests one after another: list 5 ms median (8 ms at the 95th percentile), map 4 ms (7), dashboard 7 ms (10). This is not a load test.

By default the API tests download a temporary MongoDB. Set `TEST_MONGODB_URI` to use your own server.

Test the Swift client against a running, seeded API:

```bash
CIVICSENSE_API=http://localhost:4000 swift test --package-path apps/ios/CivicSenseCore
```
