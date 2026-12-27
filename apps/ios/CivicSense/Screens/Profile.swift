import CivicSenseCore
import SwiftUI

struct ProfileView: View {
    let user: User
    @Environment(AppModel.self) private var app
    @Environment(SessionModel.self) private var session
    @Environment(AppLock.self) private var lock
    @State private var deleting = false
    @State private var password = ""
    @State private var export: ExportFile?
    var body: some View {
        NavigationStack {
            List {
                Section { VStack(alignment: .leading) { Text(verbatim: user.name).font(.title3.bold()); Text(verbatim: user.email).foregroundStyle(.secondary) } }
                Section {
                    NavigationLink { LanguageSettings(user: user) } label: { LabeledContent { Text(verbatim: app.language.nativeName) } label: { Label("Language", systemImage: "globe") } }
                    NavigationLink { AccessibilitySettings() } label: { Label("Accessibility and display", systemImage: "accessibility") }
                    Button { Task { await app.enablePush() } } label: { Label("Turn on notifications", systemImage: "bell.badge") }
                    Toggle(isOn: Binding(get: { lock.enabled }, set: { on in Task { await lock.setEnabled(on) } })) { Label("Require Face ID", systemImage: "faceid") }
                }
                Section("Your data") {
                    Button { Task { if let d = await session.exportData() { export = ExportFile(data: d) } } } label: { Label("Download my data", systemImage: "square.and.arrow.down") }
                    if let export { ShareLink(item: export.url) { Label("Share the export file", systemImage: "square.and.arrow.up") } }
                    if user.role == .citizen { Button("Delete my account", role: .destructive) { deleting = true } }
                }
                Section { Button("Log out") { Task { await session.logout() } } } footer: { Text("CivicSense AI is an independent demonstration project, not a government service. In an emergency call 112.") }
            }
            .navigationTitle("Profile")
            .alert("Delete my account", isPresented: $deleting) {
                SecureField("Password", text: $password)
                Button("Cancel", role: .cancel) { password = "" }
                Button("Delete", role: .destructive) { let p = password; password = ""; Task { if await !session.deleteAccount(password: p) { app.alert = session.error } } }
            } message: { Text("This cannot be undone. Reports you sent stay as anonymous records.") }
            .onDisappear { export?.remove(); export = nil }
        }
    }
}

struct ExportFile {
    let url: URL
    init?(data: Data) {
        url = FileManager.default.temporaryDirectory.appendingPathComponent("civicsense-export.json")
        do { try data.write(to: url, options: [.atomic, .completeFileProtection]) } catch { return nil }
    }
    func remove() { try? FileManager.default.removeItem(at: url) }
}

struct LanguageSettings: View {
    let user: User
    @Environment(AppModel.self) private var app
    @Environment(SessionModel.self) private var session
    var body: some View {
        List {
            Section {
                ForEach(AppLanguage.allCases) { l in
                    Button { app.language = l; Task { await session.update(language: l) } } label: {
                        HStack { Text(verbatim: l.nativeName); Spacer(); if app.language == l { Image(systemName: "checkmark").accessibilityHidden(true) } }
                    }.foregroundStyle(.primary).accessibilityAddTraits(app.language == l ? .isSelected : [])
                }
            } footer: { Text("Used for the app, AI drafts, voice input and the assistant.") }
        }.navigationTitle("Language")
    }
}
struct AccessibilitySettings: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        @Bindable var app = app
        List {
            Section { Toggle("Always use larger text", isOn: $app.largerText); Picker("Appearance", selection: $app.appearance) { ForEach(Appearance.allCases) { Text($0.title).tag($0) } } } footer: { Text("CivicSense also follows your iPhone settings for text size, bold text, contrast, reduced motion and VoiceOver.") }
        }.navigationTitle("Accessibility and display")
    }
}

#Preview("Home") { MainTabs(user: MockRepository.user).environment(AppModel.mock(signedIn: true)).environment(AppLock()).environment(SessionModel(auth: MockRepository(signedIn: true))) }
#Preview("Log in") { AuthView().environment(AppModel.mock()).environment(SessionModel(auth: MockRepository())) }
#Preview("Onboarding, Kannada") { OnboardingView {}.environment(\.locale, Locale(identifier: "kn")) }
