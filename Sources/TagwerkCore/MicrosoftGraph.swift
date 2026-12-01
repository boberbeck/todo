import Foundation

/// Zugang zu Microsoft 365 (Outlook) über Microsoft Graph: Anmeldung mit PKCE (ohne Geheimnis, die App ist ein
/// „öffentlicher Client“), markierte Mails und Termine. Nur lesend; die App-Registrierung legt die IT an.
public struct GraphConfig: Equatable, Sendable {
    /// Verzeichnis (Tenant): ID oder Domain, z. B. „firma.onmicrosoft.com“
    public var tenant: String
    /// Anwendungs-ID (Client-ID) aus der App-Registrierung
    public var clientID: String

    public init(tenant: String, clientID: String) {
        self.tenant = tenant
        self.clientID = clientID
    }

    public var trimmedTenant: String { tenant.trimmingCharacters(in: .whitespacesAndNewlines) }
    public var trimmedClientID: String { clientID.trimmingCharacters(in: .whitespacesAndNewlines) }
    public var isComplete: Bool { !trimmedTenant.isEmpty && !trimmedClientID.isEmpty }
}

public struct GraphTokens: Equatable, Sendable {
    public var accessToken: String
    public var refreshToken: String?
    public var expiresAt: Date

    public init(accessToken: String, refreshToken: String?, expiresAt: Date) {
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.expiresAt = expiresAt
    }
}

/// Eine Mail, wie Tagwerk sie für Aufgaben braucht (ohne Inhalt).
public struct GraphMessage: Equatable, Sendable {
    public var id: String
    public var subject: String
    public var fromName: String?
    public var fromAddress: String?
    public var received: Date?
    public var webLink: String?
    public var isFlagged: Bool

    public init(id: String, subject: String, fromName: String? = nil, fromAddress: String? = nil,
                received: Date? = nil, webLink: String? = nil, isFlagged: Bool = true) {
        self.id = id
        self.subject = subject
        self.fromName = fromName
        self.fromAddress = fromAddress
        self.received = received
        self.webLink = webLink
        self.isFlagged = isFlagged
    }
}

public struct GraphError: Error, CustomStringConvertible, Equatable {
    public let description: String
    public init(_ description: String) { self.description = description }
}

public enum MicrosoftGraph {
    /// Weiterleitung nach der Anmeldung; so in der App-Registrierung eintragen (Plattform „Mobile und Desktop“).
    public static let redirectURI = "tagwerk://auth"
    public static let callbackScheme = "tagwerk"
    /// Nur so viel wie nötig: Profil, Mails ohne Inhalt, Termine ohne Inhalt, und angemeldet bleiben.
    public static let scopes = ["offline_access", "User.Read", "Mail.ReadBasic", "Calendars.ReadBasic"]
    static let graphBase = "https://graph.microsoft.com/v1.0"

    // MARK: Anmeldung

