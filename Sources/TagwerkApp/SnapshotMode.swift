import AppKit
import SwiftUI
import TagwerkCore

/// Screenshot-Modus für die CI.
///
/// Start mit `-TagwerkSnapshotDir /pfad` (oder Umgebungsvariable `TAGWERK_SNAPSHOT_DIR`).
/// Die App zeigt nacheinander jeden Bildschirm hell und dunkel und legt jeweils eine Datei `.ready`
/// mit Name und Fensternummer ab. Das CI-Skript fotografiert das Fenster mit `screencapture -l`
/// und löscht die Datei. Antwortet niemand, zeichnet die App das Fenster selbst.
enum SnapshotMode {
    static var directory: URL? {
        let environment = ProcessInfo.processInfo.environment["TAGWERK_SNAPSHOT_DIR"]
        let argument = UserDefaults.standard.string(forKey: "TagwerkSnapshotDir")
        guard let path = environment ?? argument, !path.isEmpty else { return nil }
        return URL(fileURLWithPath: path, isDirectory: true)
    }

    /// Beispieldaten statt der echten Datenbank.
    static var usesDemoData: Bool {
        directory != nil
            || ProcessInfo.processInfo.environment["TAGWERK_DEMO"] == "1"
            || UserDefaults.standard.bool(forKey: "TagwerkDemo")
    }

