import CivicSenseCore
import SwiftData
import SwiftUI

@main
struct CivicSenseApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var app = AppModel.launch()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .environment(app.session)
                .environment(app.lock)
                .environment(\.locale, app.locale)
                .dynamicTypeSize(app.largerText ? DynamicTypeSize.accessibility1 ... DynamicTypeSize.accessibility5 : DynamicTypeSize.xSmall ... DynamicTypeSize.accessibility5)
                .preferredColorScheme(app.appearance.scheme)
                .tint(.brand)
                .onOpenURL { app.open($0) }
                .task { await app.start() }
                .onChange(of: phase) { _, new in app.phaseChanged(new) }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(SessionModel.self) private var session
    @Environment(AppLock.self) private var lock
    @AppStorage("onboarded") private var onboarded = false

    var body: some View {
        ZStack {
            switch session.state {
            case .restoring: SplashView()
            case .signedOut: if onboarded { AuthView() } else { OnboardingView { onboarded = true } }
            case let .signedIn(user): MainTabs(user: user).id(user.id)
            }
            if lock.isLocked, session.user != nil { LockView() }
        }
        .animation(.default, value: session.user?.id)
        .alert("Something went wrong", isPresented: Binding(get: { app.alert != nil }, set: { if !$0 { app.alert = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(app.alert ?? "") }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var app
    let user: User
    var body: some View {
        @Bindable var app = app
        TabView(selection: $app.tab) {
            HomeView(user: user).tabItem { Label("Home", systemImage: "house") }.tag(AppTab.home)
            ExploreView().tabItem { Label("Explore", systemImage: "map") }.tag(AppTab.explore)
            ReportView(user: user).tabItem { Label("Report", systemImage: "plus.circle.fill") }.tag(AppTab.report)
            ActivityView().tabItem { Label("Activity", systemImage: "list.bullet.clipboard") }.badge(app.notifications.unread).tag(AppTab.activity)
            ProfileView(user: user).tabItem { Label("Profile", systemImage: "person.crop.circle") }.tag(AppTab.profile)
        }
        .sensoryFeedback(.selection, trigger: app.tab)
        .task {
            await app.notifications.load()
            await app.syncNow()
        }
    }
}
