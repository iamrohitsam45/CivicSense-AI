import Foundation

/// civicsense://complaint/<id>, civicsense://report, or the same paths on the web app's own domain.
public enum DeepLink: Equatable, Sendable {
    case complaint(String), report, activity

    public init?(url: URL, webHost: String? = nil) {
        var parts = url.pathComponents.filter { $0 != "/" }
        if url.scheme == "civicsense" {
            if let host = url.host { parts.insert(host, at: 0) }
        } else {
            guard url.scheme == "https", let webHost, url.host == webHost else { return nil }
            if parts.first == "app" { parts.removeFirst() }
        }
        switch (parts.first, parts.count) {
        case ("complaint", 2), ("complaints", 2), ("reports", 2):
            // Ids go into request paths, so nothing but an object id is accepted.
            let id = parts[1]
            guard id.count == 24, id.allSatisfy(\.isHexDigit) else { return nil }
            self = .complaint(id)
        case ("report", 1): self = .report
        case ("complaints", 1), ("activity", 1): self = .activity
        default: return nil
        }
    }
}