    @MainActor
    static func run(model: AppModel, into directory: URL, openSettings: () -> Void, openWindow: (String) -> Void) async {
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        // Beispielwerte für die Einstellungen; `register` schreibt nichts dauerhaft.
        UserDefaults.standard.register(defaults: [
            Preferences.meBaseURLKey: "https://helpdesk.example.com",
            Preferences.meTechnicianKey: "301",
        ])
        try? await Task.sleep(for: .seconds(2))

        guard let window = NSApp.windows.first(where: { $0.isVisible && $0.frame.width >= 600 }) else {
            print("Snapshot: kein Fenster gefunden")
            finish(in: directory)
            return
        }
        if let visible = (window.screen ?? NSScreen.main)?.visibleFrame {
            let width = min(1280, visible.width)
            let height = min(800, visible.height)
            let frame = NSRect(x: visible.midX - width / 2, y: visible.midY - height / 2, width: width, height: height)
            window.setFrame(frame, display: true)
        }
        NSApp.activate()
        window.makeKeyAndOrderFront(nil)

        // Musik im Fokus mit Beispielwerten, ohne die Musik-App anzusprechen
        model.music.isDemo = true
        model.music.selectedPlaylist = "Fokus am Morgen"
        // Unteraufgaben der Beispielaufgaben aufgeklappt zeigen
        model.expandedTaskIDs = Set(model.tasks.filter { task in
            !model.subtasks(of: task.id).isEmpty && (task.title.hasPrefix("Angebot Wartung") || task.title.hasPrefix("Kritische"))
        }.map(\.id))

        var screens: [(name: String, item: SidebarItem)] = [
            ("start", .today),
            ("plan", .week),
            ("kalender", .calendar),
            ("fokus", .focus),
            ("kunden", .customers),
            ("ziele", .goals),
            ("rueckblick", .review),
            ("tagesplanung", .planning),
            ("tagesabschluss", .close),
        ]
        let richest = model.activeCustomers.max { lhs, rhs in
            model.customerTasks(lhs.id, done: false).count < model.customerTasks(rhs.id, done: false).count
        }
        if let customer = richest {
            screens.insert(("kunde", .customer(customer.id)), at: 5)
        }

        // Pomodoro: zweite Runde läuft, noch gut zwölf Minuten
        UserDefaults.standard.register(defaults: [Preferences.pomodoroEnabledKey: true])
        model.pomodoro = PomodoroState(phase: .work, phaseStart: Date().addingTimeInterval(-12.5 * 60), completedInSet: 1, taskID: model.runningTask?.id)

        for screen in screens {
            model.selection = screen.item
            try? await Task.sleep(for: .seconds(1.5))
            await capture(window, name: screen.name, in: directory)
        }

        // Pomodoro-Pause im Fokus
        model.pomodoro = PomodoroState(phase: .shortBreak, phaseStart: Date().addingTimeInterval(-88), completedInSet: 2, taskID: model.runningTask?.id)
        model.selection = .focus
        try? await Task.sleep(for: .seconds(1.5))
        await capture(window, name: "fokus-pause", in: directory)
        model.pomodoro = nil

        // Klangwelt im Fokus (läuft, Stimmung je nach Tageszeit)
        model.music.showDemoSoundscape()
        try? await Task.sleep(for: .seconds(1.2))
        await capture(window, name: "fokus-klangwelt", in: directory)

        // Musikauswahl im Fokus, jeder Reiter einzeln (Beispiel-Verlauf für YouTube)
        model.music.youtubeHistory = [
            YouTubeHistoryEntry(link: "https://youtu.be/aaaaaaaaaaa", title: "Ruhiger Jazz zum Arbeiten", lastPlayed: Date().addingTimeInterval(-3 * 3600)),
            YouTubeHistoryEntry(link: "https://youtu.be/bbbbbbbbbbb", title: "Regen und Klavier, 3 Stunden", lastPlayed: Date().addingTimeInterval(-26 * 3600)),
            YouTubeHistoryEntry(link: "https://youtu.be/ccccccccccc", title: "Ambient für tiefe Konzentration", lastPlayed: Date().addingTimeInterval(-4 * 86400)),
        ]
        model.music.showsPicker = true
        for (tab, name) in [(MusicSource.soundscape, "musik-klangwelt"), (.radio, "musik-radio"), (.appleMusic, "musik-applemusic"), (.spotify, "musik-spotify"), (.youtube, "musik-youtube")] {
            model.music.pickerTab = tab
            try? await Task.sleep(for: .seconds(1.2))
            let popover = NSApp.windows.first { $0.isVisible && String(describing: type(of: $0)).contains("Popover") }
            await capture(popover ?? window, name: name, in: directory)
        }
        model.music.showsPicker = false
        try? await Task.sleep(for: .seconds(0.5))

        // Aufgabenfenster mit Unteraufgaben
        if let offer = model.todayTasks.first(where: { !model.subtasks(of: $0.id).isEmpty && $0.title.hasPrefix("Angebot") }) {
            model.selection = .today
            model.detailTaskID = offer.id
            try? await Task.sleep(for: .seconds(1.5))
            await capture(window.attachedSheet ?? window, name: "aufgabe", in: directory)
            model.detailTaskID = nil
            try? await Task.sleep(for: .seconds(0.8))
        }

        // Unteraufgaben einzeln planen: auf einen anderen Tag, dann zurück auf den Tag der Aufgabe (wieder darunter)
        if let offer = model.tasks.first(where: { $0.title == "Angebot Wartungsvertrag" }),
           let licenses = model.subtasks(of: offer.id).first(where: { $0.title == "Lizenzen prüfen" }) {
            let tomorrow = model.today.adding(days: 1)
            let orderBefore = model.subtasks(of: offer.id).map(\.title)
            model.plan(licenses.id, for: tomorrow)
            let onTomorrow = model.dayTasks(tomorrow).contains { $0.id == licenses.id }
            let orderKept = model.subtasks(of: offer.id).map(\.title) == orderBefore
            log("Unteraufgabe einzeln geplant: steht morgen \(onTomorrow ? "ja" : "nein"), Reihenfolge unter der Aufgabe \(orderKept ? "gleich" : "geändert")")
            model.move(licenses.id, to: offer.plannedDate ?? model.today, before: nil)
            log("Zurück auf den Tag der Aufgabe: eigener Tag \(model.task(licenses.id)?.plannedDate?.string ?? "keiner"), auf Start als eigene Karte \(model.todayTasks.contains { $0.id == licenses.id } ? "ja" : "nein")")
        }

        // Tagesabschluss weiter unten: Unteraufgaben am selben Ticket als ein Worklog
        model.selection = .close
        try? await Task.sleep(for: .seconds(1.5))
        for line in model.closeLines(for: model.today) where line.isCombined {
            log("Tagesabschluss zusammengefasst: \(line.displayTitle), \(line.parts.count) Teile, \(line.minutes) Min., Worklog: \(line.worklogDescription.replacingOccurrences(of: "\n", with: " | "))")
        }
        scrollToBottom(in: window)
        try? await Task.sleep(for: .seconds(0.8))
        await capture(window, name: "tagesabschluss-unteraufgaben", in: directory)

        // Meeting-Fenster: Kunde, Transkript, Aufgaben daraus, Claude Code
        if let meeting = model.meetings.first {
            model.selection = .today
            model.meetingContext = MeetingContext(meeting: meeting)
            try? await Task.sleep(for: .seconds(1.5))
            await capture(window.attachedSheet ?? window, name: "meeting", in: directory)
            log("Meeting: \(meeting.title), Aufgaben daraus \(model.tasks(fromMeeting: meeting.id).count), Kunde \(model.customer(meeting.customerID)?.name ?? "keiner")")
            model.meetingContext = nil
            try? await Task.sleep(for: .seconds(0.8))
        }
        // Kunde mit Ordner für Claude Code
        if let customer = model.customers.first(where: { $0.folderPath != nil }) {
            model.selection = .customer(customer.id)
            try? await Task.sleep(for: .seconds(1.2))
            await capture(window, name: "kunde-ordner", in: directory)
        }

        // Neue Aufgabe direkt im Kalender beschriften
        model.selection = .calendar
        try? await Task.sleep(for: .seconds(1.2))
        model.calendarNewSlot = model.proposedSlot(near: Date().addingTimeInterval(-75 * 60))
        try? await Task.sleep(for: .seconds(1.5))
        log("Neue Aufgabe im Kalender: \(model.calendarNewSlot == nil ? "zu" : "offen")")
        await capture(window, name: "kalender-neu", in: directory)
        model.calendarNewSlot = nil
        try? await Task.sleep(for: .seconds(0.5))

        // Dasselbe im Tageskalender auf Start
        model.selection = .today
        try? await Task.sleep(for: .seconds(1.2))
        model.calendarNewSlot = model.proposedSlot(near: Date().addingTimeInterval(-75 * 60))
        try? await Task.sleep(for: .seconds(1.5))
        await capture(window, name: "start-neu", in: directory)
        model.calendarNewSlot = nil
        try? await Task.sleep(for: .seconds(0.5))

        // Erfasste Zeit im Kalender bearbeiten
        if let entry = model.entriesToday.first(where: { $0.end != nil }) {
            model.selection = .calendar
            try? await Task.sleep(for: .seconds(1))
            model.editingEntry = entry
            try? await Task.sleep(for: .seconds(1.5))
            await capture(window.attachedSheet ?? window, name: "zeit-bearbeiten", in: directory)
            model.editingEntry = nil
            try? await Task.sleep(for: .seconds(0.8))
        }

        // ganzer Bildschirm mit Menüleisten-Uhr
        model.selection = .today
        try? await Task.sleep(for: .seconds(1))
        await capture(nil, name: "bildschirm", in: directory)

        // Schnell erfassen
        if let panel = model.showQuickCapture() {
            try? await Task.sleep(for: .seconds(1))
            await capture(panel, name: "schnellerfassen", in: directory)
            model.hideQuickCapture()
        }

        // Nachfrage nach einer Pause
        model.selection = .today
        if let running = model.runningEntry, let taskID = running.taskID {
            model.idlePrompt = IdlePrompt(start: Date().addingTimeInterval(-25 * 60), end: Date(), taskID: taskID)
            try? await Task.sleep(for: .seconds(1.5))
            await capture(window.attachedSheet ?? window, name: "leerlauf", in: directory)
            model.idlePrompt = nil
            try? await Task.sleep(for: .seconds(0.5))
        }

        // Mittagspause nachtragen (heute schon eine da: die letzte halbe Stunde, schneidet die laufende Arbeit an)
        model.selection = .today
        model.beginBreakEntry()
        try? await Task.sleep(for: .seconds(1.5))
        await capture(window.attachedSheet ?? window, name: "pause-nachtragen", in: directory)
        model.breakDraft = nil
        try? await Task.sleep(for: .seconds(0.8))

        // Mittagspause läuft: Fokus und Leiste oben, danach weiter mit derselben Aufgabe
        if model.runningEntry != nil {
            model.startBreak()
            model.selection = .focus
            try? await Task.sleep(for: .seconds(1.5))
            await capture(window, name: "fokus-pause-laeuft", in: directory)
            model.selection = .today
            try? await Task.sleep(for: .seconds(1.2))
            await capture(window, name: "start-pause-laeuft", in: directory)
            model.endBreak(resume: true)
            try? await Task.sleep(for: .seconds(0.5))
        }

        // Befehlszeile: ohne Eingabe (Timer läuft), mit Eingabe, dann ausgeführt. Jeder Befehl wird im Protokoll geprüft.
        model.selection = .today
        try? await Task.sleep(for: .seconds(0.8))
        model.openCommandBar()
        try? await Task.sleep(for: .seconds(1.5))
        await capture(window, name: "befehlszeile", in: directory)
        model.commandQuery = "45m Telefonat Müller"
        try? await Task.sleep(for: .seconds(1.2))
        await capture(window, name: "befehlszeile-nachtragen", in: directory)
        model.commandQuery = "seit 9:30 Angebot"
        try? await Task.sleep(for: .seconds(1.2))
        await capture(window, name: "befehlszeile-seit", in: directory)
        model.commandQuery = "morgen Rechnung prüfen 30m"
        try? await Task.sleep(for: .seconds(1.2))
        await capture(window, name: "befehlszeile-anlegen", in: directory)
        model.showsCommandBar = false

        for query in ["45m Telefonat Müller", "morgen Rechnung prüfen 30m", "Mittag", "weiter", "orga", "vpn", "wechseln zu angebot", "fertig", "kalender"] {
            let suggestions = model.commandSuggestions(for: query)
            guard let first = suggestions.first else {
                log("Befehl „\(query)“: kein Vorschlag")
                continue
            }
            let entriesBefore = model.entries.count
            let tasksBefore = model.tasks.count
            model.perform(first.action)
            try? await Task.sleep(for: .seconds(0.6))
            log("Befehl „\(query)“ → \(first.title): Aufgaben \(tasksBefore)→\(model.tasks.count), Einträge \(entriesBefore)→\(model.entries.count), läuft: \(model.runningTask?.title ?? (model.runningBreak != nil ? "Mittagspause" : "nichts")), Seite: \(String(describing: model.selection ?? .today)), Hinweis: \(model.toast?.text ?? "-")")
            if query == "wechseln zu angebot" {
                // Fokus nach dem Wechsel: neue Aufgabe, Zeit mitgenommen, Hinweis unten
                model.selection = .focus
                try? await Task.sleep(for: .seconds(1.2))
                await capture(window, name: "fokus-gewechselt", in: directory)
                model.selection = .today
            }
            if query == "45m Telefonat Müller" {
                model.selection = .today
                try? await Task.sleep(for: .seconds(1.2))
                await capture(window, name: "befehlszeile-ergebnis", in: directory)
            }
        }
        model.selection = .today
        try? await Task.sleep(for: .seconds(0.5))

        // Pomodoro-Töne: jeder Tagwerk-Klang wird erzeugt und lässt sich laden
        for id in SoundLibrary.chimes + ["Glass", "Hero"] {
            log("Ton \(SoundLibrary.label(id)): \(SoundLibrary.duration(of: id).map { String(format: "%.1f s", $0) } ?? "lädt nicht")")
        }

        // Steuerung fürs Stream Deck: Zugang starten, sich selbst nach dem Stand fragen und eine Taste drücken
        model.setControlEnabled(true)
        try? await Task.sleep(for: .seconds(0.5))
        var controlPaths = ["status", "musik", "aufgaben"]
        if let standing = model.tasks.first(where: \.isStanding) {
            controlPaths.append("starten/\(standing.id.uuidString)")
            controlPaths.append("status")
        }
        for action in controlPaths {
            guard let url = URL(string: model.control.url(for: action)) else { continue }
            do {
                let (data, response) = try await URLSession.shared.data(from: url)
                log("Steuerung \(action.prefix(12)): HTTP \((response as? HTTPURLResponse)?.statusCode ?? 0), \(String(decoding: data, as: UTF8.self).prefix(400))")
            } catch {
                log("Steuerung \(action.prefix(12)): \(error)")
            }
        }
        // Pomodoro läuft mit dem Timer an, auch wenn er nicht im Fokus gestartet wurde
        log("Pomodoro nach Timer-Start von außen: \(model.pomodoro.map { "\($0.phase)" } ?? "keiner") (Pomodoro \(model.isPomodoroEnabled ? "an" : "aus"), Ansicht \(model.selection))")
        if let url = URL(string: model.control.url(for: "stopp")) { _ = try? await URLSession.shared.data(from: url) }
        // Plugin mit eingebautem Schlüssel packen und hineinsehen
        do {
            let package = try StreamDeckPlugin.makePackage(token: "probe-schluessel-123456", port: model.control.port)
            let unzip = Process()
            unzip.executableURL = URL(fileURLWithPath: "/usr/bin/unzip")
            unzip.arguments = ["-p", package.path, "de.tagwerk.sdPlugin/config.js"]
            let pipe = Pipe()
            unzip.standardOutput = pipe
            try unzip.run()
            unzip.waitUntilExit()
            let config = String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
            log("Stream-Deck-Paket: \(config.contains("probe-schluessel-123456") ? "Schlüssel drin" : "OHNE Schlüssel"), \((try? FileManager.default.attributesOfItem(atPath: package.path)[.size]) ?? 0) Bytes")
        } catch {
            log("Stream-Deck-Paket: \(error)")
        }
        if let wrong = URL(string: "http://127.0.0.1:\(model.control.port)/tagwerk/falsch/timer") {
            let status = ((try? await URLSession.shared.data(from: wrong))?.1 as? HTTPURLResponse)?.statusCode ?? 0
            log("Steuerung mit falschem Schlüssel: HTTP \(status)")
        }
        model.setControlEnabled(false)

        // Einstellungen, jeder Tab einzeln
        openSettings()
        try? await Task.sleep(for: .seconds(1.5))
        for tab in SettingsView.Tab.allCases {
            UserDefaults.standard.set(tab.rawValue, forKey: SettingsView.tabKey)
            try? await Task.sleep(for: .seconds(1.2))
            if let settings = NSApp.windows.first(where: { candidate in
                candidate.isVisible && candidate !== window && !(candidate is NSPanel) && candidate.frame.width > 300
            }) {
                settings.makeKeyAndOrderFront(nil)
                try? await Task.sleep(for: .seconds(0.3))
                await capture(settings, name: "einstellungen-\(tab.rawValue.lowercased())", in: directory)
            }
        }
        UserDefaults.standard.set(SettingsView.Tab.general.rawValue, forKey: SettingsView.tabKey)
        NSApp.windows.first { $0.isVisible && $0 !== window && !($0 is NSPanel) && $0.frame.width > 300 }?.close()
        window.makeKeyAndOrderFront(nil)

        finish(in: directory)
    }

