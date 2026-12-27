import Foundation

public enum Role: String, Codable, Sendable {
    case citizen = "CITIZEN", admin = "ADMIN", fieldWorker = "FIELD_WORKER", superAdmin = "SUPER_ADMIN"
}

public enum AppLanguage: String, Codable, CaseIterable, Sendable, Identifiable {
    case en, kn, hi
    public var id: String { rawValue }
    public var nativeName: String {
        switch self {
        case .en: "English"
        case .kn: "ಕನ್ನಡ"
        case .hi: "हिन्दी"
        }
    }
    public var speechLocale: Locale { Locale(identifier: "\(rawValue)-IN") }
}

/// Unknown values decode to a safe case, so an older app keeps working when the server adds one.
public enum IssueCategory: String, Codable, CaseIterable, Sendable, Identifiable {
    case roadDamage = "ROAD_DAMAGE", garbage = "GARBAGE", waterLeakage = "WATER_LEAKAGE", streetlight = "STREETLIGHT"
    case drainage = "DRAINAGE", infrastructureDamage = "INFRASTRUCTURE_DAMAGE", illegalDumping = "ILLEGAL_DUMPING"
    case trafficSignal = "TRAFFIC_SIGNAL", footpath = "FOOTPATH", accessibility = "ACCESSIBILITY"
    case waterlogging = "WATERLOGGING", publicSpace = "PUBLIC_SPACE", other = "OTHER"
    public var id: String { rawValue }
    public init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .other
    }
    public var symbol: String {
        switch self {
        case .roadDamage: "road.lanes"
        case .garbage: "trash"
        case .waterLeakage: "drop"
        case .streetlight: "lightbulb.slash"
        case .drainage: "water.waves"
        case .infrastructureDamage: "wrench.and.screwdriver"
        case .illegalDumping: "shippingbox"
        case .trafficSignal: "light.beacon.max"
        case .footpath: "figure.walk"
        case .accessibility: "figure.roll"
        case .waterlogging: "cloud.heavyrain"
        case .publicSpace: "tree"
        case .other: "questionmark.circle"
        }
    }
}

public enum Severity: String, Codable, CaseIterable, Sendable, Identifiable {
    case low = "LOW", medium = "MEDIUM", high = "HIGH", critical = "CRITICAL"
    public var id: String { rawValue }
    public init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .medium
    }
}

public enum ComplaintStatus: String, Codable, CaseIterable, Sendable {
    case draft = "DRAFT", submitted = "SUBMITTED", underReview = "UNDER_REVIEW", verified = "VERIFIED"
    case assigned = "ASSIGNED", inProgress = "IN_PROGRESS", resolutionSubmitted = "RESOLUTION_SUBMITTED"
    case resolved = "RESOLVED", closed = "CLOSED", reopened = "REOPENED", rejected = "REJECTED"
    case duplicate = "DUPLICATE", escalated = "ESCALATED", unknown = "UNKNOWN"
    public init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
    public var isResolved: Bool { self == .resolved || self == .closed }
    /// Changes that must carry a reason, matching the server's rules.
    public var needsReason: Bool { self == .reopened }
}

public struct Coordinate: Codable, Hashable, Sendable {
    public var lat: Double
    public var lng: Double
    public init(lat: Double, lng: Double) { self.lat = lat; self.lng = lng }
}

public struct User: Codable, Equatable, Sendable, Identifiable {
    public let id: String
    public var name: String
    public let email: String
    public let role: Role
    public var language: AppLanguage
    public init(id: String, name: String, email: String, role: Role, language: AppLanguage) {
        self.id = id; self.name = name; self.email = email; self.role = role; self.language = language
    }
}

public struct AuthResult: Codable, Sendable {
    public let user: User
    public let accessToken: String
    public let refreshToken: String?
}

public struct Photo: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let url: String
}

public struct NamedRef: Codable, Hashable, Sendable { public let id: String; public let name: String }

public struct Place: Codable, Hashable, Sendable {
    public let lat: Double
    public let lng: Double
    public let approximate: Bool
    public let address: String?
    public var coordinate: Coordinate { .init(lat: lat, lng: lng) }
}

