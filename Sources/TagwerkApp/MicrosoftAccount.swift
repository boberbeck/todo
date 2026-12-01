import AppKit
import AuthenticationServices
import CryptoKit
import Foundation
import Observation
import TagwerkCore

/// Die Verbindung zu Microsoft 365 (Outlook): Anmeldung im Browser mit PKCE, Schlüssel im Schlüsselbund,
/// Zugriff auf Graph. Ab Werk aus; einschalten in Einstellungen › Outlook.
@MainActor
@Observable
final class MicrosoftAccount {
    static let shared = MicrosoftAccount()
    static let refreshTokenAccount = "microsoft-refresh-token"

    private(set) var isSigningIn = false
    private(set) var status: String?
    private(set) var settingsVersion = 0

    @ObservationIgnored private var tokens: GraphTokens?
    @ObservationIgnored private var session: ASWebAuthenticationSession?
    private let presenter = AuthPresenter()

    var isEnabled: Bool {
        _ = settingsVersion
        return UserDefaults.standard.bool(forKey: Preferences.outlookEnabledKey)
    }

    var config: GraphConfig {
        _ = settingsVersion
        return GraphConfig(
            tenant: UserDefaults.standard.string(forKey: Preferences.outlookTenantKey) ?? "",
            clientID: UserDefaults.standard.string(forKey: Preferences.outlookClientIDKey) ?? ""
        )
    }

    /// Angemeldet (und eingeschaltet)?
    var isConnected: Bool {
        _ = settingsVersion
        return isEnabled && Keychain.exists(account: Self.refreshTokenAccount)
    }

    /// Mit wem angemeldet (Adresse), zur Anzeige
    var accountName: String? {
        _ = settingsVersion
        return UserDefaults.standard.string(forKey: Preferences.outlookAccountNameKey)
    }

    func settingsChanged() {
        settingsVersion += 1
    }

    // MARK: Anmelden

    func signIn() async {
        let config = self.config
        guard config.isComplete else {
            status = "Erst Verzeichnis-ID und Anwendungs-ID eintragen (von der IT)."
            return
        }
        let verifier = Self.makeVerifier()
        let state = UUID().uuidString
        guard let url = MicrosoftGraph.authorizeURL(config: config, state: state, codeChallenge: Self.challenge(for: verifier)) else {
            status = "Die Anmeldeadresse ließ sich nicht bilden. Verzeichnis-ID prüfen."
            return
        }
        isSigningIn = true
        status = "Anmeldung im Browserfenster …"
        defer { isSigningIn = false }
        do {
            let code = try await authorize(url: url, state: state)
            let data = try await Self.send(MicrosoftGraph.tokenRequest(config: config, code: code, verifier: verifier))
            let fresh = try MicrosoftGraph.parseTokens(data, now: Date())
            store(fresh)
            if let me = try? await Self.send(MicrosoftGraph.meRequest(token: fresh.accessToken)),
               let name = MicrosoftGraph.parseDisplayName(me) {
                UserDefaults.standard.set(name, forKey: Preferences.outlookAccountNameKey)
            }
            status = "Angemeldet."
            AppLog.info("Outlook", "Angemeldet")
            settingsChanged()
        } catch {
            status = "Anmeldung fehlgeschlagen: \(Self.describe(error))"
            AppLog.warning("Outlook", "Anmeldung fehlgeschlagen: \(Self.describe(error))")
        }
    }

    func signOut() {
        Keychain.delete(account: Self.refreshTokenAccount)
        UserDefaults.standard.removeObject(forKey: Preferences.outlookAccountNameKey)
        tokens = nil
        status = "Abgemeldet."
        settingsChanged()
    }

