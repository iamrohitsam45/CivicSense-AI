import CivicSenseCore
import SwiftUI

extension Color {
    static let brand = Color("AccentColor")
    static let mint2 = Color(light: 0x047857, dark: 0x34D399)
    static let alarm = Color(light: 0xBE123C, dark: 0xFB7185)
    static let caution = Color(light: 0xB4430F, dark: 0xFB923C)
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { t in
            let v = t.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat(v >> 16 & 0xFF) / 255, green: CGFloat(v >> 8 & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1)
        })
    }
}

extension IssueCategory {
    var title: LocalizedStringKey {
        switch self {
        case .roadDamage: "Potholes & road damage"
        case .garbage: "Garbage accumulation"
        case .waterLeakage: "Water leakage"
        case .streetlight: "Broken streetlight"
        case .drainage: "Drainage blockage"
        case .infrastructureDamage: "Infrastructure damage"
        case .illegalDumping: "Illegal dumping"
        case .trafficSignal: "Traffic signal fault"
        case .footpath: "Damaged footpath"
        case .accessibility: "Accessibility issue"
        case .waterlogging: "Waterlogging"
        case .publicSpace: "Unmaintained public space"
        case .other: "Other"
        }
    }
}
extension Severity {
    var title: LocalizedStringKey { switch self { case .low: "Low"; case .medium: "Medium"; case .high: "High"; case .critical: "Critical" } }
    var color: Color { switch self { case .low, .medium: .secondary; case .high: .caution; case .critical: .alarm } }
}
extension ComplaintStatus {
    var title: LocalizedStringKey {
        switch self {
        case .draft: "Draft"
        case .submitted: "Submitted"
        case .underReview: "Under review"
        case .verified: "Verified"
        case .assigned: "Assigned"
        case .inProgress: "In progress"
        case .resolutionSubmitted: "Resolution submitted"
        case .resolved: "Resolved"
        case .closed: "Closed"
        case .reopened: "Reopened"
        case .rejected: "Rejected"
        case .duplicate: "Duplicate"
        case .escalated: "Escalated"
        case .unknown: "Updated"
        }
    }
    var symbol: String {
        switch self {
        case .resolved, .closed: "checkmark.circle.fill"
        case .rejected, .duplicate: "xmark.circle"
        case .reopened, .escalated: "flag.fill"
        default: "circle.dotted"
        }
    }
    var color: Color { isResolved ? .mint2 : self == .reopened || self == .escalated ? .caution : self == .rejected || self == .duplicate ? .secondary : .brand }
}

struct StatusTag: View {
    let status: ComplaintStatus
    var body: some View { Label(status.title, systemImage: status.symbol).font(.subheadline.weight(.semibold)).foregroundStyle(status.color) }
}
struct SeverityTag: View {
    let severity: Severity
    var body: some View {
        Label(severity.title, systemImage: "exclamationmark.triangle").font(.subheadline.weight(.semibold)).foregroundStyle(severity.color)
            .accessibilityLabel(Text("Severity")).accessibilityValue(Text(severity.title))
    }
}
struct SimulatedTag: View {
    var body: some View { Label("Simulated AI", systemImage: "flask").font(.subheadline.weight(.semibold)).foregroundStyle(Color.caution) }
}

struct RemotePhoto: View {
    @Environment(AppModel.self) private var app
    let photo: Photo
    var body: some View {
        AsyncImage(url: app.imageURL(photo)) { phase in
            switch phase {
            case let .success(i): i.resizable().scaledToFill()
            case .failure: Image(systemName: "photo").foregroundStyle(.secondary).frame(maxWidth: .infinity, maxHeight: .infinity)
            default: Rectangle().fill(.quaternary)
            }
        }
        .background(.quaternary)
        .clipped()
    }
}

struct ComplaintRow: View {
    let c: ComplaintSummary
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            // At the largest sizes the picture gives way to the words.
            if !type.isAccessibilitySize {
                Group {
                    if let p = c.photo { RemotePhoto(photo: p) } else { Image(systemName: c.category.symbol).font(.title2).foregroundStyle(.secondary).frame(maxWidth: .infinity, maxHeight: .infinity).background(.quaternary) }
                }
                .frame(width: 72, height: 72).clipShape(RoundedRectangle(cornerRadius: 10)).accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(verbatim: c.title).font(.headline)
                Text(c.category.title).font(.subheadline).foregroundStyle(.secondary)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) { StatusTag(status: c.status); SeverityTag(severity: c.severity) }
                    VStack(alignment: .leading) { StatusTag(status: c.status); SeverityTag(severity: c.severity) }
                }
                Text(c.createdAt, format: .relative(presentation: .named)).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

struct SkeletonRows: View {
    var count = 4
    var body: some View {
        ForEach(0 ..< count, id: \.self) { _ in ComplaintRow(c: MockRepository.samples[0]).redacted(reason: .placeholder) }
            .accessibilityElement(children: .ignore).accessibilityLabel("Loading")
    }
}
struct FailureView: View {
    let message: String
    let retry: () async -> Void
    var body: some View {
        ContentUnavailableView {
            Label("Could not load", systemImage: "wifi.exclamationmark")
        } description: { Text(verbatim: message) } actions: { Button("Try again") { Task { await retry() } }.buttonStyle(.borderedProminent) }
    }
}
struct OfflineBanner: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        if !app.isOnline {
            Label("You are offline. Reports you send are kept and sent later.", systemImage: "wifi.slash")
                .font(.subheadline).padding(12).frame(maxWidth: .infinity, alignment: .leading).background(Color.caution.opacity(0.15), in: RoundedRectangle(cornerRadius: 12))
        }
    }
}
