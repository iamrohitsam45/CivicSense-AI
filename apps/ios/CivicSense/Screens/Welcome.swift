import CivicSenseCore
import SwiftUI

struct Mark: View {
    var size: CGFloat = 84
    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.28).fill(Color.brand).frame(width: size, height: size)
            .overlay(Image(systemName: "mappin.and.ellipse").font(.system(size: size * 0.5, weight: .bold)).foregroundStyle(.white)).accessibilityHidden(true)
    }
}
struct SplashView: View {
    var body: some View {
        ZStack {
            Color("LaunchBackground").ignoresSafeArea()
            VStack(spacing: 18) { Mark(); Text(verbatim: "CivicSense AI").font(.largeTitle.bold()).foregroundStyle(.white); ProgressView().tint(.white) }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("CivicSense AI is loading")
    }
}

struct OnboardingView: View {
    let done: () -> Void
    @State private var page = 0
    private let pages: [(String, LocalizedStringKey, LocalizedStringKey)] = [
        ("camera.viewfinder", "Show the problem", "Take a photo, type a line, or speak in English, Kannada or Hindi."),
        ("checklist", "Check the draft", "AI suggests the details. You correct them, and a person reviews every report."),
        ("hand.raised", "Your privacy", "Your name is never public, and the public map only shows an approximate place."),
    ]
    var body: some View {
        VStack {
            TabView(selection: $page) {
                ForEach(pages.indices, id: \.self) { i in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 18) {
                            Image(systemName: pages[i].0).font(.system(size: 72)).foregroundStyle(Color.brand).padding(.top, 60).accessibilityHidden(true)
                            Text(pages[i].1).font(.largeTitle.bold())
                            Text(pages[i].2).font(.title3).foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(28)
                    }.tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .always)).indexViewStyle(.page(backgroundDisplayMode: .always))
            Text("An independent demonstration project. Not a government service. In an emergency call 112.").font(.footnote).foregroundStyle(.secondary).padding(.horizontal, 28)
            Button { if page < pages.count - 1 { withAnimation { page += 1 } } else { done() } } label: { Text(page < pages.count - 1 ? "Next" : "Get started").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent).controlSize(.large).padding(28).accessibilityIdentifier("onboarding.next")
        }
    }
}

struct AuthView: View {
    @Environment(SessionModel.self) private var session
    @Environment(AppModel.self) private var app
    @State private var registering = false
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    private var valid: Bool { Validation.email(email.trimmingCharacters(in: .whitespaces)) && (registering ? name.count >= 2 && Validation.password(password) : !password.isEmpty) }

    var body: some View {
        @Bindable var app = app
        NavigationStack {
            Form {
                Section { HStack(spacing: 14) { Mark(size: 52); Text(registering ? "Create your account" : "Log in").font(.title.bold()) } }.listRowBackground(Color.clear)
                Section {
                    if registering { TextField("Name", text: $name).textContentType(.name) }
                    TextField("Email", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    SecureField("Password", text: $password).textContentType(registering ? .newPassword : .password)
                    if registering { Picker("Preferred language", selection: $app.language) { ForEach(AppLanguage.allCases) { Text(verbatim: $0.nativeName).tag($0) } } }
                } footer: { if registering { Text("At least 10 characters, with a letter and a number.") } }
                if let e = session.error { Section { Label { Text(verbatim: e) } icon: { Image(systemName: "exclamationmark.circle") }.foregroundStyle(Color.alarm) } }
                Section {
                    Button {
                        Task {
                            if registering { await session.register(name: name, email: email, password: password, language: app.language) } else { await session.login(email: email, password: password) }
                        }
                    } label: { HStack { Spacer(); if session.busy { ProgressView() } else { Text(registering ? "Create account" : "Log in").bold() }; Spacer() } }
                        .disabled(!valid || session.busy).accessibilityIdentifier("auth.submit")
                    Button(registering ? "I already have an account" : "Create an account") { registering.toggle(); session.error = nil }
                }
            }
        }
        .sensoryFeedback(.error, trigger: session.error) { _, new in new != nil }
    }
}

struct LockView: View {
    @Environment(AppLock.self) private var lock
    var body: some View {
        ZStack {
            Rectangle().fill(.background).ignoresSafeArea()
            VStack(spacing: 20) {
                Mark()
                Text("CivicSense is locked").font(.title2.bold())
                Button("Unlock") { Task { _ = await lock.authenticate() } }.buttonStyle(.borderedProminent).controlSize(.large)
            }
        }
        .accessibilityAddTraits(.isModal)
        .task { _ = await lock.authenticate() }
    }
}
