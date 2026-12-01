import Foundation

/// Steuerung von außen, z. B. vom Stream Deck: `GET /tagwerk/<schlüssel>/<aktion>` löst eine Aktion aus,
/// `GET /tagwerk/<schlüssel>/status` liefert den Stand als JSON, `…/aufgaben` die Aufgaben zur Auswahl.
/// Manche Aktionen nehmen ein Argument: `…/starten/<aufgaben-id>`. Ohne passenden Schlüssel: 404.
public enum ControlRoute: Equatable, Sendable {
    case status
    /// Aufgaben zum Auswählen (heute geplant und Standardaufgaben)
    case tasks
    case action(String, argument: String? = nil)

    /// Was eine Taste auslösen kann (Namen wie in der Adresse)
    public static let actions = [
        "timer", "stopp", "pause", "musik", "weiter", "erfassen", "fokus", "erledigt", "naechste", "pomodoro",
        "pomodoro-weiter", "oeffnen", "planen", "abschluss", "nachtragen",
    ]
    /// Aktionen mit Argument, z. B. `starten/<aufgaben-id>`
    public static let actionsWithArgument = ["starten"]

    public static func parse(_ request: HTTPRequest, token: String) -> ControlRoute? {
        guard request.method == "GET" || request.method == "POST", !token.isEmpty else { return nil }
        let path = request.path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? ""
        let parts = path.split(separator: "/").map(String.init)
        guard parts.count == 3 || parts.count == 4, parts[0] == "tagwerk",
              MCPHTTPHandler.constantTimeEqual(parts[1], token) else { return nil }
        let name = parts[2].lowercased()
        if parts.count == 4 {
            let argument = (parts[3].removingPercentEncoding ?? parts[3]).trimmingCharacters(in: .whitespaces)
            guard actionsWithArgument.contains(name), !argument.isEmpty, argument.count <= 64 else { return nil }
            return .action(name, argument: argument)
        }
        if name == "status" { return .status }
        if name == "aufgaben" { return .tasks }
        return actions.contains(name) ? .action(name) : nil
    }

    public static func path(token: String, action: String, argument: String? = nil) -> String {
        guard let argument else { return "/tagwerk/\(token)/\(action)" }
        let encoded = argument.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_."))) ?? argument
        return "/tagwerk/\(token)/\(action)/\(encoded)"
    }

    /// Inhalt von `config.js` im Stream-Deck-Plugin: Schlüssel und Port für diesen Mac, damit nichts einzutragen ist.
    public static func pluginConfigScript(token: String, port: Int) -> String {
        let object: [String: Any] = ["key": token, "port": port]
        let json = (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]))
            .map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return "// Von Tagwerk beim Installieren geschrieben: Schlüssel und Port für diesen Mac.\nvar TAGWERK_CONFIG = \(json);\n"
    }

    /// JSON-Antwort, auch für Seiten anderer Herkunft lesbar (das Stream-Deck-Plugin läuft als Webseite).
    public static func json(_ body: Data, status: Int = 200) -> HTTPResponse {
        HTTPResponse(
            status: status,
            headers: ["Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*"],
            body: body
        )
    }
}