    /// Schreibt eine Zeile ins Protokoll des Builds (die App läuft dort ohne sichtbare Konsole).
    static func log(_ message: String) {
        print(message)
        guard let directory else { return }
        let file = directory.appendingPathComponent("protokoll.txt")
        let line = Data((message + "\n").utf8)
        if let handle = try? FileHandle(forWritingTo: file) {
            handle.seekToEndOfFile()
            handle.write(line)
            try? handle.close()
        } else {
            try? line.write(to: file)
        }
    }

    @MainActor
    private static func finish(in directory: URL) {
        try? Data().write(to: directory.appendingPathComponent(".done"))
        NSApp.terminate(nil)
    }

    /// Scrollt die längste Liste im Fenster ganz nach unten (für Bilder von Inhalten unterhalb des sichtbaren Bereichs).
    @MainActor
    private static func scrollToBottom(in window: NSWindow) {
        func scrollViews(in view: NSView) -> [NSScrollView] {
            let own: [NSScrollView] = (view as? NSScrollView).map { [$0] } ?? []
            return own + view.subviews.flatMap { scrollViews(in: $0) }
        }
        guard let content = window.contentView else { return }
        let candidates = scrollViews(in: content).filter { $0.documentView != nil }
        guard let scroll = candidates.max(by: { lhs, rhs in
            let left = (lhs.documentView?.frame.height ?? 0) - lhs.contentView.bounds.height
            let right = (rhs.documentView?.frame.height ?? 0) - rhs.contentView.bounds.height
            return left < right
        }), let document = scroll.documentView else { return }
        let bottom = document.isFlipped ? max(0, document.frame.height - scroll.contentView.bounds.height) : 0
        scroll.contentView.scroll(to: NSPoint(x: 0, y: bottom))
        scroll.reflectScrolledClipView(scroll.contentView)
    }