public struct ComplaintSummary: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let ticket: String
    public let title: String
    public let description: String
    public let category: IssueCategory
    public let severity: Severity
    public let status: ComplaintStatus
    public let location: Place
    public let ward: NamedRef?
    public let supportCount: Int
    public let photo: Photo?
    public let isDemo: Bool
    public let createdAt: Date
    public let distanceMeters: Int?
}

public struct TimelineEntry: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let to: ComplaintStatus
    public let note: String?
    public let actorRole: String
    public let at: Date
}

public struct Comment: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let body: String
    public let authorName: String
    public let createdAt: Date
}

public struct Evidence: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let notes: String
    public let before: [Photo]
    public let after: [Photo]
    public let createdAt: Date
}

public struct ViewerRights: Codable, Hashable, Sendable {
    public let isOwner: Bool
    public let hasSupported: Bool
    public let allowedTransitions: [ComplaintStatus]
    public let canGiveFeedback: Bool
}

public struct ComplaintDetail: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let ticket: String
    public let title: String
    public let description: String
    public let category: IssueCategory
    public let severity: Severity
    public let status: ComplaintStatus
    public let location: Place
    public let ward: NamedRef?
    public let department: NamedRef?
    public let supportCount: Int
    public let isDemo: Bool
    public let createdAt: Date
    public let photos: [Photo]
    public let timeline: [TimelineEntry]
    public let comments: [Comment]
    public let evidence: [Evidence]
    public let viewer: ViewerRights
}

public struct AIDraft: Codable, Hashable, Sendable {
    public var category: IssueCategory
    public var title: String
    public var description: String
    public var severity: Severity
    public var confidence: Double
    public var requiresHumanReview: Bool
    public init(category: IssueCategory, title: String, description: String, severity: Severity, confidence: Double, requiresHumanReview: Bool) {
        self.category = category; self.title = title; self.description = description
        self.severity = severity; self.confidence = confidence; self.requiresHumanReview = requiresHumanReview
    }
}

public struct DuplicateCandidate: Codable, Hashable, Sendable {
    public let complaint: ComplaintSummary
    public let score: Double
    public let distanceMeters: Int
}

public struct AnalysisJob: Codable, Sendable {
    public enum Status: String, Codable, Sendable { case queued = "QUEUED", processing = "PROCESSING", completed = "COMPLETED", failed = "FAILED" }
    public let id: String
    public let status: Status
    public let simulated: Bool
    public let photo: Photo?
    public let result: AIDraft?
    public let duplicates: [DuplicateCandidate]?
    public let notice: String?
    public let error: String?
}

public struct TextAnalysis: Codable, Sendable {
    public let result: AIDraft
    public let simulated: Bool
    public let notice: String?
}

public struct MapPoint: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let ticket: String
    public let title: String
    public let category: IssueCategory
    public let severity: Severity
    public let status: ComplaintStatus
    public let resolved: Bool
    public let lat: Double
    public let lng: Double
}

public struct ChatSource: Codable, Hashable, Sendable { public let title: String; public let url: String? }
public struct ChatReply: Codable, Hashable, Sendable {
    public let answer: String
    public let basis: String
    public let sources: [ChatSource]
    public let simulated: Bool
}
public struct ChatTurn: Codable, Hashable, Sendable {
    public let role: String
    public let content: String
    public init(role: String, content: String) { self.role = role; self.content = content }
}

public struct AppNotification: Codable, Hashable, Sendable, Identifiable {
    public let id: String
    public let title: String
    public let body: String
    public let complaintId: String?
    public var read: Bool
    public let createdAt: Date
}

public struct ContributionStats: Codable, Hashable, Sendable {
    public let reported: Int
    public let resolved: Int
    public let open: Int
    public let supportGiven: Int
    public let supportReceived: Int
}

public struct Page<T: Sendable>: Sendable {
    public let items: [T]
    public let page: Int
    public let totalPages: Int
    public init(items: [T], page: Int, totalPages: Int) { self.items = items; self.page = page; self.totalPages = totalPages }
    public var hasMore: Bool { page < totalPages }
}

public struct NewComplaint: Codable, Hashable, Sendable {
    public var title: String
    public var description: String
    public var category: IssueCategory
    public var severity: Severity
    public var lat: Double
    public var lng: Double
    public var address: String?
    public var photoIds: [String]
    public var analysisId: String?
    public var photosPublic: Bool
    public var channel: String
    public var clientRequestId: UUID
}
