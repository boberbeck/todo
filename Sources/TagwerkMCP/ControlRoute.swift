import Foundation

/// Steuerung von außen, z. B. vom Stream Deck: `GET /tagwerk/<schlüssel>/<aktion>` löst eine Aktion aus,
/// `GET /tagwerk/<schlüssel>/status` liefert den Stand als JSON. Ohne passenden Schlüssel: 404.
public enum ControlRoute: Equatable, Sendable {
    case status
    case action(String)

    /// Was eine Taste auslösen kann (Namen wie in der Adresse)
    public static let actions = ["timer", "stopp", "pause", "musik", "weiter", "erfassen", "fokus", "erledigt", "naechste", "pomodoro"]

    public static func parse(_ request: HTTPRequest, token: String) -> ControlRoute? {
        guard request.method == "GET" || request.method == "POST", !token.isEmpty else { return nil }
        let parts = request.path.split(separator: "/").map(String.init)
        guard parts.count == 3, parts[0] == "tagwerk", MCPHTTPHandler.constantTimeEqual(parts[1], token) else { return nil }
        let name = parts[2].lowercased()
        if name == "status" { return .status }
        return actions.contains(name) ? .action(name) : nil
    }

    public static func path(token: String, action: String) -> String {
        "/tagwerk/\(token)/\(action)"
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
