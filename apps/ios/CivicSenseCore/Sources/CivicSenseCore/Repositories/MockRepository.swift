import Foundation

/// Canned data for previews, UI tests and unit tests. Set `failure` to see error and offline states.
public actor MockState {
    public var failure: APIError?
    public var created: [NewComplaint] = []
    public var uploads = 0
    public func set(failure: APIError?) { self.failure = failure }
    func check() throws { if let failure { throw failure } }
    func add(_ c: NewComplaint) { if !created.contains(where: { $0.clientRequestId == c.clientRequestId }) { created.append(c) } }
    func upload() { uploads += 1 }
}

public struct MockRepository: AuthRepository, ComplaintRepository, AIRepository, NotificationRepository {
    public let state = MockState()
    public let hasSession: Bool
    public init(signedIn: Bool = false) { hasSession = signedIn }

    public static let user = User(id: "64b000000000000000000001", name: "Asha Demo", email: "asha@demo.civicsense.example", role: .citizen, language: .en)
    static func summary(_ i: Int, _ title: String, _ c: IssueCategory, _ s: ComplaintStatus, _ sev: Severity) -> ComplaintSummary {
        ComplaintSummary(
            id: String(format: "64b0000000000000000001%02d", i), ticket: String(format: "CS-2026-%06d", i), title: title, description: "\(title). Reported in demo mode.",
            category: c, severity: sev, status: s, location: Place(lat: 12.969 + Double(i) * 0.004, lng: 77.535 + Double(i) * 0.005, approximate: false, address: "Sample address, Bengaluru"),
            ward: NamedRef(id: "w", name: "Vijayanagar (sample)"), supportCount: i * 2, photo: nil, isDemo: true, createdAt: Date(timeIntervalSince1970: 1_798_000_000 - Double(i) * 86_400), distanceMeters: i * 120)
    }
    public static let samples = [
        summary(1, "Deep pothole near the bus stop", .roadDamage, .inProgress, .high), summary(2, "Three streetlights not working", .streetlight, .resolved, .medium),
        summary(3, "Garbage piling up at the corner", .garbage, .underReview, .medium), summary(4, "Blocked drain overflowing", .drainage, .submitted, .critical),
    ]
    static func detail(_ s: ComplaintSummary, supported: Bool = false) -> ComplaintDetail {
        let steps: [ComplaintStatus] = [.submitted, .underReview, .verified, .assigned, .inProgress, .resolutionSubmitted, .resolved]
        let shown = steps.prefix((steps.firstIndex(of: s.status) ?? 0) + 1)
        return ComplaintDetail(
            id: s.id, ticket: s.ticket, title: s.title, description: s.description, category: s.category, severity: s.severity, status: s.status, location: s.location, ward: s.ward,
            department: NamedRef(id: "d", name: "Road Maintenance"), supportCount: s.supportCount, isDemo: true, createdAt: s.createdAt, photos: [],
            timeline: shown.enumerated().map { TimelineEntry(id: "t\($0.offset)", to: $0.element, note: nil, actorRole: $0.offset == 0 ? "CITIZEN" : "ADMIN", at: s.createdAt.addingTimeInterval(Double($0.offset) * 7200)) },
            comments: [], evidence: [], viewer: ViewerRights(isOwner: true, hasSupported: supported, allowedTransitions: s.status == .resolved ? [.closed, .reopened] : [], canGiveFeedback: s.status == .resolved))
    }
    private func find(_ id: String) throws -> ComplaintSummary {
        guard let s = Self.samples.first(where: { $0.id == id }) else { throw APIError.server(status: 404, code: "NOT_FOUND", message: "Complaint not found") }
        return s
    }

    public func login(email: String, password: String) async throws -> User {
        try await state.check()
        if password == "wrong" { throw APIError.server(status: 401, code: "INVALID_CREDENTIALS", message: "Email or password is incorrect") }
        return Self.user
    }
    public func register(name: String, email: String, password: String, language: AppLanguage) async throws -> User {
        try await state.check()
        return User(id: Self.user.id, name: name, email: email, role: .citizen, language: language)
    }
    public func currentUser() async throws -> User { try await state.check(); return Self.user }
    public func update(name: String?, language: AppLanguage?) async throws -> User {
        try await state.check()
        var u = Self.user
        if let name { u.name = name }
        if let language { u.language = language }
        return u
    }
    public func logout() async {}
    public func deleteAccount(password: String) async throws { try await state.check() }
    public func exportData() async throws -> Data { Data("{}".utf8) }
    public func registerDevice(token: String) async throws {}

