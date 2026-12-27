import Foundation
import Observation

public enum Loadable<T: Sendable>: Sendable {
    case idle, loading, loaded(T), failed(String)
    public var value: T? { if case let .loaded(v) = self { v } else { nil } }
    public var error: String? { if case let .failed(e) = self { e } else { nil } }
}
func message(_ e: Error) -> String { (e as? LocalizedError)?.errorDescription ?? e.localizedDescription }

public enum Validation {
    public static func email(_ s: String) -> Bool { s.range(of: #"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$"#, options: .regularExpression) != nil }
    /// The same rule the server applies.
    public static func password(_ s: String) -> Bool { (10 ... 128).contains(s.count) && s.contains(where: \.isLetter) && s.contains(where: \.isNumber) }
}

@MainActor @Observable
public final class SessionModel {
    public enum State: Equatable { case restoring, signedOut, signedIn(User) }
    public private(set) var state: State = .restoring
    public private(set) var busy = false
    public var error: String?
    private let auth: AuthRepository
    private let cache: UserDefaults
    private static let key = "session.user"

    public init(auth: AuthRepository, cache: UserDefaults = .standard) { self.auth = auth; self.cache = cache }
    public var user: User? { if case let .signedIn(u) = state { u } else { nil } }

    /// Opens straight into the app when offline, using the last known profile.
    public func restore() async {
        guard auth.hasSession else { return finish(nil) }
        do { finish(try await auth.currentUser()) } catch APIError.signedOut { finish(nil) } catch {
            let saved = cache.data(forKey: Self.key).flatMap { try? JSONDecoder().decode(User.self, from: $0) }
            finish(saved)
            if saved == nil { self.error = message(error) }
        }
    }
    public func login(email: String, password: String) async {
        await run { try await self.auth.login(email: email.trimmingCharacters(in: .whitespaces), password: password) }
    }
    public func register(name: String, email: String, password: String, language: AppLanguage) async {
        await run { try await self.auth.register(name: name, email: email.trimmingCharacters(in: .whitespaces), password: password, language: language) }
    }
    public func update(name: String? = nil, language: AppLanguage? = nil) async {
        await run { try await self.auth.update(name: name, language: language) }
    }
    public func logout() async { await auth.logout(); finish(nil) }
    public func deleteAccount(password: String) async -> Bool {
        do { try await auth.deleteAccount(password: password); finish(nil); return true } catch { self.error = message(error); return false }
    }
    public func exportData() async -> Data? { do { return try await auth.exportData() } catch { self.error = message(error); return nil } }
    public func registerDevice(token: String) async { try? await auth.registerDevice(token: token) }
    /// Called when the server ends the session.
    public func expired() { finish(nil); error = APIError.signedOut.errorDescription }

    private func run(_ f: @escaping () async throws -> User) async {
        busy = true; error = nil
        defer { busy = false }
        do { finish(try await f()) } catch APIError.signedOut { expired() } catch { self.error = message(error) }
    }
    private func finish(_ u: User?) {
        if let u { cache.set(try? JSONEncoder().encode(u), forKey: Self.key); state = .signedIn(u) } else { cache.removeObject(forKey: Self.key); state = .signedOut }
    }
}

@MainActor @Observable
public final class ReportViewModel {
    public enum Step: Int, CaseIterable { case describe, place, review }
    public enum Outcome: Equatable { case sent(id: String, ticket: String), queued }
    public var step: Step = .describe
    public var jpeg: Data?
    public var text = ""
    public var usedVoice = false
    public var language: AppLanguage
    public var place: Coordinate?
    public var address = ""
    public var draft = AIDraft(category: .other, title: "", description: "", severity: .medium, confidence: 0, requiresHumanReview: true)
    public var sharePhoto = false
    public private(set) var duplicates: [DuplicateCandidate] = []
    public private(set) var simulated = false
    public private(set) var notice: String?
    public private(set) var busy = false
    public private(set) var outcome: Outcome?
    public var error: String?

    private var analysisId: String?
    private var photoId: String?
    private var requestId = UUID()
    private let ownerId: String
    private let ai: AIRepository
    private let complaints: ComplaintRepository
    private let sync: SyncEngine
    private let pollEvery: Duration
    private let maxPolls: Int

    public init(user: User, ai: AIRepository, complaints: ComplaintRepository, sync: SyncEngine, pollEvery: Duration = .milliseconds(700), maxPolls: Int = 80) {
        ownerId = user.id; language = user.language
        self.ai = ai; self.complaints = complaints; self.sync = sync; self.pollEvery = pollEvery; self.maxPolls = maxPolls
    }

    public var canDescribe: Bool { jpeg != nil || text.trimmingCharacters(in: .whitespacesAndNewlines).count >= 5 }
    public var canSend: Bool {
        place != nil && (5 ... 140).contains(draft.title.trimmingCharacters(in: .whitespacesAndNewlines).count)
            && (10 ... 4000).contains(draft.description.trimmingCharacters(in: .whitespacesAndNewlines).count)
    }

    public func analyze() async {
        guard let place, !busy else { return }
        busy = true; error = nil
        defer { busy = false }
        let hint = text.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            if let jpeg {
                var job = try await ai.analyze(jpeg: jpeg, hint: hint, at: place, language: language)
                var polls = 0
                while job.status == .queued || job.status == .processing {
                    polls += 1
                    guard polls <= maxPolls else { throw APIError.badResponse }
                    try await Task.sleep(for: pollEvery)
                    job = try await ai.job(id: job.id)
                }
                guard let r = job.result else { throw APIError.badResponse }
                apply(r, simulated: job.simulated, notice: job.notice, duplicates: job.duplicates ?? [])
                analysisId = job.id
                photoId = job.photo?.id
            } else {
                let r = try await ai.analyze(text: hint, language: language)
                let d = (try? await ai.duplicates(at: place, category: r.result.category, text: hint)) ?? []
                apply(r.result, simulated: r.simulated, notice: r.notice, duplicates: d)
            }
        } catch is CancellationError { return } catch {
            // The report matters more than the draft: carry on by hand, online or not.
            analysisId = nil
            photoId = nil
            draft = AIDraft(category: .other, title: "", description: hint, severity: .medium, confidence: 0, requiresHumanReview: true)
            duplicates = []
            simulated = false
            notice = localized("No AI draft right now. Fill in the details and send it; it will be queued if you are offline.")
        }
        step = .review
    }
    private func apply(_ r: AIDraft, simulated: Bool, notice: String?, duplicates: [DuplicateCandidate]) {
        draft = r; self.simulated = simulated; self.notice = notice; self.duplicates = duplicates
    }

    public func send() async {
        guard canSend, let place, !busy else { return }
        busy = true; error = nil
        defer { busy = false }
        let report = NewComplaint(
            title: draft.title.trimmingCharacters(in: .whitespacesAndNewlines), description: draft.description.trimmingCharacters(in: .whitespacesAndNewlines),
            category: draft.category, severity: draft.severity, lat: place.lat, lng: place.lng, address: address.isEmpty ? nil : address,
            photoIds: photoId.map { [$0] } ?? [], analysisId: analysisId, photosPublic: sharePhoto, channel: usedVoice ? "VOICE" : "IOS", clientRequestId: requestId)
        do {
            var r = report
            if r.photoIds.isEmpty, let jpeg {
                r.photoIds = [try await complaints.uploadPhoto(jpeg).id]
                photoId = r.photoIds.first
            }
            let c = try await complaints.create(r)
            outcome = .sent(id: c.id, ticket: c.ticket)
        } catch let e as APIError where e.isTemporary || e == .signedOut {
            var queued = report
            queued.photoIds = photoId.map { [$0] } ?? []
            do {
                try await sync.enqueue(PendingReport(ownerId: ownerId, report: queued, jpeg: jpeg))
                outcome = .queued
            } catch { self.error = message(error) }
        } catch { self.error = message(error) }
    }

    public func reset() {
        step = .describe; jpeg = nil; text = ""; usedVoice = false; place = nil; address = ""; sharePhoto = false
        draft = AIDraft(category: .other, title: "", description: "", severity: .medium, confidence: 0, requiresHumanReview: true)
        duplicates = []; simulated = false; notice = nil; outcome = nil; error = nil; analysisId = nil; photoId = nil; requestId = UUID()
    }
}

@MainActor @Observable
public final class ComplaintListModel {
    public private(set) var items: Loadable<[ComplaintSummary]> = .idle
    public private(set) var loadingMore = false
    private var page = 1
    private var more = false
    private var query: ComplaintQuery
    private let repo: ComplaintRepository
    public init(repo: ComplaintRepository, query: ComplaintQuery) { self.repo = repo; self.query = query }

