import Foundation

public protocol AuthRepository: Sendable {
    var hasSession: Bool { get }
    func login(email: String, password: String) async throws -> User
    func register(name: String, email: String, password: String, language: AppLanguage) async throws -> User
    func currentUser() async throws -> User
    func update(name: String?, language: AppLanguage?) async throws -> User
    func logout() async
    func deleteAccount(password: String) async throws
    func exportData() async throws -> Data
    func registerDevice(token: String) async throws
}

public struct ComplaintQuery: Sendable, Equatable {
    public var scope = "mine"
    public var near: Coordinate?
    public var radius = 2000
    public var page = 1
    public var openOnly = false
    public init(scope: String = "mine", near: Coordinate? = nil, page: Int = 1, openOnly: Bool = false) {
        self.scope = scope; self.near = near; self.page = page; self.openOnly = openOnly
    }
}

public protocol ComplaintRepository: Sendable {
    func list(_ q: ComplaintQuery) async throws -> Page<ComplaintSummary>
    func detail(id: String) async throws -> ComplaintDetail
    func uploadPhoto(_ jpeg: Data) async throws -> Photo
    func create(_ c: NewComplaint) async throws -> ComplaintDetail
    func setStatus(id: String, to: ComplaintStatus, note: String?) async throws -> ComplaintDetail
    func comment(id: String, body: String) async throws -> ComplaintDetail
    func toggleSupport(id: String) async throws
    func rate(id: String, rating: Int, comment: String?) async throws -> ComplaintDetail
    func mapPoints(near: Coordinate?, category: IssueCategory?, resolved: Bool?) async throws -> [MapPoint]
    func stats() async throws -> ContributionStats
}

public protocol AIRepository: Sendable {
    func analyze(jpeg: Data, hint: String, at: Coordinate, language: AppLanguage) async throws -> AnalysisJob
    func job(id: String) async throws -> AnalysisJob
    func analyze(text: String, language: AppLanguage) async throws -> TextAnalysis
    func duplicates(at: Coordinate, category: IssueCategory, text: String) async throws -> [DuplicateCandidate]
    func chat(message: String, language: AppLanguage, history: [ChatTurn]) async throws -> ChatReply
}

public protocol NotificationRepository: Sendable {
    func list() async throws -> [AppNotification]
    func markRead(id: String) async throws
}

/// The one implementation that talks to the server.
public struct LiveRepository: AuthRepository, ComplaintRepository, AIRepository, NotificationRepository {
    let api: APIClient
    public init(api: APIClient) { self.api = api }

    // Auth
    public var hasSession: Bool { api.hasSession }
    private func adopt(_ r: AuthResult) async throws -> User {
        guard let refresh = r.refreshToken else { throw APIError.badResponse }
        await api.store(Tokens(access: r.accessToken, refresh: refresh))
        return r.user
    }
    public func login(email: String, password: String) async throws -> User {
        try await adopt(api.send("POST", "auth/login", body: ["email": email, "password": password]))
    }
    public func register(name: String, email: String, password: String, language: AppLanguage) async throws -> User {
        try await adopt(api.send("POST", "auth/register", body: ["name": name, "email": email, "password": password, "language": language.rawValue]))
    }
    public func currentUser() async throws -> User { try await api.get("users/me") }
    public func update(name: String?, language: AppLanguage?) async throws -> User {
        var body: [String: String] = [:]
        body["name"] = name
        body["language"] = language?.rawValue
        return try await api.send("PATCH", "users/me", body: body)
    }
    public func logout() async {
        let _: [String: Bool]? = try? await api.send("POST", "auth/logout", body: Empty())
        await api.store(nil)
    }
    public func deleteAccount(password: String) async throws {
        let _: [String: Bool] = try await api.send("DELETE", "users/me", body: ["password": password])
        await api.store(nil)
    }
    public func exportData() async throws -> Data { try await api.raw("users/me/export") }
    public func registerDevice(token: String) async throws {
        let _: [String: Bool] = try await api.send("POST", "users/me/devices", body: ["platform": "ios", "token": token])
    }

