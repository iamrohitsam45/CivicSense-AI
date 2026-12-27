import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public enum APIError: Error, Equatable, LocalizedError {
    case offline
    case signedOut
    case server(status: Int, code: String, message: String)
    case badResponse

    public var errorDescription: String? {
        switch self {
        case .offline: localized("You are offline. Check your connection and try again.")
        case .signedOut: localized("Your session has ended. Sign in again.")
        case let .server(_, _, message): message
        case .badResponse: localized("The server sent an unexpected reply. Try again shortly.")
        }
    }
    /// Worth trying again later without any change by the user.
    public var isTemporary: Bool {
        switch self {
        case .offline, .badResponse: true
        case let .server(status, _, _): status == 429 || status >= 500
        case .signedOut: false
        }
    }
}

public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public struct URLSessionTransport: HTTPTransport, @unchecked Sendable {
    fileprivate let session: URLSession
    public init() {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 30
        // Tokens are handled explicitly and responses can hold personal data, so nothing is stored by the session.
        c.httpCookieStorage = nil
        c.urlCache = nil
        session = URLSession(configuration: c)
    }
    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        do {
            #if canImport(FoundationNetworking)
            let (data, response) = try await linuxData(for: request)
            #else
            let (data, response) = try await session.data(for: request)
            #endif
            guard let http = response as? HTTPURLResponse else { throw APIError.badResponse }
            return (data, http)
        } catch let e as URLError where e.code != .cancelled {
            throw APIError.offline
        }
    }
}

#if canImport(FoundationNetworking)
extension URLSessionTransport {
    /// Linux Foundation has no async variant. Used only when the package's tests run on Linux.
    private func linuxData(for request: URLRequest) async throws -> (Data, URLResponse) {
        try await withCheckedThrowingContinuation { k in
            session.dataTask(with: request) { data, response, error in
                if let data, let response { k.resume(returning: (data, response)) } else { k.resume(throwing: error ?? URLError(.unknown)) }
            }.resume()
        }
    }
}
#endif

/// Where tokens live. The app uses the Keychain; tests and previews use memory.
public protocol TokenStore: Sendable {
    func load() -> Tokens?
    func save(_ tokens: Tokens?)
}
public struct Tokens: Codable, Equatable, Sendable {
    public let access: String
    public let refresh: String
    public init(access: String, refresh: String) { self.access = access; self.refresh = refresh }
}
public final class MemoryTokenStore: TokenStore, @unchecked Sendable {
    private let lock = NSLock()
    private var value: Tokens?
    public init(_ value: Tokens? = nil) { self.value = value }
    public func load() -> Tokens? { lock.lock(); defer { lock.unlock() }; return value }
    public func save(_ tokens: Tokens?) { lock.lock(); defer { lock.unlock() }; value = tokens }
}

struct Envelope<T: Decodable>: Decodable {
    struct Meta: Decodable { let page: Int?; let totalPages: Int? }
    let data: T
    let meta: Meta?
}
private struct Failure: Decodable {
    struct Body: Decodable { let code: String; let message: String }
    let error: Body
}
struct Empty: Codable {}

