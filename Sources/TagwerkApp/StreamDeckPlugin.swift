import AppKit
import Foundation
import TagwerkMCP

/// Das Tagwerk-Plugin für die Stream-Deck-App: liegt als Ordner in der App und wird beim Installieren mit
/// Schlüssel und Port dieses Macs (`config.js`) zu einer .streamDeckPlugin-Datei gepackt.
enum StreamDeckPlugin {
    static let folderName = "de.tagwerk.sdPlugin"

    /// Hier legt die Stream-Deck-App installierte Plugins ab.
    static var installedFolder: URL {
        FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/com.elgato.StreamDeck/Plugins/\(folderName)")
    }

    static var isInstalled: Bool {
        FileManager.default.fileExists(atPath: installedFolder.appendingPathComponent("manifest.json").path)
    }

    static var bundledFolder: URL? {
        Bundle.main.url(forResource: "de.tagwerk", withExtension: "sdPlugin")
    }

    enum Problem: Error, CustomStringConvertible {
        case notBundled
        case packing(String)

        var description: String {
            switch self {
            case .notBundled: return "Das Plugin liegt nicht in dieser Fassung von Tagwerk (selbst gebaut ohne scripts/make-app.sh?)."
            case .packing(let detail): return "Plugin nicht gepackt: \(detail)"
            }
        }
    }

    /// Packt das Plugin mit Schlüssel und Port zu einer .streamDeckPlugin-Datei (ZIP mit dem Plugin-Ordner).
    static func makePackage(token: String, port: Int) throws -> URL {
        guard let bundled = bundledFolder else { throw Problem.notBundled }
        let fileManager = FileManager.default
        let work = fileManager.temporaryDirectory.appendingPathComponent("tagwerk-streamdeck-\(UUID().uuidString)")
        let folder = work.appendingPathComponent(folderName)
        let package = work.appendingPathComponent("Tagwerk.streamDeckPlugin")
        do {
            try fileManager.createDirectory(at: work, withIntermediateDirectories: true)
            try fileManager.copyItem(at: bundled, to: folder)
            try ControlRoute.pluginConfigScript(token: token, port: port)
                .write(to: folder.appendingPathComponent("config.js"), atomically: true, encoding: .utf8)
        } catch {
            throw Problem.packing(error.localizedDescription)
        }
        let zip = Process()
        zip.executableURL = URL(fileURLWithPath: "/usr/bin/zip")
        zip.currentDirectoryURL = work
        zip.arguments = ["-qrX", package.path, folderName, "-x", "*.DS_Store"]
        do {
            try zip.run()
            zip.waitUntilExit()
        } catch {
            throw Problem.packing(error.localizedDescription)
        }
        guard zip.terminationStatus == 0, fileManager.fileExists(atPath: package.path) else {
            throw Problem.packing("zip endete mit \(zip.terminationStatus)")
        }
        return package
    }

    /// Ist das Plugin schon installiert, bekommt es Schlüssel und Port auch ohne neue Installation
    /// (wirkt, sobald die Stream-Deck-App das Plugin neu lädt).
    static func syncInstalledConfig(token: String, port: Int) {
        guard isInstalled else { return }
        let file = installedFolder.appendingPathComponent("config.js")
        let script = ControlRoute.pluginConfigScript(token: token, port: port)
        if let current = try? String(contentsOf: file, encoding: .utf8), current == script { return }
        do {
            try script.write(to: file, atomically: true, encoding: .utf8)
            AppLog.info("Steuerung", "Schlüssel und Port im installierten Stream-Deck-Plugin aktualisiert")
        } catch {
            AppLog.warning("Steuerung", "Stream-Deck-Plugin nicht aktualisiert: \(error.localizedDescription)")
        }
    }
}