    public func load(near: Coordinate? = nil) async {
        if let near { query.near = near }
        if items.value == nil { items = .loading }
        do {
            query.page = 1
            let p = try await repo.list(query)
            page = 1; more = p.hasMore
            items = .loaded(p.items)
        } catch is CancellationError {} catch { if items.value == nil { items = .failed(message(error)) } }
    }
    public func loadMoreIfNeeded(after item: ComplaintSummary) async {
        guard more, !loadingMore, let current = items.value, item.id == current.last?.id else { return }
        loadingMore = true
        defer { loadingMore = false }
        query.page = page + 1
        guard let p = try? await repo.list(query) else { return }
        page += 1; more = p.hasMore
        let known = Set(current.map(\.id))
        items = .loaded(current + p.items.filter { !known.contains($0.id) })
    }
}

@MainActor @Observable
public final class ComplaintDetailModel {
    public private(set) var detail: Loadable<ComplaintDetail> = .idle
    public private(set) var busy = false
    public var error: String?
    public let id: String
    private let repo: ComplaintRepository
    public init(id: String, repo: ComplaintRepository) { self.id = id; self.repo = repo }

    public func load() async {
        if detail.value == nil { detail = .loading }
        do { detail = .loaded(try await repo.detail(id: id)) } catch is CancellationError {} catch {
            if detail.value == nil { detail = .failed(message(error)) } else { self.error = message(error) }
        }
    }
    public func setStatus(_ s: ComplaintStatus, note: String? = nil) async {
        if s.needsReason, (note ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            error = localized("Say what is still wrong.")
            return
        }
        await run { try await self.repo.setStatus(id: self.id, to: s, note: note) }
    }
    public func comment(_ body: String) async -> Bool { await run { try await self.repo.comment(id: self.id, body: body) } }
    public func rate(_ n: Int, comment: String?) async { await run { try await self.repo.rate(id: self.id, rating: n, comment: comment) } }
    public func toggleSupport() async { await run { try await self.repo.toggleSupport(id: self.id); return try await self.repo.detail(id: self.id) } }

