import Foundation
import TagwerkCore
import TagwerkMCP
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

// MCP-Server für Tagwerk. Claude Desktop oder Claude Code starten dieses Programm
// und sprechen über stdin/stdout mit ihm. Meldungen gehen nur nach stderr,
// damit stdout ausschließlich MCP-Nachrichten enthält.

func log(_ message: String) {
    FileHandle.standardError.write(Data("tagwerk-mcp: \(message)\n".utf8))
}

/// Pfad dieser Programmdatei (nicht über Bundle.main: das ist hier Tagwerk.app). Claude startet sie mit vollem Pfad.
func executablePath() -> String? {
    guard let raw = CommandLine.arguments.first, !raw.isEmpty, let resolved = realpath(raw, nil) else { return nil }
    defer { free(resolved) }
    return String(cString: resolved)
}

/// Welche Datei gerade unter dem Pfad liegt (Inode) und wann sie zuletzt geändert wurde.
func fileIdentity(_ path: String) -> (inode: UInt64, changed: Int)? {
    var info = stat()
    guard stat(path, &info) == 0, UInt32(info.st_mode) & UInt32(S_IFMT) == UInt32(S_IFREG) else { return nil }
    #if canImport(Darwin)
    return (UInt64(info.st_ino), Int(info.st_ctimespec.tv_sec))
    #else
    return (UInt64(info.st_ino), Int(info.st_ctim.tv_sec))
    #endif
}

func isQuarantined(_ path: String) -> Bool {
    #if canImport(Darwin)
    return getxattr(path, "com.apple.quarantine", nil, 0, 0, 0) >= 0
    #else
    return false
    #endif
}

let environment = ProcessInfo.processInfo.environment
let databaseURL: URL
if let path = environment["TAGWERK_DB"], !path.isEmpty {
    databaseURL = URL(fileURLWithPath: (path as NSString).expandingTildeInPath)
} else {
    databaseURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("Tagwerk", isDirectory: true)
        .appendingPathComponent("tagwerk.sqlite")
}

// Übergabe von der vorigen Fassung nach einem Update (siehe switchVersion)
let handedOver = environment["TAGWERK_MCP_PENDING"].flatMap { Data(base64Encoded: $0) } ?? Data()
let switched = environment["TAGWERK_MCP_SWITCHED"] == "1"
unsetenv("TAGWERK_MCP_PENDING")
unsetenv("TAGWERK_MCP_SWITCHED")

let ownPath = executablePath()
let startIdentity = ownPath.flatMap(fileIdentity)
var switchFailed = false

/// Nach einem Update von Tagwerk liegt unter demselben Pfad eine neue Programmdatei. Statt mit der alten Fassung
/// weiterzulaufen (bis Claude Desktop neu startet), wechselt der Server vor der nächsten Nachricht auf die neue:
/// gleicher Prozess, gleiche Verbindung zu Claude, die ungelesene Eingabe geht mit. Kehrt nur zurück, wenn es nicht geht.
func switchVersion(pending: Data) -> Bool {
    guard !switchFailed, let path = ownPath, let start = startIdentity,
          let current = fileIdentity(path), current.inode != start.inode else { return false }
    // Erst, wenn das Update fertig ist: Datei seit 10 Sekunden unverändert, ausführbar, ohne Quarantäne
    guard Int(Date().timeIntervalSince1970) - current.changed >= 10, access(path, X_OK) == 0, !isQuarantined(path),
          pending.count <= 200_000 else { return false }
    log("neue Fassung von Tagwerk gefunden, wechsle ohne Neustart von Claude")
    setenv("TAGWERK_MCP_PENDING", pending.base64EncodedString(), 1)
    setenv("TAGWERK_MCP_SWITCHED", "1", 1)
    var arguments: [UnsafeMutablePointer<CChar>?] = [strdup(path)]
    for argument in CommandLine.arguments.dropFirst() { arguments.append(strdup(argument)) }
    arguments.append(nil)
    _ = execv(path, &arguments)
    // Nur bei einem Fehler geht es hier weiter: mit dieser Fassung bleiben
    log("Wechsel auf die neue Fassung ging nicht: \(String(cString: strerror(errno)))")
    for argument in arguments { free(argument) }
    unsetenv("TAGWERK_MCP_PENDING")
    unsetenv("TAGWERK_MCP_SWITCHED")
    switchFailed = true
    return false
}

do {
    let store = try SQLiteStore(url: databaseURL)
    // Liegt der Server in Tagwerk.app, gehört er zum Bundle der App und liest ihre Einstellungen direkt.
    let appID = "local.tagwerk.app"
    let defaults = Bundle.main.bundleIdentifier == appID ? UserDefaults.standard : UserDefaults(suiteName: appID)
    let tools = TagwerkTools(store: store, defaults: defaults)
    // Stand der App, zu der dieser Server gehört (steht beim Bau in Info.plist)
    let info = Bundle.main.infoDictionary ?? [:]
    let short = info["CFBundleShortVersionString"] as? String ?? "0.1"
    let build = info["CFBundleVersion"] as? String
    let version = build.map { "\(short) (\($0))" } ?? short
    let server = MCPServer(tools: tools, serverVersion: version)
    let arguments = CommandLine.arguments
    if let flag = arguments.firstIndex(of: "--http") {
        // Über HTTP für Claude im Browser und auf dem Handy (über einen Tunnel). Nur 127.0.0.1.
        let port = arguments.indices.contains(flag + 1) ? UInt16(arguments[flag + 1]) ?? 8765 : 8765
        guard let token = environment["TAGWERK_HTTP_TOKEN"], token.count >= 16 else {
            log("TAGWERK_HTTP_TOKEN fehlt oder ist zu kurz (mindestens 16 Zeichen).")
            exit(2)
        }
        let listener = MCPHTTPListener(handler: MCPHTTPHandler(server: server, token: token), port: port)
        do {
            try listener.bind()
        } catch {
            log("\(error)")
            exit(3)
        }
        log("bereit über HTTP auf http://127.0.0.1:\(port)\(MCPHTTPHandler.path(token: "…")), Stand \(version), Daten: \(databaseURL.path)")
        listener.run()
    }
    log("bereit\(switched ? " nach Update" : ""), Stand \(version), Daten: \(databaseURL.path)")
    server.run(pending: handedOver, announceToolsChanged: switched, switchVersion: switchVersion(pending:))
} catch {
    log("Datenbank lässt sich nicht öffnen: \(error)")
    exit(1)
}
