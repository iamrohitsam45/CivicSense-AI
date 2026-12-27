import CivicSenseCore
import MapKit
import SwiftUI

struct ActivityView: View {
    @Environment(AppModel.self) private var app
    @State private var list: ComplaintListModel?
    @State private var showing = 0
    var body: some View {
        @Bindable var app = app
        NavigationStack(path: $app.activityPath) {
            List {
                Picker("Show", selection: $showing) { Text("Reports").tag(0); Text("Notifications").tag(1) }.pickerStyle(.segmented).listRowBackground(Color.clear).listRowSeparator(.hidden)
                if showing == 0 { reports } else { notes }
            }
            .listStyle(.plain)
            .navigationTitle("Activity")
            .navigationDestination(for: String.self) { ComplaintDetailView(id: $0) }
            .refreshable { await load(); await app.syncNow() }
            .task(id: app.revision) { await load() }
        }
    }
    @ViewBuilder private var reports: some View {
        if !app.pending.isEmpty { PendingSection() }
        switch list?.items ?? .loading {
        case let .loaded(items) where items.isEmpty: ContentUnavailableView("No reports yet", systemImage: "tray", description: Text("Reports you send appear here."))
        case let .loaded(items): ForEach(items) { c in NavigationLink(value: c.id) { ComplaintRow(c: c) }.task { await list?.loadMoreIfNeeded(after: c) } }
        case let .failed(m): FailureView(message: m) { await load() }
        default: SkeletonRows()
        }
    }
    @ViewBuilder private var notes: some View {
        switch app.notifications.items {
        case let .loaded(items) where items.isEmpty: ContentUnavailableView("No notifications yet", systemImage: "bell")
        case let .loaded(items):
            ForEach(items) { n in
                Button { Task { await app.notifications.open(n) }; if let id = n.complaintId { app.activityPath.append(id) } } label: {
                    HStack(alignment: .top) {
                        Circle().fill(n.read ? Color.clear : Color.brand).frame(width: 9, height: 9).padding(.top, 7)
                        VStack(alignment: .leading) { Text(verbatim: n.title).font(.headline); Text(verbatim: n.body); Text(n.createdAt, format: .relative(presentation: .named)).font(.footnote).foregroundStyle(.secondary) }
                    }
                }.buttonStyle(.plain).accessibilityElement(children: .combine).accessibilityValue(n.read ? Text("Read") : Text("Unread"))
            }
        case let .failed(m): FailureView(message: m) { await app.notifications.load() }
        default: SkeletonRows()
        }
    }
    private func load() async {
        if list == nil { list = ComplaintListModel(repo: app.complaints, query: ComplaintQuery()) }
        async let a: Void? = list?.load()
        async let b: Void = app.notifications.load()
        _ = await (a, b)
    }
}

