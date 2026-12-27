// swift-tools-version: 5.9
import PackageDescription

/// Everything that is not a screen: models, networking, offline sync and view models. It has no UIKit or SwiftUI
/// dependency, so `swift test` runs it in seconds without a simulator.
let package = Package(
    name: "CivicSenseCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "CivicSenseCore", targets: ["CivicSenseCore"])],
    targets: [
        .target(name: "CivicSenseCore"),
        .testTarget(name: "CivicSenseCoreTests", dependencies: ["CivicSenseCore"]),
    ]
)
