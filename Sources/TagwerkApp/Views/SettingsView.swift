import AppKit
import SwiftUI
import TagwerkCore
import UniformTypeIdentifiers

/// Einstellungen in Tabs, wie bei Mac-Apps üblich.
struct SettingsView: View {
    enum Tab: String, CaseIterable {
        case general, focus, calendar, manageEngine, outlook, claude, data
    }

    static let tabKey = "settingsTab"
    @AppStorage(SettingsView.tabKey) private var tab = Tab.general.rawValue

    var body: some View {
        TabView(selection: $tab) {
            GeneralSettings()
                .tabItem { Label("Allgemein", systemImage: "gearshape") }
                .tag(Tab.general.rawValue)
            FocusSettings()
                .tabItem { Label("Fokus", systemImage: "scope") }
                .tag(Tab.focus.rawValue)
            CalendarSettings()
                .tabItem { Label("Kalender", systemImage: "calendar") }
                .tag(Tab.calendar.rawValue)
            ManageEngineSettings()
                .tabItem { Label("ManageEngine", systemImage: "ticket") }
                .tag(Tab.manageEngine.rawValue)
            OutlookSettings()
                .tabItem { Label("Outlook", systemImage: "envelope") }
                .tag(Tab.outlook.rawValue)
            ClaudeSettings()
                .tabItem { Label("Claude", systemImage: "sparkles") }
                .tag(Tab.claude.rawValue)
            DataSettings()
                .tabItem { Label("Daten", systemImage: "externaldrive") }
                .tag(Tab.data.rawValue)
        }
        .frame(width: 620)
        .onAppear {
            // Früher gab es den Reiter „Buchung“; dann mit Allgemein öffnen
            if Tab(rawValue: tab) == nil { tab = Tab.general.rawValue }
        }
    }
}

// MARK: Bausteine

/// Zeile mit Beschriftung links und einem Eingabefeld mit Rahmen rechts.
/// So sieht man sofort, wo man tippen kann, und Platzhalter wirken nicht wie Werte.
struct SettingsField<Field: View>: View {
    let title: String
    var detail: String?
    @ViewBuilder var field: () -> Field

