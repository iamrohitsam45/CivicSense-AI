# CivicSense for iPhone

Native SwiftUI app for citizens. iOS 17 or later, Xcode 16 or later.

**These screens have not been compiled yet.** They were written without access to Xcode and only checked for syntax, so expect to fix some errors on the first build. The logic in `CivicSenseCore` is compiled and tested.

## Run it

1. Start the API: `npm run demo` in the repository root.
2. Open `CivicSense.xcodeproj`, choose an iPhone simulator and press Run.
3. Log in as `citizen01@demo.civicsense.example` with `CivicDemo2026`.

No server? Turn on the `-mock` launch argument in the scheme. For a real iPhone, pick your team and put your Mac's network name in `Config/Debug.xcconfig`.

## Layout

| Folder | Contents |
|---|---|
| `CivicSenseCore/` | Swift package: models, networking, repositories, offline sync, view models, mock. No UI |
| `CivicSense/App` | Start-up, dependency setup, tabs, deep links, push |
| `CivicSense/Services` | Keychain, SwiftData store, camera, speech, location, Face ID, Vision |
| `CivicSense/Screens` | One file per area |
| `Config` | API address and Info.plist |

Reports written offline are saved with SwiftData and sent when the connection returns, on launch, or from "Send now". Each carries its own ID, so a retry never files it twice.

## Tests

`swift test --package-path CivicSenseCore` needs no simulator. In Xcode, Product, Test also runs the UI tests against the mock.

Deep links: `civicsense://report`, `civicsense://activity`, `civicsense://complaint/<id>`. Links to the website need the Associated Domains capability and a file on your domain, which are not set up.