    /// Öffnet die Anmeldung von Microsoft und wartet auf die Weiterleitung `tagwerk://auth?code=…`.
    private func authorize(url: URL, state: String) async throws -> String {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<String, Error>) in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: MicrosoftGraph.callbackScheme) { callback, error in
                if let error {
                    let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                    continuation.resume(throwing: cancelled ? GraphError("abgebrochen") : error)
                    return
                }
                let items = callback.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
                func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
                if let failure = value("error") {
                    continuation.resume(throwing: GraphError(value("error_description")?.components(separatedBy: .newlines).first ?? failure))
                } else if value("state") != state {
                    continuation.resume(throwing: GraphError("Die Antwort passte nicht zur Anfrage. Bitte noch einmal anmelden."))
                } else if let code = value("code") {
                    continuation.resume(returning: code)
                } else {
                    continuation.resume(throwing: GraphError("Keine Antwort von Microsoft."))
                }
            }
            session.presentationContextProvider = presenter
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            session.start()
        }
    }

    // MARK: Zugriff

    /// Gültiger Zugriffsschlüssel; wird bei Bedarf mit dem gespeicherten Schlüssel erneuert.
    func accessToken() async throws -> String {
        if let tokens, tokens.expiresAt > Date() { return tokens.accessToken }
        guard isEnabled else { throw GraphError("Die Outlook-Verbindung ist aus.") }
        guard let refresh = Keychain.get(account: Self.refreshTokenAccount), !refresh.isEmpty else {
            throw GraphError("Nicht bei Microsoft angemeldet.")
        }
        let data = try await Self.send(MicrosoftGraph.refreshRequest(config: config, refreshToken: refresh))
        let fresh = try MicrosoftGraph.parseTokens(data, now: Date())
        store(fresh)
        return fresh.accessToken
    }

    /// Graph-Anfrage mit frischem Zugriffsschlüssel.
    func get(_ build: (String) -> URLRequest) async throws -> Data {
        let token = try await accessToken()
        return try await Self.send(build(token))
    }

    private func store(_ fresh: GraphTokens) {
        tokens = fresh
        if let refresh = fresh.refreshToken, !refresh.isEmpty {
            Keychain.set(refresh, account: Self.refreshTokenAccount)
        }
    }

    static func send(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            throw GraphError(MicrosoftGraph.errorMessage(in: data) ?? "HTTP \(status)")
        }
        return data
    }

    static func describe(_ error: Error) -> String {
        (error as? GraphError)?.description ?? error.localizedDescription
    }

    // MARK: PKCE

    static func makeVerifier() -> String {
        let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return String((0..<64).map { _ in alphabet[Int.random(in: 0..<alphabet.count)] })
    }

    static func challenge(for verifier: String) -> String {
        let digest = SHA256.hash(data: Data(verifier.utf8))
        return Data(digest).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}

/// Fenster, über dem die Anmeldung erscheint.
final class AuthPresenter: NSObject, ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            NSApp.keyWindow ?? NSApp.windows.first { $0.isVisible } ?? ASPresentationAnchor()
        }
    }
}

/// Termine aus dem Outlook-Kalender (Microsoft 365) statt aus der Kalender-App. Lädt wochenweise im Hintergrund
/// und meldet sich, wenn etwas da ist; Zeitblöcke schreibt Tagwerk weiter über die Kalender-App.
@MainActor
final class OutlookCalendar: CalendarProviding {
    var onChange: (() -> Void)?
    private let account: MicrosoftAccount
    private var cache: [LocalDate: [CalendarEvent]] = [:]
    private var loadedAt: [LocalDate: Date] = [:]
    private var loading: Set<LocalDate> = []
    private(set) var lastError: String?

    init(account: MicrosoftAccount) {
        self.account = account
    }

    var access: CalendarAccess { account.isConnected ? .granted : .notDetermined }

    func requestAccess() async -> CalendarAccess { access }

    func calendars(modes: [String: CalendarDisplayMode]) -> [CalendarInfo] {
        guard account.isConnected else { return [] }
        return [CalendarInfo(id: "outlook", title: "Outlook-Kalender", sourceTitle: "Microsoft 365", mode: modes["outlook"] ?? .titled)]
    }

