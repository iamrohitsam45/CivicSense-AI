import Foundation

/// A finished report waiting to be sent. Its id doubles as the server's idempotency key, so a retry after a lost
/// response can never file the same report twice.
public struct PendingReport: Codable, Equatable, Sendable, Identifiable {
    public let id: UUID
    /// Reports belong to the account that wrote them and are never sent from another one.
    public let ownerId: String
    public var report: NewComplaint
    public var jpeg: Data?
    public let createdAt: Date
    /// Set when the server refused the report for a reason only the user can fix.
    public var failure: String?
    public init(ownerId: String, report: NewComplaint, jpeg: Data?, createdAt: Date = .now, failure: String? = nil) {
        id = report.clientRequestId
        self.ownerId = ownerId; self.report = report; self.jpeg = jpeg; self.createdAt = createdAt; self.failure = failure
    }
}

public protocol PendingReportStore: Sendable {
    func all(ownerId: String) async throws -> [PendingReport]
    func save(_ r: PendingReport) async throws
    func remove(id: UUID) async throws
}

public actor MemoryPendingStore: PendingReportStore {
    private var items: [UUID: PendingReport] = [:]
    public init() {}
    public func all(ownerId: String) -> [PendingReport] { items.values.filter { $0.ownerId == ownerId }.sorted { $0.createdAt < $1.createdAt } }
    public func save(_ r: PendingReport) { items[r.id] = r }
    public func remove(id: UUID) { items[id] = nil }
}

public struct SyncResult: Equatable, Sendable {
    public var sent: [String] = []
    public var failed = 0
    public var waiting = 0
}

public actor SyncEngine {
    private let store: PendingReportStore
    private let complaints: ComplaintRepository
    private var running: Task<SyncResult, Never>?
    public init(store: PendingReportStore, complaints: ComplaintRepository) { self.store = store; self.complaints = complaints }

    public func pending(ownerId: String) async -> [PendingReport] { (try? await store.all(ownerId: ownerId)) ?? [] }
    public func enqueue(_ r: PendingReport) async throws { try await store.save(r) }
    public func discard(id: UUID) async throws { try await store.remove(id: id) }

    /// Safe to call often (launch, foreground, connection restored): overlapping calls join the run in progress.
    public func sync(ownerId: String) async -> SyncResult {
        if let running { return await running.value }
        let task = Task { await run(ownerId: ownerId) }
        running = task
        defer { running = nil }
        return await task.value
    }

    private func run(ownerId: String) async -> SyncResult {
        var result = SyncResult()
        let items = await pending(ownerId: ownerId).filter { $0.failure == nil }
        for (i, var item) in items.enumerated() {
            do {
                let ticket = try await send(&item)
                try? await store.remove(id: item.id)
                result.sent.append(ticket)
            } catch let e as APIError where !e.isTemporary && e != .signedOut {
                item.failure = e.localizedDescription
                try? await store.save(item)
                result.failed += 1
            } catch {
                // Offline, server trouble or signed out: the rest would fail the same way, so stop and keep them.
                result.waiting = items.count - i
                break
            }
        }
        return result
    }

    private func send(_ item: inout PendingReport) async throws -> String {
        if let jpeg = item.jpeg, item.report.photoIds.isEmpty {
            item.report.photoIds = [try await complaints.uploadPhoto(jpeg).id]
            // Remember the upload, so a failure in the next step does not upload the photo again.
            try? await store.save(item)
        }
        do {
            return try await complaints.create(item.report).ticket
        } catch APIError.server(404, _, _) where item.jpeg != nil && !item.report.photoIds.isEmpty {
            // Unattached uploads are cleaned up after a day. Upload again if this one waited longer.
            item.report.photoIds = [try await complaints.uploadPhoto(item.jpeg!).id]
            try? await store.save(item)
            return try await complaints.create(item.report).ticket
        }
    }
}
