import AppKit
import Foundation
import Observation
import TagwerkCore
@preconcurrency import TagwerkMCP

/// Steuerung von außen, z. B. vom Stream Deck: ein kleiner Zugang nur auf 127.0.0.1 mit eigenem Schlüssel.
/// Tasten lösen Aktionen aus, ohne dass Tagwerk nach vorne kommt; das Plugin liest den Stand für die Anzeige.
@MainActor
@Observable
final class ControlServer {
    static let tokenAccount = "control-token"
    static let defaultPort = 8766

    private(set) var status: String?
    private(set) var isRunning = false
    @ObservationIgnored private var listener: MCPHTTPListener?
    @ObservationIgnored private var cachedToken: String?

    var port: Int {
        let stored = UserDefaults.standard.integer(forKey: Preferences.controlPortKey)
        return (1024...65535).contains(stored) ? stored : Self.defaultPort
    }

    /// Geheimer Schlüssel; wird beim ersten Mal erzeugt.
    var token: String {
        if let cachedToken { return cachedToken }
        if let stored = Keychain.get(account: Self.tokenAccount), stored.count >= 16 {
            cachedToken = stored
            return stored
        }
        let fresh = RemoteAccess.makeToken()
        Keychain.set(fresh, account: Self.tokenAccount)
        cachedToken = fresh
        return fresh
    }

    func start(model: AppModel) {
        stop()
        let listener = MCPHTTPListener(handler: ControlHandler(token: token, model: model), port: UInt16(port))
        do {
            try listener.bind()
        } catch {
            status = "Nicht gestartet: \(error)"
            AppLog.warning("Steuerung", "Nicht gestartet: \(error)")
            return
        }
        self.listener = listener
        isRunning = true
        status = "Läuft auf 127.0.0.1:\(port)"
        AppLog.info("Steuerung", "Läuft auf Port \(port)")
        StreamDeckPlugin.syncInstalledConfig(token: token, port: port)
        Thread.detachNewThread {
            listener.serveUntilStopped()
        }
    }

    func stop() {
        listener?.stop()
        listener = nil
        isRunning = false
        status = nil
    }

    /// Adresse für eine Aktion, z. B. für die Stream-Deck-Aktion „Website“ (im Hintergrund).
    func url(for action: String) -> String {
        "http://127.0.0.1:\(port)" + ControlRoute.path(token: token, action: action)
    }

    /// Neuer Schlüssel: Alte Adressen und das Plugin brauchen ihn neu.
    func renewToken(model: AppModel) {
        let fresh = RemoteAccess.makeToken()
        Keychain.set(fresh, account: Self.tokenAccount)
        cachedToken = fresh
        if isRunning { start(model: model) }
    }
}

/// Beantwortet die Anfragen; die eigentliche Arbeit macht das Modell auf dem Hauptthread.
final class ControlHandler: HTTPResponding {
    private let token: String
    private weak var model: AppModel?

    init(token: String, model: AppModel) {
        self.token = token
        self.model = model
    }

    func respond(to request: HTTPRequest) -> HTTPResponse {
        guard let route = ControlRoute.parse(request, token: token) else {
            return HTTPResponse.text(404, "Not Found")
        }
        let body: Data? = DispatchQueue.main.sync {
            MainActor.assumeIsolated {
                guard let model = self.model else { return nil }
                let object: [String: Any]
                switch route {
                case .status:
                    object = model.controlStatus()
                case .tasks:
                    object = model.controlTasks()
                case .action(let name, let argument):
                    let message = model.performControl(name, argument: argument)
                    object = ["ok": message != nil, "meldung": message ?? "Unbekannt"]
                }
                return try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
            }
        }
        return ControlRoute.json(body ?? Data(#"{"ok":false}"#.utf8))
    }
}