struct ComplaintDetailView: View {
    let id: String
    @Environment(AppModel.self) private var app
    @State private var model: ComplaintDetailModel?
    @State private var comment = ""
    @State private var reason = ""
    @State private var reopening = false
    @State private var rating = 0
    var body: some View {
        Group {
            switch model?.detail ?? .loading {
            case let .loaded(c): content(c)
            case let .failed(m): FailureView(message: m) { await model?.load() }
            default: List { SkeletonRows(count: 3) }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task { if model == nil { model = ComplaintDetailModel(id: id, repo: app.complaints) }; await model?.load() }
        .alert("Reopen this report", isPresented: $reopening) {
            TextField("What is still wrong?", text: $reason)
            Button("Cancel", role: .cancel) {}
            Button("Reopen") { Task { await model?.setStatus(.reopened, note: reason); reason = ""; app.revision += 1 } }
        }
        .alert("That did not work", isPresented: Binding(get: { model?.error != nil }, set: { if !$0 { model?.error = nil } })) { Button("OK", role: .cancel) {} } message: { Text(verbatim: model?.error ?? "") }
    }

    private func content(_ c: ComplaintDetail) -> some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(verbatim: c.ticket).font(.subheadline).foregroundStyle(.secondary)
                    Text(verbatim: c.title).font(.title2.bold())
                    ViewThatFits(in: .horizontal) { HStack(spacing: 14) { StatusTag(status: c.status); SeverityTag(severity: c.severity) }; VStack(alignment: .leading) { StatusTag(status: c.status); SeverityTag(severity: c.severity) } }
                    if c.isDemo { Label("Demo data", systemImage: "flask").font(.footnote).foregroundStyle(Color.caution) }
                    Text(verbatim: c.description)
                }
                if !c.photos.isEmpty { photos(c.photos, label: "Photo of the issue") }
                actions(c)
            }
            if c.viewer.canGiveFeedback { rate }
            Section("Timeline") {
                ForEach(c.timeline) { t in
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: t.to.symbol).foregroundStyle(t.to.color).accessibilityHidden(true)
                        VStack(alignment: .leading) { Text(t.to.title).font(.headline); Text(t.at, format: .dateTime.day().month().hour().minute()).font(.subheadline).foregroundStyle(.secondary); if let n = t.note { Text(verbatim: n) } }
                    }.accessibilityElement(children: .combine)
                }
            }
            ForEach(c.evidence) { e in
                Section("Repair evidence") {
                    Text(verbatim: e.notes)
                    if !e.before.isEmpty { Text("Before").font(.headline); photos(e.before, label: "Before") }
                    Text("After").font(.headline); photos(e.after, label: "After")
                }
            }
            Section("Details") {
                LabeledContent("Category") { Text(c.category.title) }
                if let d = c.department { LabeledContent("Department") { Text(verbatim: d.name) } }
                if let w = c.ward { LabeledContent("Ward") { Text(verbatim: w.name) } }
                LabeledContent("Supporters") { Text(c.supportCount, format: .number) }
                Map(initialPosition: .region(.init(center: c.location.coordinate.cl, latitudinalMeters: c.location.approximate ? 1200 : 400, longitudinalMeters: c.location.approximate ? 1200 : 400)), interactionModes: []) { Marker(c.title, coordinate: c.location.coordinate.cl).tint(Color.caution) }
                    .frame(height: 180).listRowInsets(EdgeInsets()).accessibilityHidden(true)
                if c.location.approximate { Text("The place is approximate to protect the reporter.").font(.footnote).foregroundStyle(.secondary) }
            }
            if c.viewer.isOwner {
                Section("Comments") {
                    ForEach(c.comments) { x in VStack(alignment: .leading) { Text(verbatim: x.authorName).font(.subheadline.bold()); Text(verbatim: x.body); Text(x.createdAt, format: .relative(presentation: .named)).font(.footnote).foregroundStyle(.secondary) } }
                    TextField("Add a comment", text: $comment, axis: .vertical).lineLimit(1 ... 5)
                    Button("Add comment") { Task { if await model?.comment(comment) == true { comment = "" } } }.disabled(comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || model?.busy == true)
                }
            }
        }
        .refreshable { await model?.load() }
        .sensoryFeedback(.success, trigger: c.status)
    }
    private func photos(_ list: [Photo], label: LocalizedStringKey) -> some View {
        ScrollView(.horizontal, showsIndicators: false) { HStack { ForEach(list) { p in RemotePhoto(photo: p).frame(width: 220, height: 165).clipShape(RoundedRectangle(cornerRadius: 12)).accessibilityLabel(label).accessibilityAddTraits(.isImage) } } }
    }
    @ViewBuilder private func actions(_ c: ComplaintDetail) -> some View {
        let next = c.viewer.allowedTransitions
        if next.contains(.submitted) { Button("Send this draft") { act(.submitted) } }
        if next.contains(.closed) { Button("It is fixed. Close the report") { act(.closed) } }
        if next.contains(.reopened) { Button("It is not fixed. Reopen") { reopening = true } }
        if !c.viewer.isOwner, app.session.user?.role == .citizen, !c.status.isResolved {
            Button { Task { await model?.toggleSupport() } } label: { Label(c.viewer.hasSupported ? "Supported" : "Support this report", systemImage: c.viewer.hasSupported ? "hand.thumbsup.fill" : "hand.thumbsup") }.disabled(model?.busy == true)
        }
    }
    private func act(_ s: ComplaintStatus) { Task { await model?.setStatus(s); app.revision += 1 } }
    private var rate: some View {
        Section("How was the repair?") {
            HStack {
                ForEach(1 ..< 6) { n in Button { rating = n } label: { Image(systemName: n <= rating ? "star.fill" : "star").font(.title2).foregroundStyle(.orange) }.buttonStyle(.plain).accessibilityLabel("\(n) out of 5").accessibilityAddTraits(n == rating ? .isSelected : []) }
            }
            Button("Send rating") { Task { await model?.rate(rating, comment: nil) } }.disabled(rating == 0 || model?.busy == true)
        }
    }
}