    /// Bittet das CI-Skript um ein Foto. Ohne Antwort zeichnet die App das Fenster selbst.
    @MainActor
    private static func capture(_ window: NSWindow?, name: String, in directory: URL) async {
        let marker = directory.appendingPathComponent(".ready")
        let windowNumber = window?.windowNumber ?? 0
        try? "\(name) \(windowNumber)\n".data(using: .utf8)?.write(to: marker, options: .atomic)

        for _ in 0..<50 {
            if !FileManager.default.fileExists(atPath: marker.path) {
                print("Snapshot: \(name)")
                return
            }
            try? await Task.sleep(for: .milliseconds(200))
        }

        try? FileManager.default.removeItem(at: marker)
        if let window, draw(window, to: directory.appendingPathComponent("\(name).png")) {
            print("Snapshot selbst gezeichnet: \(name)")
        } else {
            print("Snapshot fehlgeschlagen: \(name)")
        }
    }

    /// Zeichnet das Fenster ohne Bildschirmfreigabe. Glas-Effekte (Seitenleiste) fehlen dabei.
    @MainActor
    private static func draw(_ window: NSWindow, to url: URL) -> Bool {
        guard let view = window.contentView?.superview ?? window.contentView else { return false }
        let bounds = view.bounds
        guard let rep = view.bitmapImageRepForCachingDisplay(in: bounds) else { return false }
        view.cacheDisplay(in: bounds, to: rep)
        guard let data = rep.representation(using: .png, properties: [:]) else { return false }
        return (try? data.write(to: url)) != nil
    }
}
