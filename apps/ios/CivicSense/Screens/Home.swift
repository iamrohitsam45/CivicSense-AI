import CivicSenseCore
import SwiftUI

struct HomeView: View {
    let user: User
    @Environment(AppModel.self) private var app
    @State private var active: ComplaintListModel?
    @State private var nearby: ComplaintListModel?
    @State private var stats: ContributionStats?
    @State private var location = LocationService()
    @State private var locationError: String?
    @State private var asking = false

    var body: some View {
        NavigationStack {
            List {
                OfflineBanner().listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                Section {
                    if let s = stats {
                        Text("You reported \(s.reported), and \(s.resolved) were fixed. \(s.supportReceived) people supported your reports.")
                    } else { Text("You reported 0, and 0 were fixed.").redacted(reason: .placeholder) }
                    Button { app.tab = .report } label: { Label("Report an issue", systemImage: "plus").frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).controlSize(.large)
                }
                if !app.pending.isEmpty { PendingSection() }
                Section("Active reports") {
                    switch active?.items ?? .loading {
                    case let .loaded(items) where items.isEmpty: Text("Nothing open. When you report something, you can follow it here.").foregroundStyle(.secondary)
                    case let .loaded(items): ForEach(items.prefix(4)) { c in NavigationLink(value: c.id) { ComplaintRow(c: c) } }
                    case let .failed(m): FailureView(message: m) { await load() }
                    default: SkeletonRows(count: 2)
                    }
                }
                Section("Near you") {
                    if let nearby {
                        switch nearby.items {
                        case let .loaded(items) where items.isEmpty: Text("No open reports within 2 km.").foregroundStyle(.secondary)
                        case let .loaded(items): ForEach(items.prefix(5)) { c in NavigationLink(value: c.id) { ComplaintRow(c: c) } }
                        case let .failed(m): Text(verbatim: m)
                        default: SkeletonRows(count: 2)
                        }
                    } else {
                        Button { Task { await findNearby() } } label: { Label("Show reports near me", systemImage: "location") }.disabled(location.finding)
                        if let locationError { Text(verbatim: locationError).foregroundStyle(.secondary) }
                    }
                }
            }
            .navigationTitle(Text("Hello, \(user.name.split(separator: " ").first.map(String.init) ?? user.name)"))
            .navigationDestination(for: String.self) { ComplaintDetailView(id: $0) }
            .toolbar { Button { asking = true } label: { Label("Assistant", systemImage: "bubble.left.and.text.bubble.right") } }
            .sheet(isPresented: $asking) { AssistantView(language: user.language) }
            .refreshable { await load() }
            .task(id: app.revision) { await load() }
        }
    }
    private func load() async {
        if active == nil { active = ComplaintListModel(repo: app.complaints, query: ComplaintQuery(openOnly: true)) }
        async let a: Void? = active?.load()
        async let s = try? app.complaints.stats()
        async let n: Void? = nearby?.load()
        let (_, new, _) = await (a, s, n)
        if let new { stats = new }
    }
    private func findNearby() async {
        do {
            let here = try await location.current()
            let m = ComplaintListModel(repo: app.complaints, query: ComplaintQuery(scope: "public", near: here, openOnly: true))
            nearby = m
            await m.load()
        } catch { locationError = error.localizedDescription }
    }
}

struct PendingSection: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        Section("Waiting to be sent") {
            ForEach(app.pending) { r in
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: r.report.title).font(.headline)
                    if let f = r.failure { Label { Text(verbatim: f) } icon: { Image(systemName: "exclamationmark.circle") }.foregroundStyle(Color.alarm) } else { Text("Will be sent when you are online.").foregroundStyle(.secondary) }
                }
                .swipeActions { Button("Delete", role: .destructive) { Task { await app.discard(r) } } }
            }
            Button("Send now") { Task { await app.syncNow() } }.disabled(!app.isOnline)
        }
    }
}

struct AssistantView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let language: AppLanguage
    @State private var model: AssistantModel?
    @State private var text = ""
    private var suggestions: [String] {
        switch model?.language ?? language {
        case .en: ["How do I report an issue?", "What is the status of my complaints?"]
        case .kn: ["ಸಮಸ್ಯೆ ವರದಿ ಮಾಡುವುದು ಹೇಗೆ?", "ನನ್ನ ದೂರುಗಳ ಸ್ಥಿತಿ ಏನು?"]
        case .hi: ["शिकायत कैसे दर्ज करें?", "मेरी शिकायत की स्थिति क्या है?"]
        }
    }
    var body: some View {
        NavigationStack {
            Group {
                if let model {
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(alignment: .leading, spacing: 14) {
                                if model.messages.isEmpty { ForEach(suggestions, id: \.self) { q in Button { Task { await model.send(q) } } label: { Text(verbatim: q) }.buttonStyle(.bordered) } }
                                ForEach(model.messages) { m in bubble(m).id(m.id) }
                                if model.busy { ProgressView().accessibilityLabel("Looking that up") }
                            }.padding()
                        }
                        .onChange(of: model.messages.count) { if let last = model.messages.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } } }
                    }
                    .safeAreaInset(edge: .bottom) {
                        HStack {
                            TextField("Ask about reporting or a ticket", text: $text, axis: .vertical).textFieldStyle(.roundedBorder).lineLimit(1 ... 4)
                            Button { let q = text; text = ""; Task { await model.send(q) } } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }.disabled(text.trimmingCharacters(in: .whitespaces).isEmpty || model.busy).accessibilityLabel("Send question")
                        }.padding().background(.bar)
                    }
                }
            }
            .navigationTitle("Assistant").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    if let model { @Bindable var m = model; Picker("Language", selection: $m.language) { ForEach(AppLanguage.allCases) { Text(verbatim: $0.nativeName).tag($0) } } }
                }
            }
        }
        .onAppear { if model == nil { model = AssistantModel(ai: app.ai, language: language) } }
    }
    private func bubble(_ m: AssistantModel.Message) -> some View {
        VStack(alignment: m.fromUser ? .trailing : .leading, spacing: 6) {
            Text(verbatim: m.text).textSelection(.enabled).padding(12).foregroundStyle(m.fromUser ? Color.white : Color.primary)
                .background(m.fromUser ? AnyShapeStyle(Color.brand) : AnyShapeStyle(.quaternary), in: RoundedRectangle(cornerRadius: 16))
            if let r = m.reply {
                if r.simulated { SimulatedTag() }
                if r.basis == "AI_SUGGESTION" { Text("AI suggestion, not verified").font(.footnote).foregroundStyle(.secondary) }
                ForEach(r.sources, id: \.self) { s in
                    if let u = s.url.flatMap(URL.init(string:)), u.scheme == "https" { Link(destination: u) { Text(verbatim: s.title) }.font(.footnote) } else { Text(verbatim: s.title).font(.footnote).foregroundStyle(.secondary) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: m.fromUser ? .trailing : .leading)
    }
}