    // Complaints
    public func list(_ q: ComplaintQuery) async throws -> Page<ComplaintSummary> {
        var query = ["scope": q.scope, "page": String(q.page), "limit": "20"]
        if let n = q.near { query["lat"] = String(n.lat); query["lng"] = String(n.lng); query["radius"] = String(q.radius) }
        if q.openOnly { query["status"] = "SUBMITTED,UNDER_REVIEW,VERIFIED,ASSIGNED,IN_PROGRESS,RESOLUTION_SUBMITTED,REOPENED,ESCALATED" }
        return try await api.page("complaints", query: query)
    }
    public func detail(id: String) async throws -> ComplaintDetail { try await api.get("complaints/\(id)") }
    public func uploadPhoto(_ jpeg: Data) async throws -> Photo { try await api.upload("uploads", jpeg: jpeg) }
    public func create(_ c: NewComplaint) async throws -> ComplaintDetail { try await api.send("POST", "complaints", body: c) }
    public func setStatus(id: String, to: ComplaintStatus, note: String?) async throws -> ComplaintDetail {
        var body = ["status": to.rawValue]
        body["note"] = note
        return try await api.send("PATCH", "complaints/\(id)/status", body: body)
    }
    public func comment(id: String, body: String) async throws -> ComplaintDetail { try await api.send("POST", "complaints/\(id)/comments", body: ["body": body]) }
    public func toggleSupport(id: String) async throws {
        struct Reply: Decodable { let supported: Bool }
        let _: Reply = try await api.send("POST", "complaints/\(id)/support", body: Empty())
    }
    public func rate(id: String, rating: Int, comment: String?) async throws -> ComplaintDetail {
        struct Body: Encodable { let rating: Int; let comment: String? }
        return try await api.send("POST", "complaints/\(id)/feedback", body: Body(rating: rating, comment: comment))
    }
    public func mapPoints(near: Coordinate?, category: IssueCategory?, resolved: Bool?) async throws -> [MapPoint] {
        var q = ["limit": "500"]
        if let near { q["lat"] = String(near.lat); q["lng"] = String(near.lng); q["radius"] = "8000" }
        q["category"] = category?.rawValue
        q["resolved"] = resolved.map(String.init)
        return try await api.get("map/complaints", query: q)
    }
    public func stats() async throws -> ContributionStats { try await api.get("users/me/stats") }

    // AI
    public func analyze(jpeg: Data, hint: String, at: Coordinate, language: AppLanguage) async throws -> AnalysisJob {
        var f = ["lat": String(at.lat), "lng": String(at.lng), "language": language.rawValue]
        if !hint.isEmpty { f["hint"] = hint }
        return try await api.upload("ai/analyze-image", jpeg: jpeg, fields: f)
    }
    public func job(id: String) async throws -> AnalysisJob { try await api.get("ai/jobs/\(id)") }
    public func analyze(text: String, language: AppLanguage) async throws -> TextAnalysis {
        try await api.send("POST", "ai/analyze-text", body: ["text": text, "language": language.rawValue])
    }
    public func duplicates(at: Coordinate, category: IssueCategory, text: String) async throws -> [DuplicateCandidate] {
        struct Body: Encodable { let lat: Double; let lng: Double; let category: IssueCategory; let text: String }
        return try await api.send("POST", "ai/detect-duplicates", body: Body(lat: at.lat, lng: at.lng, category: category, text: text))
    }
    public func chat(message: String, language: AppLanguage, history: [ChatTurn]) async throws -> ChatReply {
        struct Body: Encodable { let message: String; let language: AppLanguage; let history: [ChatTurn] }
        return try await api.send("POST", "ai/chat", body: Body(message: message, language: language, history: history))
    }

    // Notifications
    public func list() async throws -> [AppNotification] { try await api.get("notifications", query: ["limit": "50"]) }
    public func markRead(id: String) async throws { let _: AppNotification = try await api.send("PATCH", "notifications/\(id)/read", body: Empty()) }
}
