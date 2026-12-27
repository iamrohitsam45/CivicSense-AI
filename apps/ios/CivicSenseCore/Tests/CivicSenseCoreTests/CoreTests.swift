import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import CivicSenseCore

/// Plays the server. The handler sees every request in order.
final class FakeServer: HTTPTransport, @unchecked Sendable {
    typealias Reply = (Int, String)
    private let lock = NSLock()
    private var log: [URLRequest] = []
    private let handler: @Sendable (URLRequest) async throws -> Reply
    init(_ handler: @escaping @Sendable (URLRequest) async throws -> Reply) { self.handler = handler }
    var requests: [URLRequest] { lock.lock(); defer { lock.unlock() }; return log }
    private func note(_ r: URLRequest) { lock.lock(); defer { lock.unlock() }; log.append(r) }
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        note(request)
        let (status, body) = try await handler(request)
        return (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!)
    }
}
private let base = URL(string: "http://localhost:4000")!
private let userJSON = #"{"id":"u1","name":"Asha","email":"a@test.example","role":"CITIZEN","language":"kn","department":null,"isDemo":false,"isActive":true,"createdAt":"2026-01-01T00:00:00.000Z"}"#
private func ok(_ data: String) -> (Int, String) { (200, #"{"success":true,"data":\#(data)}"#) }
private func fail(_ status: Int, _ code: String, _ message: String = "No") -> (Int, String) { (status, #"{"success":false,"error":{"code":"\#(code)","message":"\#(message)"}}"#) }
private func bearer(_ r: URLRequest) -> String? { r.value(forHTTPHeaderField: "Authorization") }

final class NetworkingTests: XCTestCase {
    func testLoginStoresTokensAndIdentifiesAsNative() async throws {
        let server = FakeServer { _ in ok(#"{"user":\#(userJSON),"accessToken":"a1","refreshToken":"r1","expiresIn":900}"#) }
        let tokens = MemoryTokenStore()
        let user = try await LiveRepository(api: APIClient(baseURL: base, transport: server, tokens: tokens)).login(email: "a@test.example", password: "pw")
        XCTAssertEqual(user.language, .kn)
        XCTAssertEqual(tokens.load(), Tokens(access: "a1", refresh: "r1"))
        XCTAssertEqual(server.requests[0].value(forHTTPHeaderField: "X-Client"), "ios")
        XCTAssertNil(bearer(server.requests[0]))
    }

    func testParallelRequestsShareOneRefresh() async throws {
        let server = FakeServer { r in
            if r.url!.path.hasSuffix("auth/refresh") {
                try await Task.sleep(nanoseconds: 50_000_000)
                return ok(#"{"user":\#(userJSON),"accessToken":"a2","refreshToken":"r2","expiresIn":900}"#)
            }
            return bearer(r) == "Bearer a2" ? ok(userJSON) : fail(401, "INVALID_TOKEN")
        }
        let tokens = MemoryTokenStore(Tokens(access: "a1", refresh: "r1"))
        let repo = LiveRepository(api: APIClient(baseURL: base, transport: server, tokens: tokens))
        try await withThrowingTaskGroup(of: User.self) { g in
            for _ in 0 ..< 5 { g.addTask { try await repo.currentUser() } }
            for try await u in g { XCTAssertEqual(u.name, "Asha") }
        }
        XCTAssertEqual(server.requests.filter { $0.url!.path.hasSuffix("auth/refresh") }.count, 1)
        XCTAssertEqual(tokens.load()?.refresh, "r2")
    }

    func testRefusedRefreshEndsSessionButServerFaultDoesNot() async throws {
        for (status, ends) in [(401, true), (503, false)] {
            let server = FakeServer { r in r.url!.path.hasSuffix("auth/refresh") ? fail(status, "X") : fail(401, "INVALID_TOKEN") }
            let tokens = MemoryTokenStore(Tokens(access: "a1", refresh: "r1"))
            let api = APIClient(baseURL: base, transport: server, tokens: tokens)
            do { _ = try await LiveRepository(api: api).currentUser(); XCTFail("expected an error") } catch let e as APIError { XCTAssertEqual(e == .signedOut, ends) }
            XCTAssertEqual(tokens.load() == nil, ends)
        }
    }

    func testWrongConfirmationPasswordDoesNotRefresh() async throws {
        let server = FakeServer { _ in fail(401, "INVALID_CREDENTIALS", "Password is incorrect") }
        let repo = LiveRepository(api: APIClient(baseURL: base, transport: server, tokens: MemoryTokenStore(Tokens(access: "a", refresh: "r"))))
        do { try await repo.deleteAccount(password: "x"); XCTFail("expected an error") } catch { XCTAssertEqual(error.localizedDescription, "Password is incorrect") }
        XCTAssertEqual(server.requests.count, 1)
        XCTAssertTrue(repo.hasSession)
    }

    func testQueriesDecodingAndUnknownValues() async throws {
        let item = #"{"id":"c1","ticket":"CS-2026-000001","title":"T","description":"D","category":"SOMETHING_NEW","severity":"HIGH","status":"FUTURE_STATE","location":{"lat":12.9,"lng":77.5,"approximate":true},"ward":null,"department":null,"supportCount":2,"photo":null,"slaState":"NONE","slaDueAt":null,"isDemo":true,"createdAt":"2026-12-01T10:00:00.000Z","updatedAt":"2026-12-01T10:00:00.000Z","distanceMeters":120}"#
        let server = FakeServer { _ in (200, #"{"success":true,"data":[\#(item)],"meta":{"page":1,"limit":20,"total":40,"totalPages":2}}"#) }
        let repo = LiveRepository(api: APIClient(baseURL: base, transport: server, tokens: MemoryTokenStore()))
        let page = try await repo.list(ComplaintQuery(scope: "public", near: Coordinate(lat: 12.9, lng: 77.5), openOnly: true))
        XCTAssertTrue(page.hasMore)
        XCTAssertEqual(page.items[0].category, .other)
        XCTAssertEqual(page.items[0].status, .unknown)
        let q = URLComponents(url: server.requests[0].url!, resolvingAgainstBaseURL: false)!.queryItems!.reduce(into: [:]) { $0[$1.name] = $1.value }
        XCTAssertEqual(q["scope"], "public")
        XCTAssertEqual(q["lat"], "12.9")
        XCTAssertTrue(q["status"]!.contains("SUBMITTED"))
    }

    func testUploadIsMultipartJPEG() async throws {
        let server = FakeServer { _ in ok(#"{"id":"p1","url":"/api/v1/files/x.jpg","width":1,"height":1}"#) }
        let api = APIClient(baseURL: base, transport: server, tokens: MemoryTokenStore())
        _ = try await LiveRepository(api: api).uploadPhoto(Data([0xFF, 0xD8]))
        let r = server.requests[0]
        XCTAssertTrue(r.value(forHTTPHeaderField: "Content-Type")!.hasPrefix("multipart/form-data; boundary="))
        XCTAssertTrue(String(decoding: r.httpBody!, as: UTF8.self).contains(#"name="image"; filename="photo.jpg""#))
        XCTAssertEqual(api.resolve("/api/v1/files/x.jpg?exp=1&sig=a")?.absoluteString, "http://localhost:4000/api/v1/files/x.jpg?exp=1&sig=a")
        XCTAssertEqual(api.resolve("https://bucket.example/x.jpg")?.host, "bucket.example")
    }

    func testDeepLinksAcceptOnlyKnownShapes() {
        let id = "64b000000000000000000001"
        XCTAssertEqual(DeepLink(url: URL(string: "civicsense://complaint/\(id)")!), .complaint(id))
        XCTAssertEqual(DeepLink(url: URL(string: "civicsense://report")!), .report)
        XCTAssertEqual(DeepLink(url: URL(string: "https://civic.example/app/complaints/\(id)")!, webHost: "civic.example"), .complaint(id))
        XCTAssertNil(DeepLink(url: URL(string: "https://evil.example/app/complaints/\(id)")!, webHost: "civic.example"))
        XCTAssertNil(DeepLink(url: URL(string: "civicsense://complaint/..%2F..%2Fadmin")!))
    }
}

final class SyncTests: XCTestCase {
    private func pending(owner: String = "u1", jpeg: Data? = nil, at t: Double = 0) -> PendingReport {
        PendingReport(ownerId: owner, report: NewComplaint(title: "Pothole", description: "Deep pothole here", category: .roadDamage, severity: .high, lat: 12.9, lng: 77.5, address: nil, photoIds: [], analysisId: nil, photosPublic: false, channel: "IOS", clientRequestId: UUID()), jpeg: jpeg, createdAt: Date(timeIntervalSince1970: t))
    }

    func testKeepsReportsWhileOfflineThenSendsThemInOrder() async throws {
        let repo = MockRepository(), store = MemoryPendingStore()
        let engine = SyncEngine(store: store, complaints: repo)
        let first = pending(jpeg: Data([1]), at: 1), second = pending(at: 2)
        try await engine.enqueue(second)
        try await engine.enqueue(first)
        await repo.state.set(failure: .offline)
        let blocked = await engine.sync(ownerId: "u1")
        XCTAssertEqual(blocked, SyncResult(sent: [], failed: 0, waiting: 2))
        await repo.state.set(failure: nil)
        let done = await engine.sync(ownerId: "u1")
        XCTAssertEqual(done.sent.count, 2)
        let created = await repo.state.created
        XCTAssertEqual(created.map(\.clientRequestId), [first.id, second.id])
        XCTAssertEqual(created[0].photoIds.count, 1)
        let left = await engine.pending(ownerId: "u1")
        XCTAssertTrue(left.isEmpty)
    }

    func testRefusedReportIsKeptWithTheReasonAndNotRetried() async throws {
        let repo = MockRepository(), engine = SyncEngine(store: MemoryPendingStore(), complaints: repo)
        try await engine.enqueue(pending())
        await repo.state.set(failure: .server(status: 400, code: "VALIDATION_ERROR", message: "Some fields are not valid"))
        let r = await engine.sync(ownerId: "u1")
        XCTAssertEqual(r.failed, 1)
        await repo.state.set(failure: nil)
        _ = await engine.sync(ownerId: "u1")
        let left = await engine.pending(ownerId: "u1")
        XCTAssertEqual(left.first?.failure, "Some fields are not valid")
        let created = await repo.state.created
        XCTAssertTrue(created.isEmpty)
    }

    func testNeverSendsAnotherAccountsReports() async throws {
        let repo = MockRepository(), engine = SyncEngine(store: MemoryPendingStore(), complaints: repo)
        try await engine.enqueue(pending(owner: "someone-else"))
        let r = await engine.sync(ownerId: "u1")
        XCTAssertEqual(r, SyncResult())
        let theirs = await engine.pending(ownerId: "someone-else")
        XCTAssertEqual(theirs.count, 1)
    }

    func testOverlappingSyncsSendOnce() async throws {
        let repo = MockRepository(), engine = SyncEngine(store: MemoryPendingStore(), complaints: repo)
        try await engine.enqueue(pending(jpeg: Data([1])))
        async let a = engine.sync(ownerId: "u1")
        async let b = engine.sync(ownerId: "u1")
        _ = await (a, b)
        let uploads = await repo.state.uploads, created = await repo.state.created
        XCTAssertEqual(uploads, 1)
        XCTAssertEqual(created.count, 1)
    }
}

@MainActor
final class ViewModelTests: XCTestCase {
    private func defaults() -> UserDefaults { UserDefaults(suiteName: "test-\(UUID().uuidString)")! }
    private func reporter(_ repo: MockRepository, _ store: MemoryPendingStore = .init()) -> ReportViewModel {
        ReportViewModel(user: MockRepository.user, ai: repo, complaints: repo, sync: SyncEngine(store: store, complaints: repo), pollEvery: .milliseconds(1))
    }

    func testSignInShowsErrorsThenSucceeds() async {
        let s = SessionModel(auth: MockRepository(), cache: defaults())
        await s.restore()
        XCTAssertEqual(s.state, .signedOut)
        await s.login(email: "a@test.example", password: "wrong")
        XCTAssertEqual(s.error, "Email or password is incorrect")
        await s.login(email: " a@test.example ", password: "right")
        XCTAssertEqual(s.user, MockRepository.user)
        XCTAssertNil(s.error)
        await s.logout()
        XCTAssertEqual(s.state, .signedOut)
    }

    func testOpensOfflineWithTheSavedProfile() async {
        let cache = defaults(), repo = MockRepository(signedIn: true)
        let first = SessionModel(auth: repo, cache: cache)
        await first.restore()
        await repo.state.set(failure: .offline)
        let second = SessionModel(auth: repo, cache: cache)
        await second.restore()
        XCTAssertEqual(second.user, MockRepository.user)
    }

    func testReportWithPhotoUsesTheAnalysedUpload() async {
        let repo = MockRepository(), m = reporter(repo)
        XCTAssertFalse(m.canDescribe)
        m.jpeg = Data([1])
        m.place = Coordinate(lat: 12.9, lng: 77.5)
        await m.analyze()
        XCTAssertEqual(m.step, .review)
        XCTAssertTrue(m.simulated)
        m.draft.severity = .critical
        await m.send()
        XCTAssertEqual(m.outcome, .sent(id: MockRepository.samples[3].id, ticket: MockRepository.samples[3].ticket))
        let created = await repo.state.created, uploads = await repo.state.uploads
        XCTAssertEqual(created.first?.severity, .critical)
        XCTAssertEqual(created.first?.photoIds, ["64b000000000000000000088"])
        XCTAssertEqual(uploads, 0)
    }

    func testOfflineReportIsWrittenByHandAndQueued() async {
        let repo = MockRepository(), store = MemoryPendingStore(), m = reporter(repo, store)
        m.text = "Deep pothole near the stop"
        m.jpeg = Data([1])
        m.place = Coordinate(lat: 12.9, lng: 77.5)
        await repo.state.set(failure: .offline)
        await m.analyze()
        XCTAssertEqual(m.step, .review)
        XCTAssertEqual(m.draft.description, "Deep pothole near the stop")
        XCTAssertFalse(m.canSend)
        m.draft.title = "Deep pothole"
        await m.send()
        XCTAssertEqual(m.outcome, .queued)
        let queued = await store.all(ownerId: MockRepository.user.id)
        XCTAssertEqual(queued.first?.jpeg, Data([1]))
        m.reset()
        XCTAssertNil(m.outcome)
        XCTAssertNil(m.jpeg)
    }

    func testRejectedReportStaysOnScreen() async {
        let repo = MockRepository(), store = MemoryPendingStore(), m = reporter(repo, store)
        m.place = Coordinate(lat: 12.9, lng: 77.5)
        m.draft = AIDraft(category: .garbage, title: "Garbage", description: "Garbage at the corner", severity: .low, confidence: 1, requiresHumanReview: false)
        await repo.state.set(failure: .server(status: 400, code: "X", message: "Not valid"))
        await m.send()
        XCTAssertNil(m.outcome)
        XCTAssertEqual(m.error, "Not valid")
        let queued = await store.all(ownerId: MockRepository.user.id)
        XCTAssertTrue(queued.isEmpty)
    }

    func testListsKeepOldContentWhenRefreshFails() async {
        let repo = MockRepository(), m = ComplaintListModel(repo: repo, query: .init())
        await m.load()
        XCTAssertEqual(m.items.value?.count, 4)
        await repo.state.set(failure: .offline)
        await m.load()
        XCTAssertEqual(m.items.value?.count, 4)
        let fresh = ComplaintListModel(repo: repo, query: .init())
        await fresh.load()
        XCTAssertNotNil(fresh.items.error)
    }

    func testReopeningNeedsAReason() async {
        let m = ComplaintDetailModel(id: MockRepository.samples[1].id, repo: MockRepository())
        await m.load()
        await m.setStatus(.reopened, note: "  ")
        XCTAssertEqual(m.error, "Say what is still wrong.")
        await m.setStatus(.reopened, note: "Still dark")
        XCTAssertNil(m.error)
    }

    func testMapFiltersAssistantAndNotifications() async {
        let repo = MockRepository()
        let map = MapModel(repo: repo)
        map.resolved = true
        await map.load()
        XCTAssertEqual(map.points.count, 1)
        let chat = AssistantModel(ai: repo, language: .en)
        await chat.send("  ")
        XCTAssertTrue(chat.messages.isEmpty)
        await chat.send("How do I report?")
        XCTAssertEqual(chat.messages.last?.reply?.basis, "SOURCED")
        let notes = NotificationsModel(repo: repo)
        await notes.load()
        XCTAssertEqual(notes.unread, 1)
        await notes.open(notes.items.value![0])
        XCTAssertEqual(notes.unread, 0)
    }

    func testValidationMatchesTheServer() {
        XCTAssertTrue(Validation.password("longenough1"))
        XCTAssertFalse(Validation.password("short1"))
        XCTAssertFalse(Validation.password("nodigitshere"))
        XCTAssertTrue(Validation.email("a@b.co"))
        XCTAssertFalse(Validation.email("a@b"))
    }
}
