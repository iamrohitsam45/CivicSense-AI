import CivicSenseCore
import PhotosUI
import SwiftUI

struct ReportView: View {
    let user: User
    @Environment(AppModel.self) private var app
    @State private var model: ReportViewModel?
    var body: some View {
        NavigationStack {
            Group {
                if user.role != .citizen {
                    ContentUnavailableView("Reporting is for citizens", systemImage: "person.badge.shield.checkmark", description: Text("Staff accounts work in the web app."))
                } else if let model { ReportFlow(model: model).sensoryFeedback(.success, trigger: model.outcome) }
            }
            .navigationTitle("Report an issue").navigationBarTitleDisplayMode(.inline)
        }
        .onAppear { if model == nil { model = ReportViewModel(user: user, ai: app.ai, complaints: app.complaints, sync: app.sync) } }
    }
}

private struct ReportFlow: View {
    @Bindable var model: ReportViewModel
    @Environment(AppModel.self) private var app
    var body: some View {
        if let outcome = model.outcome { finished(outcome) } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    ProgressView(value: Double(model.step.rawValue + 1), total: 3).accessibilityLabel("Step \(model.step.rawValue + 1) of 3")
                    OfflineBanner()
                    switch model.step {
                    case .describe: DescribeStep(model: model)
                    case .place:
                        Text("Where is it?").font(.title2.bold())
                        LocationPicker(place: $model.place)
                        wide(model.busy ? "Drafting your report" : "Draft my report", id: "report.analyze", busy: model.busy, disabled: model.place == nil) { Task { await model.analyze() } }
                        Button("Back") { model.step = .describe }.disabled(model.busy)
                    case .review: ReviewStep(model: model)
                    }
                    if let e = model.error { Label { Text(verbatim: e) } icon: { Image(systemName: "exclamationmark.circle") }.foregroundStyle(Color.alarm) }
                }.padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .sensoryFeedback(.impact(weight: .light), trigger: model.step)
        }
    }
    private func finished(_ o: ReportViewModel.Outcome) -> some View {
        ContentUnavailableView {
            switch o {
            case .sent: Label("Report sent", systemImage: "checkmark.circle.fill")
            case .queued: Label("Saved to send later", systemImage: "tray.and.arrow.up")
            }
        } description: {
            switch o {
            case let .sent(_, ticket): Text("Your ticket is \(ticket).")
            case .queued: Text("It will be sent automatically when you are back online.")
            }
        } actions: {
            if case let .sent(id, _) = o { Button("Follow this report") { model.reset(); app.show(complaint: id) }.buttonStyle(.borderedProminent) }
            Button("Report something else") { model.reset() }
        }
        .task { app.revision += 1; await app.syncNow() }
    }
}

private func wide(_ title: LocalizedStringKey, id: String, busy: Bool = false, disabled: Bool = false, action: @escaping () -> Void) -> some View {
    Button(action: action) { HStack { if busy { ProgressView() }; Text(title) }.frame(maxWidth: .infinity) }
        .buttonStyle(.borderedProminent).controlSize(.large).disabled(disabled || busy).accessibilityIdentifier(id)
}

