import CivicSenseCore
import MapKit
import SwiftUI

extension Coordinate { var cl: CLLocationCoordinate2D { .init(latitude: lat, longitude: lng) } }
extension MKCoordinateRegion {
    static let bengaluru = MKCoordinateRegion(center: .init(latitude: 12.975, longitude: 77.605), span: .init(latitudeDelta: 0.16, longitudeDelta: 0.16))
}

struct ExploreView: View {
    @Environment(AppModel.self) private var app
    @State private var model: MapModel?
    @State private var position = MapCameraPosition.region(.bengaluru)
    @State private var selected: String?
    @State private var path: [String] = []

    private var chosen: MapPoint? { model?.points.first { $0.id == selected } }
    var body: some View {
        NavigationStack(path: $path) {
            Map(position: $position, selection: $selected) {
                UserAnnotation()
                ForEach(model?.points ?? []) { p in
                    Marker(p.title, systemImage: p.resolved ? "checkmark" : p.category.symbol, coordinate: .init(latitude: p.lat, longitude: p.lng))
                        .tint(p.resolved ? Color.mint2 : p.severity == .critical ? Color.alarm : p.severity == .high ? Color.caution : Color.brand).tag(p.id)
                }
            }
            .mapControls { MapUserLocationButton(); MapCompass(); MapScaleView() }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 8) {
                    if let p = chosen {
                        Button { path.append(p.id) } label: {
                            HStack { VStack(alignment: .leading) { Text(verbatim: p.title).font(.headline); StatusTag(status: p.status) }; Spacer(); Image(systemName: "chevron.right") }.padding().contentShape(Rectangle())
                        }.buttonStyle(.plain).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16)).accessibilityHint("Opens the report")
                    }
                    Text("Places are approximate.").font(.footnote).padding(.horizontal, 10).padding(.vertical, 4).background(.regularMaterial, in: Capsule())
                }.padding()
            }
            .overlay(alignment: .top) { if model?.loading == true { ProgressView().padding(10).background(.regularMaterial, in: Capsule()).padding() } else if let e = model?.error { Text(verbatim: e).padding(10).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)).padding() } }
            .navigationTitle("Explore").navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: String.self) { ComplaintDetailView(id: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { NavigationLink { NearbyListView(points: model?.points ?? []) } label: { Label("Show as list", systemImage: "list.bullet") } }
                ToolbarItem(placement: .primaryAction) { if let model { filters(model) } }
            }
            .task(id: app.revision) {
                if model == nil { model = MapModel(repo: app.complaints) }
                await model?.load()
            }
        }
    }
    private func filters(_ model: MapModel) -> some View {
        @Bindable var m = model
        return Menu {
            Picker("Category", selection: $m.category) { Text("All categories").tag(IssueCategory?.none); ForEach(IssueCategory.allCases) { Text($0.title).tag(IssueCategory?.some($0)) } }
            Picker("State", selection: $m.resolved) { Text("Open and fixed").tag(Bool?.none); Text("Open").tag(Bool?.some(false)); Text("Fixed").tag(Bool?.some(true)) }
        } label: { Label("Filter", systemImage: "line.3.horizontal.decrease.circle") }
            .onChange(of: m.category) { Task { await m.load() } }
            .onChange(of: m.resolved) { Task { await m.load() } }
    }
}

/// The same reports without a map, which is easier with VoiceOver.
struct NearbyListView: View {
    let points: [MapPoint]
    var body: some View {
        List(points) { p in NavigationLink(value: p.id) { VStack(alignment: .leading, spacing: 4) { Text(verbatim: p.title).font(.headline); Text(p.category.title).foregroundStyle(.secondary); StatusTag(status: p.status) } } }
            .navigationTitle("Reports").overlay { if points.isEmpty { ContentUnavailableView("No reports match", systemImage: "map") } }
    }
}

struct LocationPicker: View {
    @Binding var place: Coordinate?
    @State private var position = MapCameraPosition.region(.bengaluru)
    @State private var location = LocationService()
    @State private var note: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button { Task { await locate() } } label: { Label("Use my location", systemImage: "location.fill") }.buttonStyle(.bordered).disabled(location.finding)
            if let note { Text(verbatim: note).font(.subheadline).foregroundStyle(.secondary) } else { Text("Tap the map, or use your current location.").font(.subheadline).foregroundStyle(.secondary) }
            MapReader { proxy in
                Map(position: $position) { if let place { Marker("Selected place", coordinate: place.cl).tint(Color.caution) } }
                    .onTapGesture { p in if let c = proxy.convert(p, from: .local) { place = Coordinate(lat: c.latitude, lng: c.longitude) } }
            }
            .frame(minHeight: 320).clipShape(RoundedRectangle(cornerRadius: 14))
            .accessibilityLabel("Map for choosing the place").accessibilityHint("Use my location is easier with VoiceOver")
        }
        .sensoryFeedback(.selection, trigger: place)
        .onAppear { if let place { position = .region(.init(center: place.cl, latitudinalMeters: 500, longitudinalMeters: 500)) } }
    }
    private func locate() async {
        do {
            let c = try await location.current()
            place = c
            withAnimation { position = .region(.init(center: c.cl, latitudinalMeters: 500, longitudinalMeters: 500)) }
            note = nil
        } catch { note = error.localizedDescription }
    }
}
