import XCTest
@testable import CivicSenseCore

/// Runs the native client against a real API. Skipped unless CIVICSENSE_API points at a seeded server.
final class LiveContractTests: XCTestCase {
    func testWholeCitizenJourney() async throws {
        let env = ProcessInfo.processInfo.environment
        guard let address = env["CIVICSENSE_API"], let url = URL(string: address) else { throw XCTSkip("CIVICSENSE_API is not set") }
        let api = APIClient(baseURL: url, tokens: MemoryTokenStore())
        let repo = LiveRepository(api: api)
        let user = try await repo.login(email: "citizen04@demo.civicsense.example", password: env["SEED_PASSWORD"] ?? "CivicDemo2026")
        XCTAssertEqual(user.role, .citizen)

        let here = Coordinate(lat: 12.9691, lng: 77.5352)
        let image = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../../datasets/sample-images/pothole.jpg").standardized
        var job = try await repo.analyze(jpeg: Data(contentsOf: image), hint: "Deep pothole near the bus stop", at: here, language: .en)
        while job.status == .queued || job.status == .processing {
            try await Task.sleep(nanoseconds: 100_000_000)
            job = try await repo.job(id: job.id)
        }
        let draft = try XCTUnwrap(job.result)
        XCTAssertEqual(draft.category, .roadDamage)
        XCTAssertTrue(job.simulated)

        let report = NewComplaint(title: draft.title, description: draft.description, category: draft.category, severity: draft.severity, lat: here.lat, lng: here.lng, address: nil, photoIds: [job.photo!.id], analysisId: job.id, photosPublic: false, channel: "IOS", clientRequestId: UUID())
        let first = try await repo.create(report)
        let retried = try await repo.create(report)
        XCTAssertEqual(first.id, retried.id, "a retry must not file a second report")
        XCTAssertEqual(first.photos.count, 1)
        XCTAssertNotNil(api.resolve(first.photos[0].url))

        let commented = try await repo.comment(id: first.id, body: "Sent from the native client")
        XCTAssertEqual(commented.comments.count, 1)
        let mine = try await repo.list(ComplaintQuery())
        XCTAssertEqual(mine.items.first?.id, first.id)
        for item in mine.items { _ = try await repo.detail(id: item.id) }
        let points = try await repo.mapPoints(near: here, category: nil, resolved: nil)
        XCTAssertFalse(points.isEmpty)
        _ = try await repo.duplicates(at: here, category: .roadDamage, text: "pothole")
        _ = try await repo.stats()
        let notes: [AppNotification] = try await repo.list()
        try await repo.markRead(id: XCTUnwrap(notes.first).id)
        let answer = try await repo.chat(message: "How do I report an issue?", language: .en, history: [])
        XCTAssertEqual(answer.basis, "SOURCED")
        try await repo.registerDevice(token: "test-device-token-\(UUID())")
        let export = try await repo.exportData()
        XCTAssertGreaterThan(export.count, 100)
        await repo.logout()
        XCTAssertFalse(repo.hasSession)
    }
}
