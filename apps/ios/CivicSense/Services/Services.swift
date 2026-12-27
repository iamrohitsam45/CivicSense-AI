import AVFoundation
import CivicSenseCore
import CoreLocation
import LocalAuthentication
import Network
import Observation
import Security
import SwiftData
import UIKit
import Vision

// MARK: - Keychain

/// Tokens stay on this device, are unreadable while it is locked, and are never included in backups.
final class KeychainTokenStore: TokenStore, @unchecked Sendable {
    private let base: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.civicsense.session",
        kSecAttrAccount as String: "tokens",
    ]
    func load() -> Tokens? {
        var q = base
        q[kSecReturnData as String] = true
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(Tokens.self, from: data)
    }
    func save(_ tokens: Tokens?) {
        guard let tokens, let data = try? JSONEncoder().encode(tokens) else {
            SecItemDelete(base as CFDictionary)
            return
        }
        let change: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        if SecItemUpdate(base as CFDictionary, change as CFDictionary) == errSecItemNotFound {
            SecItemAdd(base.merging(change) { $1 } as CFDictionary, nil)
        }
    }
}

// MARK: - Offline store

@Model
final class PendingRecord {
    @Attribute(.unique) var id: UUID
    var ownerId: String
    var createdAt: Date
    var payload: Data
    @Attribute(.externalStorage) var photo: Data?
    init(id: UUID, ownerId: String, createdAt: Date, payload: Data, photo: Data?) {
        self.id = id; self.ownerId = ownerId; self.createdAt = createdAt; self.payload = payload; self.photo = photo
    }
}

@ModelActor
actor PendingStore: PendingReportStore {
    static func onDisk() -> PendingReportStore {
        do { return PendingStore(modelContainer: try ModelContainer(for: PendingRecord.self)) } catch {
            // Without a store, reports can still be sent while online.
            assertionFailure("SwiftData could not open: \(error)")
            return MemoryPendingStore()
        }
    }
    func all(ownerId: String) throws -> [PendingReport] {
        let d = FetchDescriptor<PendingRecord>(predicate: #Predicate { $0.ownerId == ownerId }, sortBy: [SortDescriptor(\.createdAt)])
        return try modelContext.fetch(d).compactMap { r in
            var p = try? JSONDecoder().decode(PendingReport.self, from: r.payload)
            p?.jpeg = r.photo
            return p
        }
    }
    func save(_ r: PendingReport) throws {
        var light = r
        light.jpeg = nil
        let data = try JSONEncoder().encode(light)
        if let old = try find(r.id) {
            old.payload = data
            old.photo = r.jpeg
        } else {
            modelContext.insert(PendingRecord(id: r.id, ownerId: r.ownerId, createdAt: r.createdAt, payload: data, photo: r.jpeg))
        }
        try modelContext.save()
    }
    func remove(id: UUID) throws {
        if let old = try find(id) { modelContext.delete(old) }
        try modelContext.save()
    }
    private func find(_ id: UUID) throws -> PendingRecord? {
        try modelContext.fetch(FetchDescriptor<PendingRecord>(predicate: #Predicate { $0.id == id })).first
    }
}

// MARK: - Connectivity

@MainActor
final class Reachability {
    var onChange: ((Bool) -> Void)?
    private let monitor = NWPathMonitor()
    func start() {
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            Task { @MainActor in self?.onChange?(online) }
        }
        monitor.start(queue: DispatchQueue(label: "reachability"))
    }
}

// MARK: - Face ID

/// Optional privacy screen for the app. It protects what is on display; the session itself is protected by the Keychain.
@MainActor @Observable
final class AppLock {
    var enabled: Bool { didSet { UserDefaults.standard.set(enabled, forKey: "appLock") } }
    private(set) var isLocked: Bool
    init() {
        let on = UserDefaults.standard.bool(forKey: "appLock")
        enabled = on
        isLocked = on
    }
    func lockIfEnabled() { if enabled { isLocked = true } }
    func authenticate() async -> Bool {
        let ok = (try? await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: String(localized: "Unlock CivicSense"))) ?? false
        if ok { isLocked = false }
        return ok
    }
    func setEnabled(_ on: Bool) async { if await authenticate() { enabled = on } }
}

// MARK: - Location

@MainActor @Observable
final class LocationService: NSObject, CLLocationManagerDelegate {
    enum Failure: LocalizedError {
        case denied, unavailable
        var errorDescription: String? {
            self == .denied ? String(localized: "Location access is off. Tap the map to choose the place.") : String(localized: "Your location could not be found. Tap the map to choose the place.")
        }
    }
    private let manager = CLLocationManager()
    private var waiting: CheckedContinuation<Coordinate, Error>?
    private(set) var finding = false

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
    }
    func current() async throws -> Coordinate {
        guard waiting == nil else { throw Failure.unavailable }
        finding = true
        defer { finding = false }
        return try await withCheckedThrowingContinuation { k in
            waiting = k
            switch manager.authorizationStatus {
            case .notDetermined: manager.requestWhenInUseAuthorization()
            case .denied, .restricted: finish(.failure(Failure.denied))
            default: manager.requestLocation()
            }
        }
    }
    private func finish(_ r: Result<Coordinate, Error>) {
        waiting?.resume(with: r)
        waiting = nil
    }
    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        let status = m.authorizationStatus
        Task { @MainActor in
            guard self.waiting != nil else { return }
            switch status {
            case .notDetermined: break
            case .denied, .restricted: self.finish(.failure(Failure.denied))
            default: self.manager.requestLocation()
            }
        }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        guard let c = l.last?.coordinate else { return }
        let here = Coordinate(lat: c.latitude, lng: c.longitude)
        Task { @MainActor in self.finish(.success(here)) }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.finish(.failure(Failure.unavailable)) }
    }
}

// MARK: - Photos

struct PhotoCheck: Sendable {
    var faces = 0
    var labels: [String] = []
}

enum PhotoTools {
    /// Redraws at up to 1600 px. That shrinks the upload and leaves location and camera data behind on the phone.
    static func compress(_ image: UIImage, max side: CGFloat = 1600) -> Data? {
        let scale = min(1, side / Swift.max(image.size.width, image.size.height))
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }.jpegData(compressionQuality: 0.75)
    }
    /// Runs entirely on the phone. Faces trigger a privacy warning; scene labels are offered as words the user can add.
    static func check(_ jpeg: Data) async -> PhotoCheck {
        await Task.detached(priority: .userInitiated) {
            let faces = VNDetectFaceRectanglesRequest(), scene = VNClassifyImageRequest()
            let handler = VNImageRequestHandler(data: jpeg)
            // Separately, so a device or simulator that cannot classify still checks for faces.
            try? handler.perform([faces])
            try? handler.perform([scene])
            let labels = (scene.results ?? []).filter { $0.confidence > 0.35 }.prefix(4).map { $0.identifier.replacingOccurrences(of: "_", with: " ") }
            return PhotoCheck(faces: faces.results?.count ?? 0, labels: Array(labels))
        }.value
    }
}