    @discardableResult
    private func run(_ f: @escaping () async throws -> ComplaintDetail) async -> Bool {
        guard !busy else { return false }
        busy = true; error = nil
        defer { busy = false }
        do { detail = .loaded(try await f()); return true } catch { self.error = message(error); return false }
    }
}

@MainActor @Observable
public final class MapModel {
    public private(set) var points: [MapPoint] = []
    public private(set) var loading = false
    public var error: String?
    public var category: IssueCategory?
    public var resolved: Bool?
    private let repo: ComplaintRepository
    public init(repo: ComplaintRepository) { self.repo = repo }
    public func load() async {
        loading = true; error = nil
        defer { loading = false }
        do { points = try await repo.mapPoints(near: nil, category: category, resolved: resolved) } catch is CancellationError {} catch { self.error = message(error) }
    }
}

@MainActor @Observable
public final class AssistantModel {
    public struct Message: Identifiable, Sendable { public let id = UUID(); public let fromUser: Bool; public let text: String; public let reply: ChatReply? }
    public private(set) var messages: [Message] = []
    public private(set) var busy = false
    public var language: AppLanguage
    private let ai: AIRepository
    public init(ai: AIRepository, language: AppLanguage) { self.ai = ai; self.language = language }
    public func send(_ text: String) async {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty, !busy else { return }
        let history = messages.suffix(6).map { ChatTurn(role: $0.fromUser ? "user" : "assistant", content: $0.text) }
        messages.append(.init(fromUser: true, text: q, reply: nil))
        busy = true
        defer { busy = false }
        do {
            let r = try await ai.chat(message: q, language: language, history: history)
            messages.append(.init(fromUser: false, text: r.answer, reply: r))
        } catch { messages.append(.init(fromUser: false, text: message(error), reply: nil)) }
    }
}

@MainActor @Observable
public final class NotificationsModel {
    public private(set) var items: Loadable<[AppNotification]> = .idle
    public var unread: Int { items.value?.filter { !$0.read }.count ?? 0 }
    private let repo: NotificationRepository
    public init(repo: NotificationRepository) { self.repo = repo }
    public func load() async {
        do { items = .loaded(try await repo.list()) } catch is CancellationError {} catch { if items.value == nil { items = .failed(message(error)) } }
    }
    public func open(_ n: AppNotification) async {
        guard !n.read, var list = items.value, let i = list.firstIndex(where: { $0.id == n.id }) else { return }
        list[i].read = true
        items = .loaded(list)
        try? await repo.markRead(id: n.id)
    }
}
