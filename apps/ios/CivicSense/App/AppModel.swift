import CivicSenseCore
import Observation
import SwiftData
import SwiftUI
import UserNotifications

enum AppTab: Hashable { case home, explore, report, activity, profile }
enum Appearance: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }
    var scheme: ColorScheme? { self == .system ? nil : self == .light ? .light : .dark }
    var title: LocalizedStringKey { self == .system ? "Match device" : self == .light ? "Light" : "Dark" }
}

/// Builds the object graph once. Screens receive protocols, so previews and UI tests swap in the mock.
@MainActor @Observable
final class AppModel {
    let session: SessionModel
    let complaints: ComplaintRepository
    let ai: AIRepository
    let notifications: NotificationsModel
    let sync: SyncEngine
    let lock: AppLock
    let isMock: Bool
    private let api: APIClient?
    private let reachability = Reachability()

    var tab: AppTab = .home
    var activityPath: [String] = []
    var pending: [PendingReport] = []
    var isOnline = true
    var alert: String?
    /// Bumped after something changes on the server so visible lists reload.
    var revision = 0

    var largerText: Bool { didSet { UserDefaults.standard.set(largerText, forKey: "largerText") } }
    var appearance: Appearance { didSet { UserDefaults.standard.set(appearance.rawValue, forKey: "appearance") } }
    /// Screens switch at once through the environment locale. Messages built in code follow after the next launch.
    var language: AppLanguage {
        didSet {
            UserDefaults.standard.set(language.rawValue, forKey: "language")
            UserDefaults.standard.set([language.rawValue], forKey: "AppleLanguages")
        }
    }
    var locale: Locale { language.speechLocale }

    init(auth: AuthRepository, complaints: ComplaintRepository, ai: AIRepository, notifications: NotificationRepository, store: PendingReportStore, api: APIClient?, isMock: Bool) {
        session = SessionModel(auth: auth)
        self.complaints = complaints
        self.ai = ai
        self.notifications = NotificationsModel(repo: notifications)
        sync = SyncEngine(store: store, complaints: complaints)
        lock = AppLock()
        self.api = api
        self.isMock = isMock
        let d = UserDefaults.standard
        largerText = d.bool(forKey: "largerText")
        appearance = Appearance(rawValue: d.string(forKey: "appearance") ?? "") ?? .system
        language = AppLanguage(rawValue: d.string(forKey: "language") ?? Locale.current.language.languageCode?.identifier ?? "") ?? .en
    }

    static func launch() -> AppModel {
        if ProcessInfo.processInfo.arguments.contains("-mock") { return mock() }
        let api = APIClient(baseURL: AppConfig.apiBaseURL, tokens: KeychainTokenStore())
        let live = LiveRepository(api: api)
        return AppModel(auth: live, complaints: live, ai: live, notifications: live, store: PendingStore.onDisk(), api: api, isMock: false)
    }
    static func mock(signedIn: Bool = false) -> AppModel {
        let m = MockRepository(signedIn: signedIn)
        return AppModel(auth: m, complaints: m, ai: m, notifications: m, store: MemoryPendingStore(), api: nil, isMock: true)
    }

    func imageURL(_ p: Photo) -> URL? { api?.resolve(p.url) }

    func start() async {
        AppDelegate.shared?.app = self
        let session = session
        await api?.setSignedOutHandler { Task { @MainActor in session.expired() } }
        reachability.onChange = { [weak self] online in
            guard let self else { return }
            let returned = online && !self.isOnline
            self.isOnline = online
            if returned { Task { await self.syncNow() } }
        }
        reachability.start()
        await session.restore()
    }

    func phaseChanged(_ p: ScenePhase) {
        if p == .background { lock.lockIfEnabled() }
        guard p == .active, session.user != nil else { return }
        Task {
            await syncNow()
            await notifications.load()
        }
    }

    /// Sends whatever was written offline. Safe to call at any time.
    func syncNow() async {
        guard let owner = session.user?.id else { return }
        let r = await sync.sync(ownerId: owner)
        pending = await sync.pending(ownerId: owner)
        if !r.sent.isEmpty { revision += 1 }
    }
    func discard(_ r: PendingReport) async {
        try? await sync.discard(id: r.id)
        await syncNow()
    }

    func open(_ url: URL) {
        switch DeepLink(url: url, webHost: AppConfig.webHost) {
        case let .complaint(id): show(complaint: id)
        case .report: tab = .report
        case .activity: tab = .activity
        case nil: break
        }
    }
    func show(complaint id: String) {
        tab = .activity
        activityPath = [id]
    }

    func enablePush() async {
        let ok = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])) ?? false
        if ok { UIApplication.shared.registerForRemoteNotifications() } else { alert = String(localized: "Turn on notifications for CivicSense in the Settings app.") }
    }
}

enum AppConfig {
    static let apiBaseURL: URL = {
        guard let s = Bundle.main.object(forInfoDictionaryKey: "APIBaseURL") as? String, let u = URL(string: s), u.host != nil else {
            fatalError("Set API_BASE_URL in Config/Debug.xcconfig or Config/Release.xcconfig")
        }
        return u
    }()
    static let webHost = Bundle.main.object(forInfoDictionaryKey: "WebHost") as? String
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    @MainActor static weak var shared: AppDelegate?
    @MainActor weak var app: AppModel?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        Self.shared = self
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        let hex = token.map { String(format: "%02x", $0) }.joined()
        Task { @MainActor in await app?.session.registerDevice(token: hex) }
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // Expected without a push entitlement. In-app notifications still work.
        print("Push registration failed: \(error.localizedDescription)")
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .sound] }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard let id = response.notification.request.content.userInfo["complaintId"] as? String,
              let url = URL(string: "civicsense://complaint/\(id)") else { return }
        await MainActor.run { app?.open(url) }
    }
}