private struct DescribeStep: View {
    @Bindable var model: ReportViewModel
    @State private var picked: PhotosPickerItem?
    @State private var camera = false
    @State private var check: PhotoCheck?
    @State private var dictation = Dictation()
    @State private var before = ""
    var body: some View {
        Text("What is wrong?").font(.title2.bold())
        if let d = model.jpeg, let i = UIImage(data: d) {
            Image(uiImage: i).resizable().scaledToFit().frame(maxHeight: 280).clipShape(RoundedRectangle(cornerRadius: 14)).accessibilityLabel("Your photo")
            Button("Remove photo", role: .destructive) { model.jpeg = nil; check = nil; picked = nil }
        }
        if let c = check, c.faces > 0 { Label("A face may be visible. Consider another photo, or keep it private.", systemImage: "person.crop.circle.badge.exclamationmark").foregroundStyle(Color.caution) }
        if let c = check, !c.labels.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text("Seen on your phone. Tap to add to the description:").font(.subheadline).foregroundStyle(.secondary)
                ScrollView(.horizontal, showsIndicators: false) { HStack { ForEach(c.labels, id: \.self) { l in Button { model.text += model.text.isEmpty ? l : ", \(l)" } label: { Text(verbatim: l) }.buttonStyle(.bordered) } } }
            }
        }
        ViewThatFits(in: .horizontal) { HStack { photoButtons }; VStack(alignment: .leading) { photoButtons } }
        VStack(alignment: .leading, spacing: 8) {
            Text("Describe it").font(.headline)
            TextField("Deep pothole near the bus stop", text: $model.text, axis: .vertical).lineLimit(3 ... 8).textFieldStyle(.roundedBorder).accessibilityIdentifier("report.text")
            HStack {
                Button {
                    if dictation.listening { dictation.stop() } else { before = model.text; model.usedVoice = true; Task { await dictation.start(locale: model.language.speechLocale) } }
                } label: { Label(dictation.listening ? "Stop listening" : "Speak instead", systemImage: dictation.listening ? "stop.circle.fill" : "mic") }.buttonStyle(.bordered).tint(dictation.listening ? Color.alarm : Color.brand)
                Picker("Language", selection: $model.language) { ForEach(AppLanguage.allCases) { Text(verbatim: $0.nativeName).tag($0) } }.disabled(dictation.listening)
            }
            if let e = dictation.error { Text(verbatim: e).font(.subheadline).foregroundStyle(.secondary) }
        }
        .onChange(of: dictation.transcript) { _, t in if !t.isEmpty { model.text = before.isEmpty ? t : "\(before) \(t)" } }
        .sensoryFeedback(.start, trigger: dictation.listening)
        wide("Choose the place", id: "report.next", disabled: !model.canDescribe) { dictation.stop(); model.step = .place }
            .fullScreenCover(isPresented: $camera) { CameraScreen { use($0) } }
            .onChange(of: picked) { _, item in
                Task { if let d = try? await item?.loadTransferable(type: Data.self), let i = UIImage(data: d) { use(i) } }
            }
    }
    @ViewBuilder private var photoButtons: some View {
        Button { camera = true } label: { Label("Scan with camera", systemImage: "camera.viewfinder") }.buttonStyle(.bordered)
        PhotosPicker(selection: $picked, matching: .images) { Label("Choose photo", systemImage: "photo.on.rectangle") }.buttonStyle(.bordered)
    }
    private func use(_ image: UIImage) {
        guard let d = PhotoTools.compress(image) else { return }
        model.jpeg = d
        check = nil
        Task { check = await PhotoTools.check(d) }
    }
}

private struct ReviewStep: View {
    @Bindable var model: ReportViewModel
    @Environment(AppModel.self) private var app
    var body: some View {
        Text("Check and send").font(.title2.bold())
        if !model.duplicates.isEmpty {
            GroupBox {
                ForEach(model.duplicates, id: \.complaint.id) { d in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(verbatim: d.complaint.title).font(.headline)
                        Text("About \(d.distanceMeters) m away").foregroundStyle(.secondary)
                        Button("Support this one instead") {
                            Task {
                                do { try await app.complaints.toggleSupport(id: d.complaint.id); model.reset(); app.show(complaint: d.complaint.id) } catch { model.error = error.localizedDescription }
                            }
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 6)
                }
            } label: { Text("Is it one of these?") }
        }
        if model.simulated { SimulatedTag() }
        if let n = model.notice { Text(verbatim: n).font(.subheadline).foregroundStyle(.secondary) }
        VStack(alignment: .leading, spacing: 14) {
            labelled("Title") { TextField("Title", text: $model.draft.title).accessibilityIdentifier("report.title") }
            labelled("Description") { TextField("Description", text: $model.draft.description, axis: .vertical).lineLimit(3 ... 10).accessibilityIdentifier("report.description") }
            labelled("Landmark (optional)") { TextField("Seen only by people handling the report", text: $model.address) }
            Picker("Category", selection: $model.draft.category) { ForEach(IssueCategory.allCases) { Text($0.title).tag($0) } }
            Picker("Severity", selection: $model.draft.severity) { ForEach(Severity.allCases) { Text($0.title).tag($0) } }
            if model.jpeg != nil { Toggle(isOn: $model.sharePhoto) { VStack(alignment: .leading) { Text("Show my photo publicly"); Text("Only after an administrator verifies the report.").font(.footnote).foregroundStyle(.secondary) } } }
        }
        wide("Send report", id: "report.send", busy: model.busy, disabled: !model.canSend) { Task { await model.send() } }
        if !model.canSend { Text("Add a title of at least 5 characters and a description of at least 10.").font(.footnote).foregroundStyle(.secondary) }
        Button("Back") { model.step = .place }.disabled(model.busy)
    }
    private func labelled<F: View>(_ t: LocalizedStringKey, @ViewBuilder _ field: () -> F) -> some View {
        VStack(alignment: .leading, spacing: 4) { Text(t).font(.headline).accessibilityHidden(true); field().textFieldStyle(.roundedBorder) }
    }
}