public actor APIClient {
    public nonisolated let baseURL: URL
    private let transport: HTTPTransport
    private let tokens: TokenStore
    private var refreshing: Task<Tokens, Error>?
    private var onSignedOut: (@Sendable () -> Void)?

    public init(baseURL: URL, transport: HTTPTransport = URLSessionTransport(), tokens: TokenStore) {
        self.baseURL = baseURL
        self.transport = transport
        self.tokens = tokens
    }
    public func setSignedOutHandler(_ f: @escaping @Sendable () -> Void) { onSignedOut = f }
    public nonisolated var hasSession: Bool { tokens.load() != nil }
    func store(_ t: Tokens?) { tokens.save(t) }

    /// Photo links are relative when the API serves the files itself and absolute when object storage does.
    public nonisolated func resolve(_ link: String) -> URL? { URL(string: link, relativeTo: baseURL)?.absoluteURL }

    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .custom { decoder in
            let s = try decoder.singleValueContainer().decode(String.self)
            let f = ISO8601DateFormatter()
            f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = f.date(from: s) { return date }
            f.formatOptions = [.withInternetDateTime]
            if let date = f.date(from: s) { return date }
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Invalid date"))
        }
        return d
    }()

    func get<T: Decodable>(_ path: String, query: [String: String] = [:]) async throws -> T {
        try await envelope("GET", path, query: query).data
    }
    func page<T: Decodable & Sendable>(_ path: String, query: [String: String]) async throws -> Page<T> {
        let e: Envelope<[T]> = try await envelope("GET", path, query: query)
        return Page(items: e.data, page: e.meta?.page ?? 1, totalPages: e.meta?.totalPages ?? 1)
    }
    func send<T: Decodable>(_ method: String, _ path: String, body: some Encodable) async throws -> T {
        try await envelope(method, path, body: (try JSONEncoder().encode(body), "application/json")).data
    }
    func upload<T: Decodable>(_ path: String, jpeg: Data, fields: [String: String] = [:]) async throws -> T {
        let form = Multipart(jpeg: jpeg, fields: fields)
        return try await envelope("POST", path, body: (form.data, form.contentType)).data
    }
    /// The undecoded body of a response, for saving to a file.
    public func raw(_ path: String) async throws -> Data { try await perform("GET", path, query: [:], body: nil) }

    private func envelope<T: Decodable>(_ method: String, _ path: String, query: [String: String] = [:], body: (Data, String)? = nil) async throws -> Envelope<T> {
        let data = try await perform(method, path, query: query, body: body)
        do { return try Self.decoder.decode(Envelope<T>.self, from: data) } catch { throw APIError.badResponse }
    }

    private func perform(_ method: String, _ path: String, query: [String: String], body: (Data, String)?) async throws -> Data {
        let isAuth = path.hasPrefix("auth/")
        let current = tokens.load()
        var (data, http) = try await transport.send(request(method, path, query, body, token: current?.access))
        if http.statusCode == 401, !isAuth, let current, Self.failure(data)?.code != "INVALID_CREDENTIALS" {
            let fresh = try await refresh(replacing: current)
            (data, http) = try await transport.send(request(method, path, query, body, token: fresh.access))
        }
        guard (200 ..< 300).contains(http.statusCode) else {
            guard let f = Self.failure(data) else { throw APIError.badResponse }
            throw APIError.server(status: http.statusCode, code: f.code, message: f.message)
        }
        return data
    }

    /// Requests that fail together share one refresh. The server treats a second use of a refresh token as theft.
    private func refresh(replacing old: Tokens) async throws -> Tokens {
        if let refreshing { return try await refreshing.value }
        if let now = tokens.load(), now != old { return now }
        let task = Task { () throws -> Tokens in
            let body = try JSONEncoder().encode(["refreshToken": old.refresh])
            let (data, http) = try await self.transport.send(self.request("POST", "auth/refresh", [:], (body, "application/json"), token: nil))
            if http.statusCode == 200, let r = try? Self.decoder.decode(Envelope<AuthResult>.self, from: data), let refresh = r.data.refreshToken {
                let t = Tokens(access: r.data.accessToken, refresh: refresh)
                self.tokens.save(t)
                return t
            }
            // Only a clear refusal ends the session. A server fault must not sign people out.
            guard http.statusCode == 401 else { throw APIError.server(status: http.statusCode, code: "REFRESH_FAILED", message: localized("Could not reconnect. Try again shortly.")) }
            self.tokens.save(nil)
            self.onSignedOut?()
            throw APIError.signedOut
        }
        refreshing = task
        defer { refreshing = nil }
        return try await task.value
    }

    private static func failure(_ data: Data) -> Failure.Body? { try? JSONDecoder().decode(Failure.self, from: data).error }

    private func request(_ method: String, _ path: String, _ query: [String: String], _ body: (Data, String)?, token: String?) -> URLRequest {
        var c = URLComponents(url: baseURL.appendingPathComponent("api/v1/\(path)"), resolvingAgainstBaseURL: true)!
        if !query.isEmpty { c.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var r = URLRequest(url: c.url!)
        r.httpMethod = method
        r.setValue("ios", forHTTPHeaderField: "X-Client")
        if let token { r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let (data, type) = body {
            r.httpBody = data
            r.setValue(type, forHTTPHeaderField: "Content-Type")
        }
        return r
    }
}

struct Multipart {
    let data: Data
    let contentType: String
    init(jpeg: Data, fields: [String: String]) {
        let boundary = "civicsense-\(UUID().uuidString)"
        var d = Data()
        for (name, value) in fields.sorted(by: { $0.key < $1.key }) {
            d.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        d.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"image\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8))
        d.append(jpeg)
        d.append(Data("\r\n--\(boundary)--\r\n".utf8))
        data = d
        contentType = "multipart/form-data; boundary=\(boundary)"
    }
}