    public func list(_ q: ComplaintQuery) async throws -> Page<ComplaintSummary> { try await state.check(); return Page(items: Self.samples, page: 1, totalPages: 1) }
    public func detail(id: String) async throws -> ComplaintDetail { try await state.check(); return Self.detail(try find(id)) }
    public func uploadPhoto(_ jpeg: Data) async throws -> Photo { try await state.check(); await state.upload(); return Photo(id: "64b000000000000000000099", url: "/x") }
    public func create(_ c: NewComplaint) async throws -> ComplaintDetail { try await state.check(); await state.add(c); return Self.detail(Self.samples[3]) }
    public func setStatus(id: String, to: ComplaintStatus, note: String?) async throws -> ComplaintDetail { try await state.check(); return Self.detail(try find(id)) }
    public func comment(id: String, body: String) async throws -> ComplaintDetail { try await state.check(); return Self.detail(try find(id)) }
    public func toggleSupport(id: String) async throws { try await state.check() }
    public func rate(id: String, rating: Int, comment: String?) async throws -> ComplaintDetail { try await state.check(); return Self.detail(try find(id)) }
    public func mapPoints(near: Coordinate?, category: IssueCategory?, resolved: Bool?) async throws -> [MapPoint] {
        try await state.check()
        return Self.samples.filter { (category == nil || $0.category == category) && (resolved == nil || $0.status.isResolved == resolved) }
            .map { MapPoint(id: $0.id, ticket: $0.ticket, title: $0.title, category: $0.category, severity: $0.severity, status: $0.status, resolved: $0.status.isResolved, lat: $0.location.lat, lng: $0.location.lng) }
    }
    public func stats() async throws -> ContributionStats { ContributionStats(reported: 4, resolved: 1, open: 3, supportGiven: 6, supportReceived: 20) }

    static let draft = AIDraft(category: .roadDamage, title: "Pothole reported by citizen", description: "Citizen's description: deep pothole near the bus stop", severity: .high, confidence: 0.72, requiresHumanReview: true)
    public func analyze(jpeg: Data, hint: String, at: Coordinate, language: AppLanguage) async throws -> AnalysisJob {
        try await state.check()
        return AnalysisJob(id: "job", status: .queued, simulated: true, photo: nil, result: nil, duplicates: nil, notice: nil, error: nil)
    }
    public func job(id: String) async throws -> AnalysisJob {
        try await state.check()
        return AnalysisJob(id: id, status: .completed, simulated: true, photo: Photo(id: "64b000000000000000000088", url: "/x"), result: Self.draft, duplicates: [], notice: "Simulated result.", error: nil)
    }
    public func analyze(text: String, language: AppLanguage) async throws -> TextAnalysis { try await state.check(); return TextAnalysis(result: Self.draft, simulated: true, notice: "Simulated result.") }
    public func duplicates(at: Coordinate, category: IssueCategory, text: String) async throws -> [DuplicateCandidate] {
        [DuplicateCandidate(complaint: Self.samples[0], score: 0.81, distanceMeters: 40)]
    }
    public func chat(message: String, language: AppLanguage, history: [ChatTurn]) async throws -> ChatReply {
        try await state.check()
        return ChatReply(answer: "Open Report, add a photo or describe the problem, then confirm the location.", basis: "SOURCED", sources: [ChatSource(title: "How to report a civic issue", url: nil)], simulated: true)
    }
    public func list() async throws -> [AppNotification] {
        try await state.check()
        return [AppNotification(id: "n1", title: "CS-2026-000001: In progress", body: "Deep pothole near the bus stop", complaintId: Self.samples[0].id, read: false, createdAt: Date(timeIntervalSince1970: 1_798_000_000))]
    }
    public func markRead(id: String) async throws {}
}