    func events(on day: LocalDate, modes: [String: CalendarDisplayMode]) -> [CalendarEvent] {
        guard account.isConnected else { return [] }
        let mode = modes["outlook"] ?? .titled
        guard mode != .hidden else { return [] }
        let week = Self.weekStart(of: day)
        if loadedAt[week].map({ Date().timeIntervalSince($0) > 300 }) ?? true {
            load(week: week)
        }
        return (cache[day] ?? []).map { event in
            var shown = event
            shown.showsTitle = event.showsTitle && mode == .titled
            return shown
        }
    }

    func blockTargets() -> [CalendarInfo] { [] }
    func saveBlock(title: String, start: Date, end: Date, existingID: String?, calendarID: String?) throws -> String? { existingID }
    func removeBlock(id: String) throws {}

    /// Lädt eine ganze Woche auf einmal.
    private func load(week: LocalDate) {
        guard !loading.contains(week) else { return }
        loading.insert(week)
        let start = week.startDate()
        let end = week.adding(days: 7).startDate()
        Task { @MainActor [weak self] in
            guard let self else { return }
            defer { self.loading.remove(week) }
            do {
                let data = try await self.account.get { MicrosoftGraph.calendarViewRequest(token: $0, start: start, end: end) }
                let events = try MicrosoftGraph.parseEvents(data)
                for offset in 0..<7 {
                    let day = week.adding(days: offset)
                    let interval = day.interval()
                    self.cache[day] = events
                        .filter { $0.start < interval.end && $0.end > interval.start }
                        .sorted { $0.start < $1.start }
                }
                self.loadedAt[week] = Date()
                self.lastError = nil
                self.onChange?()
            } catch {
                self.loadedAt[week] = Date()
                self.lastError = MicrosoftAccount.describe(error)
                AppLog.warning("Outlook", "Kalender nicht geladen: \(MicrosoftAccount.describe(error))")
            }
        }
    }

    func reset() {
        cache = [:]
        loadedAt = [:]
    }

    static func weekStart(of day: LocalDate) -> LocalDate {
        var calendar = Calendar(identifier: .iso8601)
        calendar.timeZone = .current
        let date = day.startDate()
        let monday = calendar.date(from: calendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)) ?? date
        return LocalDate(monday)
    }
}

/// Termine aus der Kalender-App oder aus Outlook, je nach Einstellung. Zeitblöcke gehen immer über die Kalender-App.
@MainActor
final class SourceSwitchingCalendar: CalendarProviding {
    let apple: CalendarProviding
    let outlook: OutlookCalendar
    private let account: MicrosoftAccount

    var onChange: (() -> Void)? {
        didSet {
            apple.onChange = { [weak self] in self?.onChange?() }
            outlook.onChange = { [weak self] in self?.onChange?() }
        }
    }

    init(apple: CalendarProviding, outlook: OutlookCalendar, account: MicrosoftAccount) {
        self.apple = apple
        self.outlook = outlook
        self.account = account
    }

    /// Outlook gewählt und angemeldet?
    var usesOutlook: Bool {
        UserDefaults.standard.string(forKey: Preferences.calendarSourceKey) == "outlook" && account.isConnected
    }

    private var current: CalendarProviding { usesOutlook ? outlook : apple }

    var access: CalendarAccess { current.access }
    func requestAccess() async -> CalendarAccess { await current.requestAccess() }
    func calendars(modes: [String: CalendarDisplayMode]) -> [CalendarInfo] { current.calendars(modes: modes) }
    func events(on day: LocalDate, modes: [String: CalendarDisplayMode]) -> [CalendarEvent] { current.events(on: day, modes: modes) }
    func blockTargets() -> [CalendarInfo] { apple.blockTargets() }
    func saveBlock(title: String, start: Date, end: Date, existingID: String?, calendarID: String?) throws -> String? {
        try apple.saveBlock(title: title, start: start, end: end, existingID: existingID, calendarID: calendarID)
    }
    func removeBlock(id: String) throws { try apple.removeBlock(id: id) }
}