    var body: some View {
        LabeledContent {
            field()
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                if let detail {
                    Text(detail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}

/// Textfeld mit Rahmen für die Einstellungen.
struct SettingsTextField: View {
    let prompt: String
    @Binding var text: String
    var width: CGFloat = 220
    var monospaced = false

    var body: some View {
        TextField("", text: $text, prompt: Text(prompt))
            .labelsHidden()
            .textFieldStyle(TagwerkFieldStyle())
            .multilineTextAlignment(.leading)
            .font(monospaced ? .body.monospacedDigit() : .body)
            .frame(width: width)
    }
}

/// Erklärung unter einem Abschnitt.
struct SettingsFootnote: View {
    let text: String

    init(_ text: String) {
        self.text = text
    }

    var body: some View {
        Text(text)
            .font(.caption)
            .foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private extension View {
    func settingsPage(height: CGFloat) -> some View {
        tagwerkForm()
            .buttonStyle(GhostButtonStyle())
            .frame(width: 620, height: height)
            .background(AppBackground())
    }
}

// MARK: Allgemein

struct GeneralSettings: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.workdayStartKey) private var workdayStart = Preferences.defaultWorkdayStart
    @AppStorage(Preferences.workdayEndKey) private var workdayEnd = Preferences.defaultWorkdayEnd
    @AppStorage(Preferences.planningOnLaunchKey) private var planningOnLaunch = true
    @AppStorage(Preferences.idleMinutesKey) private var idleMinutes = 10
    @AppStorage(Preferences.roundingStepKey) private var roundingStep = 15
    @AppStorage(Preferences.roundingModeKey) private var roundingMode = RoundingMode.nearest.rawValue

    var body: some View {
        Form {
            Section {
                DatePicker("Beginn", selection: timeBinding($workdayStart), displayedComponents: .hourAndMinute)
                DatePicker("Ende", selection: timeBinding($workdayEnd), displayedComponents: .hourAndMinute)
            } header: {
                Text("Arbeitszeit")
            } footer: {
                SettingsFootnote("Daraus berechnet Tagwerk die freien Lücken zwischen deinen Terminen.")
            }

            Section {
                Picker("Runden auf", selection: $roundingStep) {
                    ForEach([5, 10, 15, 30], id: \.self) { step in
                        Text("\(step) Minuten").tag(step)
                    }
                }
                Picker("Rundung", selection: $roundingMode) {
                    Text("kaufmännisch").tag(RoundingMode.nearest.rawValue)
                    Text("immer aufrunden").tag(RoundingMode.up.rawValue)
                }
            } header: {
                Text("Tagesabschluss")
            } footer: {
                SettingsFootnote("Gilt für die Zeiten im Tagesabschluss, die Worklogs in ManageEngine und die kopierte Liste. Jede Zeile hat mindestens einen Schritt.")
            }

            Section("Tagesplanung") {
                Toggle("Beim ersten Öffnen am Tag zeigen", isOn: $planningOnLaunch)
            }

            Section {
                Picker("Bei Pause nachfragen nach", selection: $idleMinutes) {
                    Text("nie").tag(0)
                    ForEach([5, 10, 15, 30], id: \.self) { minutes in
                        Text("\(minutes) Minuten").tag(minutes)
                    }
                }
            } header: {
                Text("Pausen")
            } footer: {
                SettingsFootnote("Läuft ein Timer und du warst länger weg, fragt Tagwerk, ob die Zeit zählt. Ab 20 Minuten kannst du sie gleich als Mittagspause eintragen; kurze Unterbrechungen und Pomodoro-Pausen werden nie eingetragen. Die Mittagspause startest du oben rechts (Besteck neben dem Timer) oder mit ⇧⌘P, nachtragen geht auf Start unter „Eintragen“ und im Kalender.")
            }

            StandingTasksSection()

            Section {
                LabeledContent("Stand") {
                    Text(AppVersion.description)
                        .font(.callout.monospaced())
                        .textSelection(.enabled)
                }
                LabeledContent("Probleme") {
                    HStack(spacing: 8) {
                        Button("Protokoll zeigen") {
                            NSWorkspace.shared.activateFileViewerSelecting([AppLog.file])
                        }
                        Button("Fehler melden …") { model.showsBugReport = true }
                    }
                }
            } header: {
                Text("Version")
            } footer: {
                SettingsFootnote("Die Nummer in Klammern steht auch beim Release „aktuell“ auf GitHub. Stimmt sie nicht, ist hier noch eine ältere Fassung installiert.")
            }

            StreamDeckSection()
            UpdateSection()

            SigningSection()

            Section {
                LabeledContent("Schnell erfassen") {
                    Text("⌃ ⌥ Leertaste")
                        .font(.body.monospaced())
                        .padding(.horizontal, 8)
                        .padding(.vertical, 2)
                        .background(RoundedRectangle(cornerRadius: 5).fill(Color.secondary.opacity(0.15)))
                }
            } header: {
                Text("Erfassen")
            } footer: {
                SettingsFootnote("Funktioniert in jeder App. Mails ziehst du aus Outlook einfach in den Eingang; sie werden zur Aufgabe mit Betreff und Absender.")
            }
        }
        .settingsPage(height: 760)
        .onChange(of: workdayStart) { model.settingsChanged() }
        .onChange(of: workdayEnd) { model.settingsChanged() }
        .onChange(of: roundingStep) { model.settingsChanged() }
        .onChange(of: roundingMode) { model.settingsChanged() }
    }

    private func timeBinding(_ minutes: Binding<Int>) -> Binding<Date> {
        Binding(
            get: { FreeTime.date(on: LocalDate.today(), minutes: minutes.wrappedValue) },
            set: { minutes.wrappedValue = FreeTime.minutesSinceMidnight($0) }
        )
    }
}

/// Standardaufgaben wie „Organisatorisches“: anlegen, umbenennen, entfernen.
struct StandingTasksSection: View {
    @Environment(AppModel.self) private var model
    @State private var newTitle = ""

    var body: some View {
        Section {
            ForEach(model.standingTasks) { task in
                HStack(spacing: 8) {
                    StandingTitleField(task: task)
                    if let customer = model.customer(task.customerID) {
                        Text(customer.name)
                            .font(.caption)
                            .foregroundStyle(Theme.secondary)
                    }
                    Button {
                        model.removeStandingTask(task.id)
                    } label: {
                        Image(systemName: "minus.circle")
                    }
                    .buttonStyle(.borderless)
                    .foregroundStyle(Theme.secondary)
                    .help("Entfernen; schon erfasste Zeiten bleiben erhalten")
                }
            }
            HStack(spacing: 8) {
                TextField("", text: $newTitle, prompt: Text("Neue Standardaufgabe, z. B. Interne Besprechung"))
                    .textFieldStyle(TagwerkFieldStyle(small: true))
                    .labelsHidden()
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .onSubmit(add)
                Button("Hinzufügen", action: add)
                    .disabled(newTitle.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        } header: {
            Text("Standardaufgaben")
        } footer: {
            SettingsFootnote("Immer da und nie erledigt, z. B. Organisatorisches oder Interne Besprechung. Auf Start startet ein Klick die Zeit; im Kalender stehen sie nach einem Doppelklick zur Wahl. Kunde oder Ticket legst du auf Start per Rechtsklick › Details fest.")
        }
    }

    private func add() {
        if model.addStandingTask(title: newTitle) != nil { newTitle = "" }
    }
}

/// Titel einer Standardaufgabe zum Umbenennen; gespeichert mit ↩ oder beim Verlassen.
private struct StandingTitleField: View {
    @Environment(AppModel.self) private var model
    let task: TaskItem
    @State private var text = ""

    var body: some View {
        TextField("", text: $text)
            .textFieldStyle(.plain)
            .labelsHidden()
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .onAppear { text = task.title }
            .onSubmit { model.setTitle(text, for: task.id) }
            .onDisappear { model.setTitle(text, for: task.id) }
    }
}

// MARK: Fokus

struct FocusSettings: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.focusGoalMinutesKey) private var focusGoalMinutes = Preferences.defaultFocusGoalMinutes
    @AppStorage(FocusMusic.autoPlayKey) private var autoPlay = true
    @AppStorage(FocusMusic.pauseWithTimerKey) private var pauseWithTimer = true
    @AppStorage(FocusMusic.shuffleKey) private var shuffle = false
    @State private var customStream = ""

    var body: some View {
        let music = model.music
        Form {
            Section {
                LabeledContent("Tagesziel Fokuszeit") {
                    HStack(spacing: 6) {
                        Text("\(TimeMath.format(minutes: focusGoalMinutes)) h")
                            .monospacedDigit()
                        Stepper("Tagesziel Fokuszeit", value: $focusGoalMinutes, in: 30...720, step: 15)
                            .labelsHidden()
                    }
                }
            } header: {
                Text("Fokuszeit")
            } footer: {
                SettingsFootnote("Das Wochenziel im Kalender und im Rückblick ist das Fünffache.")
            }

            PomodoroSettingsSection()

            Section {
                Picker("Quelle", selection: Binding(
                    get: { music.source },
                    set: { music.source = $0 }
                )) {
                    ForEach([MusicSource.soundscape, .radio, .appleMusic, .spotify, .youtube]) { source in
                        Text(source.label).tag(source)
                    }
                }
                .pickerStyle(.segmented)

                switch music.source {
                case .appleMusic:
                    LabeledContent("Playlist") {
                        HStack(spacing: 8) {
                            Picker("Playlist", selection: Binding(
                                get: { music.selectedPlaylist },
                                set: { music.selectedPlaylist = $0 }
                            )) {
                                Text("Keine Musik").tag(String?.none)
                                if let selected = music.selectedPlaylist, !music.playlists.contains(selected) {
                                    Text(selected).tag(String?.some(selected))
                                }
                                ForEach(music.playlists, id: \.self) { name in
                                    Text(name).tag(String?.some(name))
                                }
                            }
                            .labelsHidden()
                            .frame(maxWidth: 240)
                            Button(music.isLoadingPlaylists ? "Lädt …" : "Playlists laden") {
                                music.loadPlaylists()
                            }
                            .disabled(music.isLoadingPlaylists)
                        }
                    }
                    Toggle("Zufällige Reihenfolge", isOn: $shuffle)
                case .radio:
                    Picker("Sender", selection: Binding(
                        get: { music.radioStation },
                        set: { music.radioStation = $0 }
                    )) {
                        Text("Keiner").tag(RadioStation?.none)
                        ForEach(RadioStation.genres, id: \.self) { genre in
                            Section(genre) {
                                ForEach(RadioStation.stations(in: genre)) { station in
                                    Text("\(station.name) · \(station.detail)").tag(RadioStation?.some(station))
                                }
                            }
                        }
                        if let custom = music.radioStation, !RadioStation.builtIn.contains(where: { $0.id == custom.id }) {
                            Text("\(custom.name) · eigene Adresse").tag(RadioStation?.some(custom))
                        }
                    }
                    LabeledContent("Eigene Adresse") {
                        HStack(spacing: 8) {
                            TextField("https://…/stream.mp3", text: $customStream)
                                .textFieldStyle(TagwerkFieldStyle())
                                .frame(maxWidth: 260)
                            Button("Übernehmen") {
                                if let station = RadioStation.custom(customStream) {
                                    music.radioStation = station
                                    customStream = ""
                                }
                            }
                            .disabled(RadioStation.custom(customStream) == nil)
                        }
                    }
                case .soundscape:
                    Picker("Stimmung", selection: Binding(
                        get: { music.soundscapeSettings.mode },
                        set: { music.soundscapeSettings.mode = $0 }
                    )) {
                        ForEach(SoundscapeMode.allCases) { mode in
                            Text("\(mode.label) · \(mode.detail)").tag(mode)
                        }
                    }
                    Toggle("An die Tageszeit anpassen", isOn: Binding(
                        get: { music.soundscapeSettings.adaptToTime },
                        set: { music.soundscapeSettings.adaptToTime = $0 }
                    ))
                    Toggle("An dein Tippen anpassen", isOn: Binding(
                        get: { music.soundscapeSettings.adaptToActivity },
                        set: { music.soundscapeSettings.adaptToActivity = $0 }
                    ))
                    LabeledContent("Gerade") {
                        Text(music.currentMood().description)
                            .foregroundStyle(Theme.secondary)
                    }
                case .spotify:
                    LabeledContent("Link") {
                        TextField("https://open.spotify.com/playlist/…", text: Binding(
                            get: { music.spotifyLinkText },
                            set: { music.spotifyLinkText = $0 }
                        ))
                        .textFieldStyle(TagwerkFieldStyle())
                        .frame(maxWidth: 320)
                    }
                    if !music.spotifyLinkText.isEmpty {
                        Text(music.spotifyURI.map { "Erkannt: \(SpotifyLink.kindLabel(of: $0)) (\($0))" } ?? "Das ist kein Spotify-Link für eine Playlist, ein Album, einen Podcast oder Titel")
                            .font(.caption)
                            .foregroundStyle(music.spotifyURI == nil ? Theme.warning : Theme.secondary)
                    }
                    Toggle("Zufällige Reihenfolge", isOn: $shuffle)
                case .youtube:
                    LabeledContent("Link") {
                        TextField("https://www.youtube.com/watch?v=…", text: Binding(
                            get: { music.youtubeLinkText },
                            set: { music.youtubeLinkText = $0 }
                        ))
                        .textFieldStyle(TagwerkFieldStyle())
                        .frame(maxWidth: 320)
                    }
                    if !music.youtubeLinkText.isEmpty {
                        Text(music.youtubeLink.map { "Erkannt: \($0.summary)" } ?? "Das ist kein YouTube-Link für ein Video, eine Playlist oder einen Livestream")
                            .font(.caption)
                            .foregroundStyle(music.youtubeLink == nil ? Theme.warning : Theme.secondary)
                    }
                    if !music.youtubeHistory.isEmpty {
                        LabeledContent("Verlauf") {
                            Button("Leeren") { music.clearHistory() }
                        }
                        ForEach(music.youtubeHistory) { entry in
                            HStack(spacing: 8) {
                                Text(entry.displayTitle)
                                    .lineLimit(1)
                                    .foregroundStyle(music.isCurrent(entry) ? Theme.text : Theme.secondary)
                                Spacer(minLength: 8)
                                Text(entry.lastPlayed.formatted(.relative(presentation: .named)))
                                    .font(.caption)
                                    .foregroundStyle(Theme.tertiary)
                                Button("Wählen") { music.chooseYouTube(entry.link) }
                                    .disabled(music.isCurrent(entry))
                                Button {
                                    music.removeFromHistory(entry)
                                } label: {
                                    Image(systemName: "xmark")
                                }
                                .buttonStyle(.borderless)
                                .help("Aus dem Verlauf entfernen")
                            }
                        }
                    }
                }

                Toggle("Beim Start des Timers im Fokus abspielen", isOn: $autoPlay)
                Toggle("Beim Stoppen des Timers anhalten", isOn: $pauseWithTimer)
                if let problem = music.problem {
                    Label(problem, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(Theme.warning)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } header: {
                Text("Musik im Fokus")
            } footer: {
                switch music.source {
                case .appleMusic:
                    SettingsFootnote("Tagwerk steuert die Musik-App von macOS (Apple Music). Beim ersten Mal fragt macOS, ob Tagwerk die Musik-App steuern darf. Die Playlist wählst du auch direkt im Fokus über das Notensymbol.")
                case .radio:
                    SettingsFootnote("Die Sender kommen von SomaFM, hörerfinanziert, werbefrei und überwiegend ohne Gesang. Eigene Adressen: direkte MP3- oder AAC-Streams. Die Pomodoro-Pause hält das Radio an, danach geht es live weiter.")
                case .soundscape:
                    SettingsFootnote("Tagwerk erzeugt die Klangwelt selbst, endlos und offline: ein warmer Klangteppich, vereinzelte Glockentöne aus derselben Tonleiter und leises Rauschen wie fernes Wasser, ohne Gesang. Morgens heller und lebendiger, abends tiefer, langsamer und in Moll. Tippst du, bleibt sie lebendig; liest oder denkst du länger, wird sie ruhiger.")
                case .spotify:
                    SettingsFootnote("Tagwerk steuert die Spotify-App: abspielen, Pause, nächster Titel, und zeigt im Fokus, was läuft. Den Link bekommst du in Spotify über „Teilen › Link kopieren“ bei einer Playlist, einem Album oder Podcast. Beim ersten Mal fragt macOS, ob Tagwerk Spotify steuern darf. Ohne Premium spielt Spotify mit Werbung und erlaubt bei Playlists nur zufällige Reihenfolge.")
                case .youtube:
                    SettingsFootnote("YouTube spielt mit dem offiziellen Player im Fokus. Das Bild bleibt klein sichtbar, ohne YouTube-Bedienleiste; nur Ton erlaubt YouTube bei eingebetteten Videos nicht. Verlässt du den Fokus, hält das Video an. Werbung ist möglich, und manche Kanäle erlauben kein Abspielen außerhalb von YouTube. Nur Ton: Internetradio oder Apple Music.")
                }
            }
        }
        .settingsPage(height: 700)
        .onChange(of: focusGoalMinutes) { model.settingsChanged() }
    }
}

// MARK: Kalender

struct CalendarSettings: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.writeBlocksKey) private var writeBlocks = false

    var body: some View {
        Form {
            // Woher die Termine kommen: Kalender-App oder Outlook (Microsoft 365, Einstellungen › Outlook)
            Section {
                Picker("Termine aus", selection: Binding(
                    get: { model.calendarSource },
                    set: { model.setCalendarSource($0) }
                )) {
                    Text("Apple Kalender").tag("apple")
                    Text("Outlook (Microsoft 365)").tag("outlook")
                }
                if model.calendarSource == "outlook", !model.microsoft.isConnected {
                    Text("Outlook ist nicht verbunden; bis dahin kommen die Termine aus der Kalender-App. Anmelden unter Einstellungen › Outlook.")
                        .font(.caption)
                        .foregroundStyle(Theme.warning)
                        .fixedSize(horizontal: false, vertical: true)
                } else if model.calendarSource == "outlook", let error = model.outlookCalendarError {
                    Text("Outlook-Kalender: \(error)")
                        .font(.caption)
                        .foregroundStyle(Theme.warning)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                }
            } header: {
                Text("Quelle")
            }
            switch model.calendarAccess {
            case .granted:
                Section {
                    ForEach(model.calendarList) { calendar in
                        Picker(selection: Binding(
                            get: { calendar.mode },
                            set: { model.setCalendarMode($0, for: calendar.id) }
                        )) {
                            ForEach(CalendarDisplayMode.allCases) { mode in
                                Text(mode.label).tag(mode)
                            }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(calendar.title)
                                Text(calendar.sourceTitle)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                } header: {
                    Text("Kalender in der Tagesplanung")
                } footer: {
                    SettingsFootnote("„Als belegt“ blockt die Zeit, zeigt aber keinen Titel. Gut für private Termine.")
                }
                Section {
                    Toggle("Zeitblöcke in einen Kalender schreiben", isOn: $writeBlocks)
                    if writeBlocks {
                        Picker("Kalender", selection: Binding(
                            get: { model.blockCalendarID ?? "" },
                            set: { model.setBlockCalendar($0.isEmpty ? nil : $0) }
                        )) {
                            Text("Eigener Kalender „Tagwerk“").tag("")
                            ForEach(model.blockTargets) { calendar in
                                Text(calendar.sourceTitle.isEmpty ? calendar.title : "\(calendar.title) (\(calendar.sourceTitle))")
                                    .tag(calendar.id)
                            }
                        }
                    }
                } footer: {
                    SettingsFootnote("Eingeplante Aufgaben erscheinen dann als Termine im gewählten Kalender, z. B. in Outlook, Teams und auf dem iPhone. In einem Outlook-Kalender sehen Kollegen die Zeit als belegt. Beim Wechsel ziehen die Blöcke ab heute mit um; den leeren Kalender „Tagwerk“ kannst du danach in der Kalender-App löschen.")
                }
            case .notDetermined:
                Section {
                    Button("Zugriff auf Kalender erlauben") {
                        Task { await model.requestCalendarAccess() }
                    }
                } footer: {
                    SettingsFootnote("Tagwerk liest Termine aus allen Kalendern dieses Macs, auch Outlook, wenn das Konto unter Systemeinstellungen › Internetaccounts eingerichtet ist.")
                }
            case .denied:
                Section {
                    Text("Kein Zugriff auf die Kalender.")
                    Button("Systemeinstellungen öffnen") {
                        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars") {
                            NSWorkspace.shared.open(url)
                        }
                    }
                } footer: {
                    SettingsFootnote("Erlaube den Zugriff unter Datenschutz & Sicherheit › Kalender.")
                }
            case .unavailable:
                Section {
                    Text("Kalender gehen nur, wenn Tagwerk als App läuft (scripts/make-app.sh).")
                        .foregroundStyle(.secondary)
                }
            }
        }
        .settingsPage(height: 480)
        .onChange(of: writeBlocks) {
            model.settingsChanged()
            if writeBlocks { model.resyncBlocks() }
        }
    }
}

// MARK: Outlook

/// Verbindung zu Microsoft 365: markierte Mails als Aufgaben, Termine aus Outlook. Ab Werk aus.
struct OutlookSettings: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.outlookEnabledKey) private var enabled = false
    @AppStorage(Preferences.outlookTenantKey) private var tenant = ""
    @AppStorage(Preferences.outlookClientIDKey) private var clientID = ""
    @AppStorage(Preferences.outlookMailImportKey) private var mailImport = true

    var body: some View {
        let account = model.microsoft
        Form {
            Section {
                Toggle("Outlook-Verbindung", isOn: $enabled)
                if enabled {
                    TextField("Verzeichnis-ID (Tenant)", text: $tenant, prompt: Text("z. B. firma.onmicrosoft.com oder die ID"))
                    TextField("Anwendungs-ID (Client-ID)", text: $clientID, prompt: Text("von der IT"))
                    LabeledContent("Anmeldung") {
                        HStack(spacing: 8) {
                            if account.isConnected {
                                Label(account.accountName ?? "Angemeldet", systemImage: "checkmark.circle.fill")
                                    .foregroundStyle(Theme.done)
                                    .lineLimit(1)
                                Button("Abmelden") {
                                    account.signOut()
                                    model.outlookConnectionChanged()
                                }
                            } else {
                                Button(account.isSigningIn ? "Meldet an …" : "Bei Microsoft anmelden") {
                                    Task {
                                        await account.signIn()
                                        model.outlookConnectionChanged()
                                    }
                                }
                                .disabled(account.isSigningIn || !account.config.isComplete)
                            }
                        }
                    }
                    if let status = account.status {
                        Text(status)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .textSelection(.enabled)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            } header: {
                Text("Microsoft 365")
            } footer: {
                SettingsFootnote("Nur lesend: Profil, Mails ohne Inhalt (Betreff, Absender, Markierung) und Termine ohne Inhalt. Die Anmeldung läuft im Browserfenster von Microsoft, der Schlüssel liegt im Schlüsselbund. Verzeichnis-ID und Anwendungs-ID bekommst du von der IT, die Tagwerk einmal registriert.")
            }

            if enabled {
                Section {
                    Toggle("Markierte Mails als Aufgaben in den Eingang", isOn: $mailImport)
                    HStack {
                        Button("Jetzt abrufen") { Task { await model.importOutlookMails() } }
                            .disabled(!account.isConnected)
                        if let status = model.outlookMailStatus {
                            Text(status)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer()
                    }
                } header: {
                    Text("Mails")
                } footer: {
                    SettingsFootnote("In Outlook eine Mail mit der Fahne zur Nachverfolgung markieren: Tagwerk holt sie alle 15 Minuten als Aufgabe in den Eingang, mit Betreff, Absender und Link zur Mail. Jede Mail kommt nur einmal, auch wenn du die Aufgabe löschst.")
                }

                Section {
                    Picker("Termine aus", selection: Binding(
                        get: { model.calendarSource },
                        set: { model.setCalendarSource($0) }
                    )) {
                        Text("Apple Kalender").tag("apple")
                        Text("Outlook (Microsoft 365)").tag("outlook")
                    }
                } header: {
                    Text("Kalender")
                } footer: {
                    SettingsFootnote("Gilt für Start, Woche und Kalender. Zeitblöcke schreibt Tagwerk weiter über die Kalender-App (Einstellungen › Kalender) und blendet sie in den Outlook-Terminen aus.")
                }

                Section {
                    LabeledContent("Weiterleitungs-URI") {
                        HStack(spacing: 4) {
                            Text(MicrosoftGraph.redirectURI)
                                .font(.callout.monospaced())
                                .textSelection(.enabled)
                            CopyButton(text: MicrosoftGraph.redirectURI, help: "Weiterleitungs-URI kopieren")
                        }
                    }
                    LabeledContent("Berechtigungen (delegiert)") {
                        Text(MicrosoftGraph.scopes.joined(separator: ", "))
                            .font(.callout.monospaced())
                            .textSelection(.enabled)
                            .multilineTextAlignment(.trailing)
                    }
                } header: {
                    Text("Für die IT")
                } footer: {
                    SettingsFootnote("App-Registrierung in Microsoft Entra ID: Plattform „Mobile und Desktopanwendungen“ mit dieser Weiterleitungs-URI, „Öffentliche Clientflows zulassen“ an, kein geheimer Schlüssel, nur diese delegierten Berechtigungen.")
                }
            }
        }
        .settingsPage(height: 560)
        .onChange(of: enabled) {
            account.settingsChanged()
            model.outlookConnectionChanged()
        }
        .onChange(of: tenant) { account.settingsChanged() }
        .onChange(of: clientID) { account.settingsChanged() }
        .onChange(of: mailImport) { model.settingsChanged() }
    }
}

// MARK: ManageEngine

struct ManageEngineSettings: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.meBaseURLKey) private var baseURL = ""
    @AppStorage(Preferences.meAuthKindKey) private var authKind = ManageEngineConfig.AuthKind.authtoken.rawValue
    @AppStorage(Preferences.meTechnicianKey) private var technician = ""
    @AppStorage(Preferences.meAutoFetchKey) private var autoFetch = true
    @State private var token = ""
    @State private var editingToken = false
    @State private var check: AppModel.ManageEngineCheck?
    @State private var isChecking = false
    @State private var searchText = ""
    @AppStorage(Preferences.defaultWorklogTypeKey) private var defaultWorklogType = "Ticketbearbeitung"
    @AppStorage(Preferences.remindOpenWorklogsKey) private var remindOpenWorklogs = true

    var body: some View {
        let config = ManageEngineConfig(baseURL: baseURL, authKind: ManageEngineConfig.AuthKind(rawValue: authKind) ?? .authtoken, technicianID: technician)
        Form {
            Section {
                SettingsField(title: "Adresse") {
                    SettingsTextField(prompt: "https://helpdesk.firma.de", text: $baseURL, width: 300)
                }
                Picker("Anmeldung", selection: $authKind) {
                    ForEach(ManageEngineConfig.AuthKind.allCases) { kind in
                        Text(kind.label).tag(kind.rawValue)
                    }
                }
                tokenRow
            } header: {
                Text("Zugang")
            } footer: {
                SettingsFootnote("Den API-Schlüssel erzeugst du in ServiceDesk Plus über dein Profil › API-Schlüssel generieren. Er liegt nur im Schlüsselbund dieses Macs.")
            }

            Section {
                SettingsField(title: "Techniker-ID", detail: "Eine Zahl, nicht der Anmeldename") {
                    HStack(spacing: 8) {
                        if !technician.isEmpty, !config.technicianIDIsNumeric {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .foregroundStyle(Theme.accent)
                                .help("Die API braucht die Nummer des Technikers. „Verbindung testen“ findet sie.")
                        }
                        SettingsTextField(prompt: "z. B. 1234", text: $technician, width: 140, monospaced: true)
                    }
                }
                Toggle("Neue Tickets alle 5 Minuten abrufen", isOn: $autoFetch)
            } header: {
                Text("Deine Tickets")
            } footer: {
                SettingsFootnote("Tagwerk holt die Tickets, die dir zugewiesen sind, und bucht Worklogs auf diese Techniker-ID.")
            }

            Section {
                Picker("Standard", selection: $defaultWorklogType) {
                    ForEach(Preferences.knownWorklogTypes, id: \.self) { type in
                        Text(type).tag(type)
                    }
                }
                Toggle("An nicht gesendete Worklogs erinnern", isOn: Binding(
                    get: { remindOpenWorklogs },
                    set: { remindOpenWorklogs = $0; model.setRemindOpenWorklogs($0) }
                ))
            } header: {
                Text("Worklogs")
            } footer: {
                SettingsFootnote("Work Log Types heißen genau wie in ServiceDesk Plus. Pro Ticket wählst du ihn im Fokus, im Tagesabschluss oder per Rechtsklick; ohne Auswahl gilt dieser Standard. Die Erinnerung steht auf Start, wenn an einem der letzten 14 Tage Zeit auf Tickets nicht gesendet wurde; „Ignorieren“ blendet sie für diese Tage aus, Einschalten hier holt ignorierte Tage zurück.")
            }

            Section {
                HStack(spacing: 10) {
                    Button {
                        Task {
                            isChecking = true
                            check = await model.testManageEngine()
                            isChecking = false
                        }
                    } label: {
                        Text("Verbindung testen")
                    }
                    .disabled(!config.hasAddress || !model.hasManageEngineToken || isChecking)
                    if isChecking {
                        ProgressView()
                            .controlSize(.small)
                    }
                    Spacer()
                }
                LabeledContent {
                    Button(model.isSyncingTickets ? "Lädt …" : "Jetzt abrufen") {
                        Task { await model.importTickets() }
                    }
                    .disabled(!model.canUseManageEngine || model.isSyncingTickets)
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Tickets abrufen")
                        Text(model.ticketSyncDetail ?? "Noch kein Abruf seit dem Start.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .textSelection(.enabled)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                SettingsField(title: "Techniker suchen", detail: "Name, Mail-Adresse oder Benutzername") {
                    HStack(spacing: 8) {
                        SettingsTextField(prompt: "z. B. Lulay oder blulay", text: $searchText, width: 190)
                            .onSubmit(search)
                        Button("Suchen", action: search)
                            .disabled(searchText.trimmingCharacters(in: .whitespaces).isEmpty || !config.hasAddress || !model.hasManageEngineToken || isChecking)
                    }
                }
                if let check {
                    Label(check.message, systemImage: check.ok ? "checkmark.circle.fill" : "xmark.octagon.fill")
                        .foregroundStyle(check.ok ? Theme.done : Theme.danger)
                        .fixedSize(horizontal: false, vertical: true)
                    ForEach(check.suggestions) { suggestion in
                        LabeledContent {
                            Button("Übernehmen") {
                                technician = suggestion.id
                                self.check = AppModel.ManageEngineCheck(ok: true, message: "Techniker-ID \(suggestion.id) für \(suggestion.name) eingetragen.")
                            }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(suggestion.name)
                                Text([suggestion.loginName, suggestion.email, "ID \(suggestion.id)"].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            } header: {
                Text("Prüfen")
            } footer: {
                SettingsFootnote("„Verbindung testen“ sucht dich in den letzten Tickets. Bist du dort nicht dabei, such nach deinem Namen; Tagwerk schaut dann in der Technikerliste von ServiceDesk Plus.")
            }
        }
        .settingsPage(height: 640)
        .onChange(of: baseURL) { model.settingsChanged() }
        .onChange(of: authKind) { model.settingsChanged() }
        .onChange(of: technician) { model.settingsChanged() }
        .onChange(of: defaultWorklogType) { model.settingsChanged() }
        .onAppear {
            if searchText.isEmpty, !technician.isEmpty, !config.technicianIDIsNumeric { searchText = technician }
        }
    }

    private func search() {
        let query = searchText.trimmingCharacters(in: .whitespaces)
        guard !query.isEmpty else { return }
        Task {
            isChecking = true
            check = await model.searchTechnicians(query)
            isChecking = false
        }
    }

    @ViewBuilder
    private var tokenRow: some View {
        if model.hasManageEngineToken, !editingToken {
            LabeledContent("API-Schlüssel") {
                HStack(spacing: 10) {
                    Label("im Schlüsselbund", systemImage: "checkmark.seal.fill")
                        .foregroundStyle(Theme.done)
                    Button("Ändern …") { editingToken = true }
                    Button("Entfernen", role: .destructive) {
                        model.setManageEngineToken("")
                        check = nil
                    }
                }
            }
        } else {
            SettingsField(title: "API-Schlüssel") {
                HStack(spacing: 8) {
                    SecureField("", text: $token, prompt: Text("Schlüssel einfügen"))
                        .labelsHidden()
                        .textFieldStyle(TagwerkFieldStyle())
                        .multilineTextAlignment(.leading)
                        .frame(width: 220)
                        .onSubmit(saveToken)
                    Button("Sichern", action: saveToken)
                        .disabled(token.trimmingCharacters(in: .whitespaces).isEmpty)
                    if editingToken {
                        Button("Abbrechen") {
                            token = ""
                            editingToken = false
                        }
                    }
                }
            }
        }
    }

    private func saveToken() {
        guard !token.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        model.setManageEngineToken(token)
        token = ""
        editingToken = false
        check = nil
    }
}

// MARK: Claude

struct ClaudeSettings: View {
    @State private var status: String?
    @State private var statusIsError = false
    @State private var installed = ClaudeIntegration.isInstalledInDesktop
    @State private var copied: String?
    @State private var testResult: (ok: Bool, message: String)?
    @State private var isTesting = false
    @State private var restarting = false

    var body: some View {
        Form {
            if let warning = ClaudeIntegration.locationWarning {
                Section {
                    Label(warning, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(Theme.accent)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if let other = ClaudeIntegration.otherConfiguredCommand {
                Section {
                    Label("Claude Desktop startet tagwerk-mcp aus einer anderen Kopie: \(other). Die kennt neuere Werkzeuge (z. B. Unteraufgaben) womöglich nicht. „Auf diese Kopie umstellen“ trägt die Kopie ein, die gerade läuft; danach Claude Desktop mit ⌘Q beenden und neu öffnen.", systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(Theme.accent)
                        .textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Section {
                LabeledContent {
                    HStack(spacing: 8) {
                        if isTesting { ProgressView().controlSize(.small) }
                        Button("Testen") {
                            isTesting = true
                            Task {
                                testResult = await ClaudeIntegration.testServer()
                                isTesting = false
                            }
                        }
                        .disabled(isTesting || ClaudeIntegration.serverURL == nil)
                        Button(restarting ? "Startet neu …" : "Claude Desktop neu starten") {
                            restarting = true
                            Task {
                                let ok = await ClaudeIntegration.restartClaude()
                                restarting = false
                                testResult = ok
                                    ? (ok: true, message: "Claude Desktop startet neu und verbindet sich frisch mit Tagwerk.")
                                    : (ok: false, message: "Claude Desktop ließ sich nicht neu starten. Bitte mit ⌘Q beenden und neu öffnen.")
                            }
                        }
                        .disabled(restarting || !ClaudeIntegration.isClaudeRunning)
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("MCP-Server prüfen")
                        Text(testResult?.message ?? "Startet tagwerk-mcp so, wie Claude Desktop es tut (dieselbe Kopie), und fragt die Werkzeuge ab.")
                            .font(.caption)
                            .foregroundStyle(testResult.map { $0.ok ? Theme.done : Theme.danger } ?? Color.secondary)
                            .textSelection(.enabled)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            } header: {
                Text("Prüfen")
            } footer: {
                SettingsFootnote("Nach einem Update von Tagwerk wechselt der Server von selbst auf die neue Fassung, ohne dass Claude Desktop neu starten muss. Beim Start prüft Tagwerk den Eintrag in Claude Desktop und repariert ihn, wenn er fehlt oder ins Leere zeigt. Klappt der Test, Claude aber nicht: In Claude Desktop unter Einstellungen › Entwickler steht der Status von „tagwerk“; das Protokoll liegt in ~/Library/Logs/Claude/mcp-server-tagwerk.log. Lokale MCP-Server gehen nur in Claude Desktop und Claude Code, nicht im Browser oder auf dem iPhone.")
            }
            Section {
                Text("Claude kann über MCP direkt mit Tagwerk arbeiten: den Tag zusammenfassen, Aufgaben anlegen und ändern, Timer starten und stoppen, Zeiten auswerten und sagen, was beim Tagesabschluss noch fehlt.")
                    .fixedSize(horizontal: false, vertical: true)
                Label("Worklogs sendet nur Tagwerk selbst. Claude schickt nichts an ManageEngine.", systemImage: "lock.shield")
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            } header: {
                Text("Was Claude kann")
            }

            Section {
                LabeledContent {
                    if installed {
                        Label("eingetragen", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(Theme.done)
                    } else {
                        Button(ClaudeIntegration.otherConfiguredCommand == nil ? "In Claude Desktop eintragen" : "Auf diese Kopie umstellen") { installDesktop() }
                            .disabled(ClaudeIntegration.serverURL == nil)
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Claude Desktop")
                        Text("Danach Claude Desktop einmal beenden und neu öffnen.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                if let status {
                    Label(status, systemImage: statusIsError ? "xmark.octagon.fill" : "checkmark.circle.fill")
                        .foregroundStyle(statusIsError ? Theme.danger : Theme.done)
                        .fixedSize(horizontal: false, vertical: true)
                }
                copyRow(title: "Eintrag von Hand", detail: "für claude_desktop_config.json", value: ClaudeIntegration.desktopSnippet, key: "desktop")
            } header: {
                Text("Claude Desktop")
            }

            Section {
                copyRow(title: "Befehl fürs Terminal", detail: nil, value: ClaudeIntegration.claudeCodeCommand, key: "code")
            } header: {
                Text("Claude Code")
            } footer: {
                SettingsFootnote("Einmal ausführen, dann steht Tagwerk in jedem Projekt zur Verfügung.")
            }

            RemoteAccessSection()

            CustomerFoldersSection()

            Section {
                if let url = ClaudeIntegration.serverURL {
                    LabeledContent("Programm") {
                        Text(url.path)
                            .font(.caption.monospaced())
                            .textSelection(.enabled)
                            .lineLimit(2)
                            .truncationMode(.middle)
                    }
                } else {
                    Label("tagwerk-mcp fehlt neben der App. Baue sie mit scripts/make-app.sh.", systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(Theme.accent)
                }
            } header: {
                Text("Technik")
            } footer: {
                SettingsFootnote("Liegt Tagwerk woanders, z. B. nach dem Verschieben in „Programme“, trag es hier neu ein.")
            }
        }
        .settingsPage(height: 760)
        .onAppear { installed = ClaudeIntegration.isInstalledInDesktop }
    }

    private func copyRow(title: String, detail: String?, value: String, key: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                    if let detail {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                Button(copied == key ? "Kopiert" : "Kopieren") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(value, forType: .string)
                    copied = key
                }
            }
            Text(value)
                .font(.caption.monospaced())
                .textSelection(.enabled)
                .padding(8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 6).fill(Color.secondary.opacity(0.1)))
        }
    }

    private func installDesktop() {
        do {
            try ClaudeIntegration.installInDesktop()
            installed = true
            statusIsError = false
            status = "Eingetragen. Beende Claude Desktop mit ⌘Q und öffne es neu, dann hat Claude die Werkzeuge dieser Fassung."
        } catch {
            statusIsError = true
            status = String(describing: error)
        }
    }
}

/// Verbindet Claude Desktop und Claude Code mit dem MCP-Server neben der App.
enum ClaudeIntegration {
    enum InstallError: Error, CustomStringConvertible {
        case serverMissing
        case unreadableConfig

        var description: String {
            switch self {
            case .serverMissing:
                return "tagwerk-mcp wurde neben der App nicht gefunden."
            case .unreadableConfig:
                return "Die Datei claude_desktop_config.json ist kein gültiges JSON. Tagwerk ändert sie nicht; trag den Eintrag bitte von Hand ein."
            }
        }
    }

    static let serverName = "tagwerk"
    /// Tagwerk hat sich einmal in Claude Desktop eingetragen (dann darf es einen verschwundenen Eintrag wieder anlegen).
    static let installedKey = "claudeDesktopInstalled"
    /// Zuletzt gemeldetes Problem (dieselbe Meldung nicht bei jedem Start wieder zeigen).
    static let lastProblemKey = "claudeLastProblem"
    /// Einmaliger Hinweis zum Wechsel ohne Neustart ist erledigt.
    static let switchKnownKey = "claudeServerSwitchesItself"
    static let claudeBundleID = "com.anthropic.claudefordesktop"

    /// Laufende Claude-Desktop-App (meist eine).
    static var runningClaude: [NSRunningApplication] {
        NSWorkspace.shared.runningApplications.filter {
            $0.bundleIdentifier == claudeBundleID || $0.bundleURL?.lastPathComponent == "Claude.app"
        }
    }

    static var isClaudeRunning: Bool { !runningClaude.isEmpty }

    /// Claude Desktop beenden und wieder öffnen: Es startet tagwerk-mcp dann frisch.
    @MainActor
    static func restartClaude() async -> Bool {
        let apps = runningClaude
        let url = apps.first?.bundleURL ?? NSWorkspace.shared.urlForApplication(withBundleIdentifier: claudeBundleID)
        for app in apps { app.terminate() }
        var waited = 0
        while apps.contains(where: { !$0.isTerminated }), waited < 60 {
            try? await Task.sleep(for: .milliseconds(250))
            waited += 1
        }
        guard !apps.contains(where: { !$0.isTerminated }), let url else { return false }
        do {
            _ = try await NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
            return true
        } catch {
            return false
        }
    }

    struct LaunchCheck {
        /// Was Tagwerk am Eintrag in Claude Desktop repariert hat
        var repaired: String?
        /// Was nicht stimmt und nicht automatisch zu beheben war
        var problem: String?
    }

    /// Beim Start von Tagwerk: Eintrag in Claude Desktop prüfen, Eindeutiges reparieren, den Server testen.
    /// Geändert wird nur, wenn Tagwerk aus „Programme“ läuft und der Eintrag fehlt (nachdem Tagwerk ihn einmal angelegt
    /// hatte), ins Leere zeigt oder auf eine Kopie außerhalb von „Programme“.
    static func launchCheck() async -> LaunchCheck {
        var result = LaunchCheck()
        guard let server = serverURL else { return result }
        removeQuarantine(from: server)
        let configured = configuredDesktopCommand
        if configured == serverPath { UserDefaults.standard.set(true, forKey: installedKey) }
        guard locationWarning == nil else { return result }
        if configured == nil {
            guard UserDefaults.standard.bool(forKey: installedKey), FileManager.default.fileExists(atPath: desktopConfigURL.path) else { return result }
            do {
                try installInDesktop()
                result.repaired = "Der Eintrag für Tagwerk in Claude Desktop fehlte und ist wieder da."
            } catch {
                result.problem = "Der Eintrag für Tagwerk in Claude Desktop fehlt, und Tagwerk konnte ihn nicht wieder anlegen: \(error)"
                return result
            }
        } else if let configured, configured != serverPath {
            let exists = FileManager.default.isExecutableFile(atPath: configured)
            if !exists || !configured.hasPrefix("/Applications/") {
                do {
                    try installInDesktop()
                    result.repaired = "Claude Desktop startete Tagwerk aus \(configured)\(exists ? "" : ", wo es kein Programm mehr gibt"). Jetzt ist die Kopie in „Programme“ eingetragen."
                } catch {
                    result.problem = "Claude Desktop startet Tagwerk aus \(configured), und Tagwerk konnte das nicht umstellen: \(error)"
                    return result
                }
            }
        }
        // Nutzt Claude Desktop Tagwerk gar nicht, gibt es nichts zu testen
        guard configuredDesktopCommand != nil else { return result }
        let test = await testServer()
        if !test.ok { result.problem = test.message }
        return result
    }

    /// Liegt in Tagwerk.app/Contents/MacOS neben der App, bei `swift run` im selben Build-Ordner.
    static var serverURL: URL? {
        guard let executable = Bundle.main.executableURL else { return nil }
        let url = executable.deletingLastPathComponent().appendingPathComponent("tagwerk-mcp")
        return FileManager.default.isExecutableFile(atPath: url.path) ? url : nil
    }

    static var serverPath: String {
        serverURL?.path ?? "/Applications/Tagwerk.app/Contents/MacOS/tagwerk-mcp"
    }

    static var desktopConfigURL: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Claude", isDirectory: true)
            .appendingPathComponent("claude_desktop_config.json")
    }

    static var desktopSnippet: String {
        """
        {
          "mcpServers": {
            "\(serverName)": {
              "command": "\(serverPath)"
            }
          }
        }
        """
    }

    static var claudeCodeCommand: String {
        "claude mcp add --scope user \(serverName) -- \"\(serverPath)\""
    }

    static var isInstalledInDesktop: Bool {
        configuredDesktopCommand == serverPath
    }

    /// Welches Programm Claude Desktop für „tagwerk“ startet.
    static var configuredDesktopCommand: String? {
        guard let data = try? Data(contentsOf: desktopConfigURL),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let servers = root["mcpServers"] as? [String: Any],
              let entry = servers[serverName] as? [String: Any] else { return nil }
        return entry["command"] as? String
    }

    /// Eingetragen ist eine andere Kopie als die, die gerade läuft (z. B. eine alte in „Downloads“).
    static var otherConfiguredCommand: String? {
        guard let configured = configuredDesktopCommand, serverURL != nil, configured != serverPath else { return nil }
        return configured
    }

    /// Ergänzt die Konfiguration von Claude Desktop um Tagwerk. Andere Einträge bleiben, wie sie sind.
    /// Hinweis, wenn Tagwerk nicht aus „Programme“ läuft: Der eingetragene Pfad wäre sonst bald falsch.
    static var locationWarning: String? {
        let path = Bundle.main.bundleURL.path
        if path.contains("/AppTranslocation/") {
            return "Tagwerk läuft gerade aus einem temporären Ordner, den macOS beim Öffnen aus „Downloads“ anlegt. Zieh Tagwerk in den Ordner „Programme“, öffne es von dort und trag es dann hier neu ein."
        }
        if !path.hasPrefix("/Applications/") {
            return "Tagwerk liegt nicht im Ordner „Programme“ (\(path)). Claude startet den Server über diesen Pfad; verschiebst oder löschst du diese Kopie, findet Claude ihn nicht mehr. Am besten Tagwerk nach „Programme“ ziehen und neu eintragen."
        }
        return nil
    }

    /// Startet tagwerk-mcp wie Claude und prüft die Antwort auf initialize und tools/list.
    /// Geprüft wird die Kopie, die in Claude Desktop eingetragen ist, sonst die neben dieser App.
    static func testServer() async -> (ok: Bool, message: String) {
        let configured = configuredDesktopCommand.map { URL(fileURLWithPath: $0) }
        if let configured, configured.path != serverPath, !FileManager.default.isExecutableFile(atPath: configured.path) {
            return (false, "In Claude Desktop ist \(configured.path) eingetragen, aber dort liegt kein Programm mehr. „Auf diese Kopie umstellen“ drücken.")
        }
        guard let url = configured ?? serverURL else { return (false, "tagwerk-mcp fehlt neben der App.") }
        let which = url.path == serverPath ? "" : " (eingetragene Kopie: \(url.path))"
        removeQuarantine(from: url)
        return await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let process = Process()
                process.executableURL = url
                let input = Pipe()
                let output = Pipe()
                let errors = Pipe()
                process.standardInput = input
                process.standardOutput = output
                process.standardError = errors
                do {
                    try process.run()
                } catch {
                    continuation.resume(returning: (false, "Startet nicht: \(error.localizedDescription)"))
                    return
                }
                let requests = [
                    #"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"tagwerk-test","version":"1"}}}"#,
                    #"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
                    #"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#,
                ].joined(separator: "\n") + "\n"
                input.fileHandleForWriting.write(Data(requests.utf8))
                try? input.fileHandleForWriting.close()
                let deadline = Date().addingTimeInterval(8)
                while process.isRunning, Date() < deadline { usleep(50_000) }
                if process.isRunning { process.terminate() }
                let out = String(decoding: output.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
                let err = String(decoding: errors.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
                let lines = out.split(separator: "\n").map(String.init)
                let version = lines.compactMap { line -> String? in
                    guard let data = line.data(using: .utf8),
                          let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                          let result = root["result"] as? [String: Any],
                          let info = result["serverInfo"] as? [String: Any] else { return nil }
                    return info["version"] as? String
                }.first ?? "?"
                let hasSubtasks = out.contains("unteraufgabe_von")
                let toolCount = lines.compactMap { line -> Int? in
                    guard let data = line.data(using: .utf8),
                          let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                          let result = root["result"] as? [String: Any],
                          let tools = result["tools"] as? [Any] else { return nil }
                    return tools.count
                }.first
                if let toolCount, !hasSubtasks {
                    continuation.resume(returning: (false, "Läuft, aber das ist eine ältere Fassung (Stand \(version))\(which): ohne Unteraufgaben und Tickets. Auf diese Kopie umstellen, dann Claude Desktop mit ⌘Q beenden und neu öffnen. (\(toolCount) Werkzeuge)"))
                } else if let toolCount {
                    continuation.resume(returning: (true, "Läuft: Stand \(version)\(which), \(toolCount) Werkzeuge, mit Unteraufgaben und Tickets. Sieht Claude sie nicht, Claude Desktop mit ⌘Q beenden und neu öffnen. \(err.contains("bereit") ? "" : err.trimmingCharacters(in: .whitespacesAndNewlines))"))
                } else {
                    let detail = err.trimmingCharacters(in: .whitespacesAndNewlines)
                    continuation.resume(returning: (false, "Keine gültige Antwort. \(detail.isEmpty ? "Exit-Code \(process.terminationStatus)" : detail)"))
                }
            }
        }
    }

    /// Ein aus dem Internet geladenes Programm ist markiert; Claude darf es dann nicht starten.
    static func removeQuarantine(from url: URL) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/xattr")
        process.arguments = ["-d", "com.apple.quarantine", url.path]
        process.standardError = Pipe()
        try? process.run()
        process.waitUntilExit()
    }

    static func installInDesktop() throws {
        guard let server = serverURL else { throw InstallError.serverMissing }
        removeQuarantine(from: server)
        let url = desktopConfigURL
        var root: [String: Any] = [:]
        if let data = try? Data(contentsOf: url), !data.isEmpty {
            guard let existing = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                throw InstallError.unreadableConfig
            }
            root = existing
            try? data.write(to: url.appendingPathExtension("vor-tagwerk"))
        }
        var servers = root["mcpServers"] as? [String: Any] ?? [:]
        servers[serverName] = ["command": server.path]
        root["mcpServers"] = servers
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let data = try JSONSerialization.data(withJSONObject: root, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        try data.write(to: url, options: .atomic)
        UserDefaults.standard.set(true, forKey: installedKey)
    }
}

// MARK: Daten

struct DataSettings: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Form {
            Section {
                LabeledContent("Speicherort") {
                    Text("~/Library/Application Support/Tagwerk")
                        .font(.callout.monospaced())
                        .textSelection(.enabled)
                }
                LabeledContent("Im Finder") {
                    Button("Zeigen") {
                        NSWorkspace.shared.activateFileViewerSelecting([model.dataFolder])
                    }
                }
            } header: {
                Text("Daten")
            } footer: {
                SettingsFootnote("Alles liegt nur auf diesem Mac, in einer SQLite-Datei.")
            }

            Section {
                LabeledContent("Sicherungen", value: "\(model.backupCount) von höchstens 14")
                LabeledContent("Ordner") {
                    Button("Zeigen") {
                        NSWorkspace.shared.activateFileViewerSelecting([model.backupFolder])
                    }
                }
            } header: {
                Text("Sicherung")
            } footer: {
                SettingsFootnote("Tagwerk sichert einmal am Tag und behält die letzten 14 Tage.")
            }
        }
        .settingsPage(height: 380)
    }
}

/// Stand der App: Version und der Commit, aus dem sie gebaut ist (wie beim Release „aktuell“).
enum AppVersion {
    static var description: String {
        let info = Bundle.main.infoDictionary ?? [:]
        let short = info["CFBundleShortVersionString"] as? String ?? "0.1"
        let build = info["CFBundleVersion"] as? String ?? "?"
        let date = info["TagwerkBuildDate"] as? String
        return "\(short) (\(build))" + (date.map { " · gebaut \($0)" } ?? "")
    }
}

/// Claude im Browser und auf dem Handy: Tagwerk über einen Tunnel als eigenen Connector in claude.ai.
struct RemoteAccessSection: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.remoteEnabledKey) private var enabled = false
    @AppStorage(Preferences.remotePortKey) private var port = 8765
    @AppStorage(Preferences.remotePublicURLKey) private var publicURL = ""
    @AppStorage(Preferences.remoteTunnelCommandKey) private var tunnelCommand = ""
    @State private var copied = false
    @State private var showsSecret = false

    private static let tunnelSuggestions: [(name: String, command: String, note: String)] = [
        ("Tailscale Funnel", "tailscale funnel {port}", "feste Adresse, kostenlos; Tailscale installieren und anmelden, Funnel einmal erlauben"),
        ("ngrok", "ngrok http --url=DEIN-NAME.ngrok-free.app {port} --log stdout", "feste Adresse mit kostenlosem Konto"),
        ("Cloudflare", "cloudflared tunnel --url http://127.0.0.1:{port}", "ohne Konto, aber neue Adresse bei jedem Start"),
    ]

    var body: some View {
        let remote = model.remote
        Section {
            Toggle(isOn: $enabled) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Erreichbar, solange Tagwerk läuft")
                    Text("Nur auf diesem Mac (127.0.0.1), z. B. für Nod. Von außen nur über einen Tunnel.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(statusText(remote))
                        .font(.caption)
                        .foregroundStyle(statusColor(remote))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            LabeledContent("Port") {
                TextField("Port", value: $port, format: .number.grouping(.never))
                    .frame(width: 80)
                    .multilineTextAlignment(.trailing)
            }
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("Tunnel mitstarten (nur für Claude im Browser und Handy)")
                    Spacer()
                    Menu("Vorlage") {
                        ForEach(Self.tunnelSuggestions, id: \.name) { suggestion in
                            Button("\(suggestion.name): \(suggestion.note)") { tunnelCommand = suggestion.command }
                        }
                    }
                    .fixedSize()
                }
                TextField("z. B. tailscale funnel {port}", text: $tunnelCommand)
                    .font(.callout.monospaced())
                Text("Läuft im Terminal-Umfeld (zsh); {port} wird ersetzt. Leer lassen, wenn nur Programme auf diesem Mac (z. B. Nod) zugreifen sollen oder du den Tunnel selbst startest.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                if case .failed(let message) = remote.tunnelState {
                    Text("Tunnel: \(message)")
                        .font(.caption)
                        .foregroundStyle(Theme.danger)
                        .textSelection(.enabled)
                }
            }
            LabeledContent("Öffentliche Adresse") {
                TextField(remote.detectedPublicURL ?? "https://mein-mac.tailxxxx.ts.net", text: $publicURL)
                    .multilineTextAlignment(.trailing)
            }
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Adresse für claude.ai")
                        Text("Einstellungen › Connectors › Eigenen Connector hinzufügen")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button(showsSecret ? "Verbergen" : "Zeigen") { showsSecret.toggle() }
                    Button(copied ? "Kopiert" : "Kopieren") {
                        guard let url = remote.connectorURL else { return }
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(url, forType: .string)
                        copied = true
                    }
                    .disabled(remote.connectorURL == nil)
                }
                Text(displayedURL(remote))
                    .font(.caption.monospaced())
                    .textSelection(.enabled)
                    .padding(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 6).fill(Color.secondary.opacity(0.1)))
            }
            HStack {
                Button("Prüfen") { Task { await remote.check() } }
                    .disabled(!enabled)
                Button("Neuer Schlüssel") { remote.renewToken(); copied = false }
                    .help("Die bisherige Adresse funktioniert danach nicht mehr; in claude.ai neu eintragen.")
                Spacer()
            }
            if let message = remote.checkMessage {
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Für Programme auf diesem Mac (z. B. Nod von n8n): ohne Tunnel, direkt über 127.0.0.1
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Auf diesem Mac, z. B. für Nod")
                    Text("Nod › Apps › Connect MCP: die Adresse mit Schlüssel, oder http://127.0.0.1:\(remote.port)/mcp mit dem Schlüssel als Zugriffstoken")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                CopyTextButton(title: "Adresse", value: remote.localURL)
                CopyTextButton(title: "Schlüssel", value: remote.token)
            }
        } header: {
            Text("Zugang über HTTP: Nod auf diesem Mac, Claude im Browser und auf dem Handy")
        } footer: {
            SettingsFootnote("""
            So geht's: 1. Einen Tunnel einrichten (am einfachsten Tailscale Funnel), damit claude.ai deinen Mac erreicht. \
            2. Die Adresse oben in claude.ai unter Einstellungen › Connectors als eigenen Connector eintragen; danach steht Tagwerk \
            auch in der Claude-App auf dem Handy bereit. Der Mac muss an sein und Tagwerk laufen. \
            Wer die Adresse kennt, kann deine Aufgaben und Zeiten lesen und ändern: behandle sie wie ein Passwort. \
            Gebucht wird weiterhin nur hier in Tagwerk.
            """)
        }
        .onChange(of: enabled) {
            enabled ? remote.start() : remote.stop()
        }
        .onChange(of: port) {
            if enabled { remote.restart() }
        }
    }

    private func displayedURL(_ remote: RemoteAccess) -> String {
        guard let url = remote.connectorURL else {
            return "Erst eine öffentliche https-Adresse eintragen (oder den Tunnel starten, dann erkennt Tagwerk sie)."
        }
        if showsSecret { return url }
        let token = remote.token
        return url.replacingOccurrences(of: token, with: String(token.prefix(4)) + "…")
    }

    private func statusText(_ remote: RemoteAccess) -> String {
        switch remote.serverState {
        case .off: return "Aus. Claude Desktop auf diesem Mac geht auch ohne."
        case .running:
            let tunnel: String
            switch remote.tunnelState {
            case .running: tunnel = "Tunnel läuft"
            case .failed: tunnel = "Tunnel gestoppt"
            case .off: tunnel = "ohne eigenen Tunnel"
            }
            return "Läuft auf 127.0.0.1:\(port) · \(tunnel)"
        case .failed(let message): return "Fehler: \(message)"
        }
    }

    private func statusColor(_ remote: RemoteAccess) -> Color {
        switch remote.serverState {
        case .running: return .green
        case .failed: return .red
        case .off: return .secondary
        }
    }
}

/// Feste Signatur einrichten: Zertifikat erzeugen und als zwei Secrets bei GitHub hinterlegen.
struct SigningSection: View {
    @State private var bundle: SigningSetup.Secrets?
    @State private var error: String?
    @State private var copied: String?

    var body: some View {
        Section {
            LabeledContent("Diese Fassung") {
                Text(SigningSetup.currentSignature)
                    .foregroundStyle(SigningSetup.isFixed ? Theme.done : Theme.accent)
            }
            if !SigningSetup.isFixed {
                if let bundle {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Jetzt zwei Secrets bei GitHub anlegen (Seite öffnen, je Name und Wert einfügen, „Add secret“):")
                            .fixedSize(horizontal: false, vertical: true)
                        HStack {
                            Button("GitHub-Seite öffnen") { NSWorkspace.shared.open(SigningSetup.secretsURL) }
                            Spacer()
                        }
                        secretRow(name: "TAGWERK_SIGNING_P12", value: bundle.p12Base64)
                        secretRow(name: "TAGWERK_SIGNING_PASSWORD", value: bundle.password)
                        Text("Danach den nächsten Build abwarten (oder unter Actions „Run workflow“), die neue Fassung aus „aktuell“ installieren und den Kalender ein letztes Mal freigeben. Ab dann bleibt die Freigabe auch nach Updates.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                } else {
                    HStack {
                        Button("Zertifikat erzeugen") {
                            do {
                                bundle = try SigningSetup.generate()
                                error = nil
                            } catch {
                                self.error = String(describing: error)
                            }
                        }
                        Spacer()
                    }
                }
                if let error {
                    Text(error)
                        .font(.caption)
                        .foregroundStyle(Theme.danger)
                        .textSelection(.enabled)
                }
            }
        } header: {
            Text("Freigaben behalten")
        } footer: {
            SettingsFootnote(SigningSetup.isFixed
                ? "macOS behält die Freigaben für Kalender, Schlüsselbund und Musik auch nach Updates."
                : "macOS merkt sich die Kalenderfreigabe an der Signatur. Ohne festes Zertifikat ist jede neue Fassung für macOS eine andere App, und du musst den Kalender neu verbinden. Einmal einrichten, dann bleibt es.")
        }
    }

    private func secretRow(name: String, value: String) -> some View {
        HStack {
            Text(name)
                .font(.callout.monospaced())
                .textSelection(.enabled)
            Spacer()
            Button(copied == name ? "Name kopiert" : "Name kopieren") { copy(name, key: name) }
            Button(copied == name + "-wert" ? "Wert kopiert" : "Wert kopieren") { copy(value, key: name + "-wert") }
        }
    }

    private func copy(_ text: String, key: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        copied = key
    }
}

/// Pomodoro-Zeiten: Arbeit, kurze und lange Pause, Runden bis zur langen Pause.
struct PomodoroSettingsSection: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.pomodoroWorkKey) private var work = 25
    @AppStorage(Preferences.pomodoroShortBreakKey) private var shortBreak = 5
    @AppStorage(Preferences.pomodoroLongBreakKey) private var longBreak = 15
    @AppStorage(Preferences.pomodoroRoundsKey) private var rounds = 4
    @AppStorage(Preferences.pomodoroAutoContinueKey) private var autoContinue = false
    @AppStorage(Preferences.pomodoroSoundKey) private var sound = true
    @AppStorage(Preferences.pomodoroVolumeKey) private var volume = 0.8
    @State private var ownSounds = SoundLibrary.ownSounds()
    @State private var systemSounds = SoundLibrary.systemSounds()

    var body: some View {
        Section {
            Toggle("Pomodoro mit jedem Timer", isOn: Binding(
                get: { model.isPomodoroEnabled },
                set: { model.setPomodoroEnabled($0) }
            ))
            minutesRow("Arbeiten", value: $work, range: 5...90, step: 5)
            minutesRow("Kurze Pause", value: $shortBreak, range: 1...30, step: 1)
            minutesRow("Lange Pause", value: $longBreak, range: 5...60, step: 5)
            LabeledContent("Lange Pause nach") {
                HStack(spacing: 6) {
                    Text("\(rounds) Runden")
                        .monospacedDigit()
                    Stepper("Runden", value: $rounds, in: 2...8)
                        .labelsHidden()
                }
            }
            Toggle("Nach der Pause automatisch weiter", isOn: $autoContinue)
            Toggle("Ton bei Pause und Weiter", isOn: $sound)
            if sound {
                ForEach(PomodoroSoundEvent.allCases) { event in
                    PomodoroSoundRow(event: event, volume: volume, ownSounds: ownSounds, systemSounds: systemSounds)
                }
                LabeledContent("Lautstärke") {
                    HStack(spacing: 8) {
                        Image(systemName: "speaker.fill")
                            .foregroundStyle(.secondary)
                        Slider(value: $volume, in: 0.05...1, onEditingChanged: { editing in
                            // Beim Loslassen kurz vorspielen
                            if !editing {
                                SoundLibrary.play(UserDefaults.standard.string(forKey: PomodoroSoundEvent.shortBreak.key) ?? PomodoroSoundEvent.shortBreak.defaultSound, volume: Float(volume))
                            }
                        })
                        .frame(maxWidth: 180)
                        Image(systemName: "speaker.wave.3.fill")
                            .foregroundStyle(.secondary)
                    }
                }
                LabeledContent("Eigener Ton") {
                    Button("Datei hinzufügen …") { importSound() }
                        .help("MP3, M4A, WAV, AIFF oder CAF; wird in den Tagwerk-Ordner kopiert und steht dann in jeder Auswahl")
                }
            }
        } header: {
            Text("Pomodoro")
        } footer: {
            SettingsFootnote("Klassisch nach Francesco Cirillo: 25 Minuten arbeiten, 5 Minuten Pause, nach vier Runden 15 bis 30 Minuten. In der Pause stoppt die Zeit und die Musik; sie zählt herunter, danach kommt ein Signal. Ohne „automatisch weiter“ geht es mit „Weiter“ los. Jeder Ton spielt beim Auswählen einmal vor; Gong, Klangschale, Glöckchen und Holzblock erzeugt Tagwerk selbst.")
        }
        .onChange(of: work) { model.settingsChanged() }
        .onChange(of: shortBreak) { model.settingsChanged() }
        .onChange(of: longBreak) { model.settingsChanged() }
        .onChange(of: rounds) { model.settingsChanged() }
    }

    private func importSound() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.audio]
        panel.allowsMultipleSelection = false
        panel.message = "Ton für Pomodoro wählen"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            let id = try SoundLibrary.importSound(from: url)
            ownSounds = SoundLibrary.ownSounds()
            SoundLibrary.play(id, volume: Float(volume))
        } catch {
            AppLog.error("Ton", "Eigener Ton nicht übernommen: \(error.localizedDescription)")
        }
    }

    private func minutesRow(_ title: String, value: Binding<Int>, range: ClosedRange<Int>, step: Int) -> some View {
        LabeledContent(title) {
            HStack(spacing: 6) {
                Text("\(value.wrappedValue) Min.")
                    .monospacedDigit()
                Stepper(title, value: value, in: range, step: step)
                    .labelsHidden()
            }
        }
    }
}

/// Ein Ton für einen Anlass: Auswahl (spielt beim Wechseln vor) und ▶ zum Anhören.
struct PomodoroSoundRow: View {
    let event: PomodoroSoundEvent
    let volume: Double
    let ownSounds: [String]
    let systemSounds: [String]
    @AppStorage private var selection: String

    init(event: PomodoroSoundEvent, volume: Double, ownSounds: [String], systemSounds: [String]) {
        self.event = event
        self.volume = volume
        self.ownSounds = ownSounds
        self.systemSounds = systemSounds
        _selection = AppStorage(wrappedValue: event.defaultSound, event.key)
    }

    var body: some View {
        LabeledContent(event.label) {
            HStack(spacing: 6) {
                Picker(event.label, selection: $selection) {
                    Text("Kein Ton").tag(SoundLibrary.silent)
                    Section("Tagwerk") {
                        ForEach(SoundLibrary.chimes, id: \.self) { id in
                            Text(SoundLibrary.label(id)).tag(id)
                        }
                    }
                    if !ownSounds.isEmpty {
                        Section("Eigene") {
                            ForEach(ownSounds, id: \.self) { id in
                                Text(SoundLibrary.label(id)).tag(id)
                            }
                        }
                    }
                    Section("macOS") {
                        ForEach(systemSounds, id: \.self) { id in
                            Text(id).tag(id)
                        }
                    }
                    // Gespeicherter Ton, den es nicht mehr gibt (z. B. Datei gelöscht): trotzdem anzeigen
                    if !isKnown(selection) {
                        Text(SoundLibrary.label(selection)).tag(selection)
                    }
                }
                .labelsHidden()
                .frame(maxWidth: 180)
                .onChange(of: selection) { SoundLibrary.play(selection, volume: Float(volume)) }
                Button {
                    SoundLibrary.play(selection, volume: Float(volume))
                } label: {
                    Image(systemName: "play.fill")
                }
                .buttonStyle(.borderless)
                .disabled(selection == SoundLibrary.silent)
                .help("Anhören")
            }
        }
    }

    private func isKnown(_ id: String) -> Bool {
        id == SoundLibrary.silent || SoundLibrary.chimes.contains(id) || ownSounds.contains(id) || systemSounds.contains(id)
    }
}

/// Stream Deck: Steuerung einschalten, Plugin installieren, Schlüssel und Adressen für einzelne Tasten.
struct StreamDeckSection: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.controlEnabledKey) private var enabled = false
    @State private var message: String?
    @State private var showsLinks = false

    var body: some View {
        let control = model.control
        Section {
            Toggle(isOn: Binding(get: { enabled }, set: { enabled = $0; model.setControlEnabled($0) })) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Steuerung über Stream Deck und Links")
                    Text(control.status ?? "Nur auf diesem Mac (127.0.0.1), mit eigenem Schlüssel.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            HStack {
                Button(StreamDeckPlugin.isInstalled ? "Stream-Deck-Plugin neu installieren" : "Stream-Deck-Plugin installieren") { installPlugin() }
                    .help("Installiert das Tagwerk-Plugin mit Schlüssel in der Stream-Deck-App und schaltet die Steuerung ein")
                CopyTextButton(title: "Schlüssel", value: control.token)
                Spacer()
            }
            if let message {
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            DisclosureGroup("Adressen für einzelne Tasten (ohne Plugin)", isExpanded: $showsLinks) {
                ForEach(AppModel.controlActions) { action in
                    HStack {
                        Text(action.label)
                        Spacer()
                        CopyTextButton(title: "Adresse", value: control.url(for: action.key))
                    }
                }
            }
        } header: {
            Text("Stream Deck")
        } footer: {
            SettingsFootnote("Mit Plugin: in der Stream-Deck-App die Tagwerk-Aktionen auf Tasten oder (beim Stream Deck +) auf die Drehregler ziehen; der Schlüssel steckt schon im Plugin. Timer, Aufgabe, Pomodoro, Heute und Musik zeigen den Stand live, die Drehregler auch auf dem Display. Ohne Plugin: Aktion „Website“, Adresse von hier einfügen und „GET-Anfrage im Hintergrund“ wählen. Die Medientasten F7–F9 steuern die Fokusmusik ohnehin.")
        }
    }

    private func installPlugin() {
        if !enabled {
            enabled = true
            model.setControlEnabled(true)
        }
        let control = model.control
        let package: URL
        do {
            // Mit Schlüssel und Port dieses Macs: in der Stream-Deck-App ist nichts mehr einzutragen
            package = try StreamDeckPlugin.makePackage(token: control.token, port: control.port)
        } catch {
            message = "\(error)"
            return
        }
        if NSWorkspace.shared.urlForApplication(toOpen: package) == nil {
            message = "Die Stream-Deck-App ist nicht installiert (elgato.com/downloads)."
            return
        }
        NSWorkspace.shared.open(package)
        message = "Stream Deck öffnet sich und installiert das Plugin, mit Schlüssel. Danach die Tagwerk-Aktionen auf Tasten oder Drehregler ziehen, fertig."
        AppLog.info("Steuerung", "Stream-Deck-Plugin mit Schlüssel zum Installieren geöffnet")
    }
}

/// Knopf „… kopieren“ mit kurzer Bestätigung.
struct CopyTextButton: View {
    let title: String
    let value: String
    @State private var copied = false

    var body: some View {
        Button(copied ? "Kopiert" : "\(title) kopieren") {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(value, forType: .string)
            copied = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { copied = false }
        }
    }
}

/// Updates aus GitHub: Schlüssel (nur lesen), automatisch prüfen, jetzt prüfen.
struct UpdateSection: View {
    @Environment(AppModel.self) private var model
    @AppStorage(Preferences.updateAutoCheckKey) private var autoCheck = true
    @AppStorage(Preferences.updateAutoInstallKey) private var autoInstall = true
    @State private var token = ""

    var body: some View {
        let updater = model.updater
        Section {
            if updater.hasToken {
                LabeledContent("GitHub-Schlüssel") {
                    HStack(spacing: 8) {
                        Label("im Schlüsselbund", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(Theme.done)
                        Button("Entfernen") { updater.setToken("") }
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        SecureField("GitHub-Schlüssel (nur lesen)", text: $token)
                        Button("Sichern") {
                            updater.setToken(token)
                            token = ""
                            Task { await updater.check(userInitiated: true) }
                        }
                        .disabled(token.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    HStack {
                        Button("Schlüssel bei GitHub anlegen") { NSWorkspace.shared.open(Updater.tokenPage) }
                        Spacer()
                    }
                    Text("Nur nötig, solange das Repository privat ist; öffentlich geht es ohne. Bei GitHub: „Fine-grained token“, Repository access „Only select repositories“ › \(Updater.repository), Permissions › Contents: Read-only. Ablaufdatum nach Wunsch (z. B. 1 Jahr). Den Schlüssel hier einfügen.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Toggle("Automatisch nach Updates suchen", isOn: $autoCheck)
            Toggle("Updates automatisch installieren", isOn: $autoInstall)
                .disabled(!autoCheck)
                .help("Ohne Nachfrage, sobald du ein paar Minuten nichts eingibst und kein Pomodoro und keine Musik laufen; Tagwerk startet dann kurz neu")
            HStack {
                Button(updater.isChecking ? "Prüft …" : "Jetzt prüfen") {
                    Task { await updater.check(userInitiated: true) }
                }
                .disabled(updater.isChecking)
                if let status = updater.status {
                    Text(status)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
            }
        } header: {
            Text("Updates")
        } footer: {
            SettingsFootnote("Tagwerk schaut beim Start und danach jede Stunde im Release „aktuell“ nach (ohne automatisches Installieren alle sechs Stunden). Mit „automatisch installieren“ setzt es eine neue Fassung ohne Nachfrage ein, sobald du ein paar Minuten nichts eingibst, nichts zum Bearbeiten offen ist und weder Pomodoro noch Musik laufen; ein laufender Timer zählt nach dem kurzen Neustart weiter. Sonst fragt es nach. Der Schlüssel liegt im Schlüsselbund und geht nur an GitHub.")
        }
    }
}