    public static func authorizeURL(config: GraphConfig, state: String, codeChallenge: String) -> URL? {
        var components = URLComponents(string: "https://login.microsoftonline.com/\(config.trimmedTenant)/oauth2/v2.0/authorize")
        components?.queryItems = [
            URLQueryItem(name: "client_id", value: config.trimmedClientID),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "response_mode", value: "query"),
            URLQueryItem(name: "scope", value: scopes.joined(separator: " ")),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "code_challenge", value: codeChallenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "prompt", value: "select_account"),
        ]
        return components?.url
    }

    public static func tokenRequest(config: GraphConfig, code: String, verifier: String) -> URLRequest {
        tokenEndpoint(config, form: [
            ("client_id", config.trimmedClientID),
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", redirectURI),
            ("code_verifier", verifier),
            ("scope", scopes.joined(separator: " ")),
        ])
    }

    public static func refreshRequest(config: GraphConfig, refreshToken: String) -> URLRequest {
        tokenEndpoint(config, form: [
            ("client_id", config.trimmedClientID),
            ("grant_type", "refresh_token"),
            ("refresh_token", refreshToken),
            ("scope", scopes.joined(separator: " ")),
        ])
    }

    private static func tokenEndpoint(_ config: GraphConfig, form: [(String, String)]) -> URLRequest {
        var request = URLRequest(url: URL(string: "https://login.microsoftonline.com/\(config.trimmedTenant)/oauth2/v2.0/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = form.map { "\($0.0)=\(formEncode($0.1))" }.joined(separator: "&").data(using: .utf8)
        return request
    }

    static func formEncode(_ value: String) -> String {
        let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return value.addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
    }

    public static func parseTokens(_ data: Data, now: Date) throws -> GraphTokens {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw GraphError("Unerwartete Antwort bei der Anmeldung.")
        }
        guard let access = root["access_token"] as? String, !access.isEmpty else {
            throw GraphError(errorMessage(in: data) ?? "Anmeldung abgelehnt.")
        }
        let seconds = (root["expires_in"] as? Double) ?? Double(root["expires_in"] as? Int ?? 3600)
        return GraphTokens(
            accessToken: access,
            refreshToken: root["refresh_token"] as? String,
            expiresAt: now.addingTimeInterval(max(60, seconds - 120))
        )
    }

    /// Fehlertext aus einer Antwort von Microsoft (Anmeldung oder Graph).
    public static func errorMessage(in data: Data) -> String? {
        guard let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return nil }
        if let description = root["error_description"] as? String {
            // „AADSTS65001: The user or administrator has not consented …\r\nTrace ID: …“ → nur die erste Zeile
            return description.components(separatedBy: CharacterSet.newlines).first
        }
        if let error = root["error"] as? [String: Any] {
            let code = error["code"] as? String
            let message = error["message"] as? String
            return [code, message].compactMap { $0 }.joined(separator: ": ")
        }
        return root["error"] as? String
    }

    // MARK: Graph

    public static func meRequest(token: String) -> URLRequest {
        graphRequest(path: "/me", query: [URLQueryItem(name: "$select", value: "displayName,mail,userPrincipalName")], token: token)
    }

    /// Markierte Mails („Zur Nachverfolgung“). Sortiert wird in Tagwerk (Filter und Sortierung zusammen lehnt Graph oft ab).
    public static func flaggedMailRequest(token: String, top: Int = 50) -> URLRequest {
        graphRequest(path: "/me/messages", query: [
            URLQueryItem(name: "$filter", value: "flag/flagStatus eq 'flagged'"),
            URLQueryItem(name: "$select", value: "id,subject,from,receivedDateTime,webLink,flag"),
            URLQueryItem(name: "$top", value: String(top)),
        ], token: token)
    }

    /// Termine im Hauptkalender in einem Zeitraum, Zeiten in UTC.
    public static func calendarViewRequest(token: String, start: Date, end: Date) -> URLRequest {
        var request = graphRequest(path: "/me/calendarView", query: [
            URLQueryItem(name: "startDateTime", value: iso(start)),
            URLQueryItem(name: "endDateTime", value: iso(end)),
            URLQueryItem(name: "$select", value: "id,subject,start,end,isAllDay,showAs,sensitivity,isCancelled"),
            URLQueryItem(name: "$top", value: "250"),
        ], token: token)
        request.setValue("outlook.timezone=\"UTC\"", forHTTPHeaderField: "Prefer")
        return request
    }

    static func graphRequest(path: String, query: [URLQueryItem], token: String) -> URLRequest {
        var components = URLComponents(string: graphBase + path)!
        components.queryItems = query
        // „+“ würde sonst als Leerzeichen gelesen
        components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        var request = URLRequest(url: components.url!)
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }

    public static func parseDisplayName(_ data: Data) -> String? {
        guard let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return nil }
        return (root["mail"] as? String) ?? (root["userPrincipalName"] as? String) ?? (root["displayName"] as? String)
    }

    public static func parseMessages(_ data: Data) throws -> [GraphMessage] {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let values = root["value"] as? [[String: Any]] else {
            throw GraphError(errorMessage(in: data) ?? "Unerwartete Antwort von Outlook.")
        }
        return values.compactMap { item in
            guard let id = item["id"] as? String else { return nil }
            let from = (item["from"] as? [String: Any])?["emailAddress"] as? [String: Any]
            let flag = (item["flag"] as? [String: Any])?["flagStatus"] as? String
            return GraphMessage(
                id: id,
                subject: (item["subject"] as? String) ?? "",
                fromName: from?["name"] as? String,
                fromAddress: from?["address"] as? String,
                received: (item["receivedDateTime"] as? String).flatMap(parseISO),
                webLink: item["webLink"] as? String,
                isFlagged: flag.map { $0 == "flagged" } ?? true
            )
        }
    }

    public static func parseEvents(_ data: Data) throws -> [CalendarEvent] {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let values = root["value"] as? [[String: Any]] else {
            throw GraphError(errorMessage(in: data) ?? "Unerwartete Antwort vom Outlook-Kalender.")
        }
        return values.compactMap { item in
            guard let id = item["id"] as? String,
                  (item["isCancelled"] as? Bool) != true,
                  let start = ((item["start"] as? [String: Any])?["dateTime"] as? String).flatMap(parseGraphDateTime),
                  let end = ((item["end"] as? [String: Any])?["dateTime"] as? String).flatMap(parseGraphDateTime) else { return nil }
            let isPrivate = (item["sensitivity"] as? String).map { $0 == "private" || $0 == "confidential" } ?? false
            return CalendarEvent(
                id: "outlook:\(id)",
                title: (item["subject"] as? String) ?? "",
                start: start,
                end: end,
                isAllDay: (item["isAllDay"] as? Bool) ?? false,
                calendarID: "outlook",
                calendarTitle: "Outlook",
                showsTitle: !isPrivate
            )
        }
    }

    // MARK: Zeit

    static func iso(_ date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.string(from: date)
    }

    /// „2026-12-01T09:12:00Z“ (auch mit Sekundenbruchteilen)
    static func parseISO(_ text: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        if let date = formatter.date(from: text) { return date }
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: text)
    }

    /// Graph liefert „2026-12-01T09:00:00.0000000“ in der angefragten Zone (hier UTC).
    static func parseGraphDateTime(_ text: String) -> Date? {
        let base = String(text.prefix(19))
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        return formatter.date(from: base)
    }
}

/// Aus markierten Mails werden Aufgaben im Eingang: einmal je Mail, auch wenn man die Aufgabe später löscht.
public enum MailImport {
    public static func newTasks(from messages: [GraphMessage], existing: [TaskItem], alreadyImported: Set<String>, now: Date) -> [TaskItem] {
        let known = Set(existing.filter { $0.source == .mail }.compactMap(\.externalID)).union(alreadyImported)
        var seen = Set<String>()
        return messages
            .filter { $0.isFlagged && !known.contains($0.id) && seen.insert($0.id).inserted }
            .sorted { ($0.received ?? .distantPast) > ($1.received ?? .distantPast) }
            .map { message in
                let subject = EmailHeaderParser.decodeHeaderValue(message.subject).trimmingCharacters(in: .whitespacesAndNewlines)
                let sender = message.fromName.flatMap { $0.isEmpty ? nil : $0 } ?? message.fromAddress
                return TaskItem(
                    title: subject.isEmpty ? "Mail ohne Betreff" : subject,
                    notes: sender.map { "Von: \($0)" } ?? "",
                    source: .mail,
                    externalID: message.id,
                    externalURL: message.webLink,
                    createdAt: message.received ?? now
                )
            }
    }
}
