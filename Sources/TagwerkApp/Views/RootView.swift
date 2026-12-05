import AppKit
import SwiftUI
import TagwerkCore

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openSettings) private var openSettings
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        @Bindable var model = model
        page
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // Reiter, Timer und Einstellungen stehen in der Titelleiste des Fensters, neben den Ampelknöpfen
            .toolbar {
                ToolbarItem(placement: .navigation) {
                    if model.selection == .focus {
                        FocusBackButton()
                    } else {
                        TopBarTabs()
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    if model.selection == .focus {
                        PomodoroToggle()
                    } else {
                        TopBarTrailing()
                    }
                }
            }
            .toolbarBackground(model.selection == .focus ? Theme.background : Theme.bar, for: .windowToolbar)
            .toolbarBackground(.visible, for: .windowToolbar)
        .background(AppBackground())
        .foregroundStyle(Theme.text)
        .tint(Theme.accent)
        .preferredColorScheme(.dark)
        .onChange(of: model.selection) { old, new in
            if new == .focus, old != .focus { model.focusReturn = old }
        }
        .task {
            model.installQuickCapture()
            if let directory = SnapshotMode.directory {
                await SnapshotMode.run(model: model, into: directory, openSettings: { openSettings() }, openWindow: { openWindow(id: $0) })
            }
        }
        .sheet(item: $model.idlePrompt) { prompt in
            IdlePromptView(prompt: prompt)
                .tagwerkSheet()
        }
        .sheet(isPresented: Binding(
            get: { model.updater.showsPrompt },
            set: { if !$0 { model.updater.postpone() } }
        )) {
            UpdatePromptView()
                .tagwerkSheet()
        }
        .sheet(isPresented: Binding(
            get: { model.showsBugReport },
            set: { if !$0 { model.showsBugReport = false; model.pendingCrash = nil } }
        )) {
            BugReportView()
                .tagwerkSheet()
        }
        .overlay {
            // Aufgabenfenster über dem Hauptfenster; ein Klick daneben schließt es.
            if let id = model.detailTaskID {
                GeometryReader { geometry in
                    ZStack {
                        Color.black.opacity(0.55)
                            .contentShape(Rectangle())
                            .onTapGesture { model.detailTaskID = nil }
                        TaskDetailView(taskID: id, height: max(420, min(780, geometry.size.height - 40)))
                            .id(id)
                            .background(RoundedRectangle(cornerRadius: Theme.Radius.panel, style: .continuous).fill(Theme.surfaceFloating))
                            .clipShape(RoundedRectangle(cornerRadius: Theme.Radius.panel, style: .continuous))
                            .surface(radius: Theme.Radius.panel, elevation: .floating, fill: Theme.surfaceFloating)
                            .tint(Theme.accent)
                            .buttonStyle(GhostButtonStyle())
                    }
                    .frame(width: geometry.size.width, height: geometry.size.height)
                }
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.15), value: model.detailTaskID)
        // Befehlszeile (⌘K) über allem; ein Klick daneben schließt sie
        .overlay {
            if model.showsCommandBar {
                ZStack(alignment: .top) {
                    Color.black.opacity(0.45)
                        .contentShape(Rectangle())
                        .onTapGesture { model.showsCommandBar = false }
                    CommandBar()
                        .padding(.top, 72)
                }
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.12), value: model.showsCommandBar)
        // Rückmeldung nach einem Befehl
        .overlay(alignment: .bottom) {
            if let toast = model.toast {
                ToastView(toast: toast)
                    .padding(.bottom, 28)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .id(toast.id)
            }
        }
        .animation(.spring(response: 0.3, dampingFraction: 0.85), value: model.toast)
        .sheet(item: $model.timeEntryDraft) { draft in
            AddTimeSheet(draft: draft)
                .tagwerkSheet()
        }
        .sheet(item: $model.absenceDraft) { draft in
            AbsenceSheet(draft: draft)
                .tagwerkSheet()
        }
        .sheet(item: $model.breakDraft) { draft in
            BreakSheet(draft: draft)
                .tagwerkSheet()
        }
        .sheet(item: $model.editingEntry) { entry in
            EditEntrySheet(entry: entry)
                .tagwerkSheet()
        }
        .sheet(item: $model.meetingContext) { context in
            MeetingSheet(context: context)
                .tagwerkSheet()
        }
        .sheet(isPresented: Binding(
            get: { model.ticketPickerTaskID != nil },
            set: { if !$0 { model.ticketPickerTaskID = nil } }
        )) {
            if let id = model.ticketPickerTaskID {
                TicketPicker(taskID: id) { model.ticketPickerTaskID = nil }
                    .tagwerkSheet()
            }
        }
        .alert(
            "Fehler",
            isPresented: Binding(
                get: { model.lastError != nil },
                set: { if !$0 { model.lastError = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.lastError ?? "")
        }
        // Eigener Platz für den Claude-Hinweis (zwei Alerts am selben View vertragen sich nicht immer)
        .background {
            Color.clear.alert(
                model.claudeNotice?.title ?? "Claude",
                isPresented: Binding(
                    get: { model.claudeNotice != nil },
                    set: { if !$0 { model.claudeNotice = nil } }
                ),
                presenting: model.claudeNotice
            ) { notice in
                if notice.offerRestart {
                    Button("Claude Desktop neu starten") { model.restartClaude() }
                    Button("Später", role: .cancel) {}
                } else {
                    Button("OK", role: .cancel) {}
                }
            } message: { notice in
                Text(notice.message)
            }
        }
        .tint(Theme.accent)
    }

    @ViewBuilder
    private var page: some View {
        switch model.selection ?? .today {
        case .today:
            StartView()
        case .week:
            WeekPlanView()
        case .calendar:
            WeekCalendarView()
        case .focus:
            FocusView()
        case .customers:
            CustomersView()
        case .customer(let id):
            CustomerDetailView(customerID: id)
        case .goals:
            GoalsView()
        case .review:
            ReviewView()
        case .planning:
            RitualPage(title: "Tag planen") { PlanningView() }
        case .close:
            RitualPage(title: "Tag abschließen") { DayCloseView() }
        }
    }
}

/// Logo und Reiter, links in der Titelleiste neben den Ampelknöpfen.
struct TopBarTabs: View {
    @Environment(AppModel.self) private var model

    struct Tab: Identifiable {
        let title: String
        let item: SidebarItem
        let shortcut: String
        var id: String { title }
    }

    private let tabs: [Tab] = [
        Tab(title: "Start", item: .today, shortcut: "1"),
        Tab(title: "Plan", item: .week, shortcut: "2"),
        Tab(title: "Kalender", item: .calendar, shortcut: "3"),
        Tab(title: "Fokus", item: .focus, shortcut: "4"),
        Tab(title: "Kunden", item: .customers, shortcut: "5"),
        Tab(title: "Ziele", item: .goals, shortcut: "6"),
        Tab(title: "Rückblick", item: .review, shortcut: "7"),
    ]

    var body: some View {
        HStack(spacing: 2) {
            LogoMark()
                .frame(width: 20, height: 20)
                .padding(.leading, 4)
                .padding(.trailing, 10)
                .help("Tagwerk")
            ForEach(tabs) { tab in
                let selected = isSelected(tab.item)
                Button {
                    model.selection = tab.item
                } label: {
                    TopBarTabLabel(title: tab.title, selected: selected)
                }
                .buttonStyle(.plain)
                .help("\(tab.title) (⌘\(tab.shortcut))")
            }
        }
    }

    private func isSelected(_ item: SidebarItem) -> Bool {
        switch (model.selection ?? .today, item) {
        case (.customer, .customers): return true
        case (.planning, .today), (.close, .today): return true
        default: return model.selection == item
        }
    }
}

/// Rechts in der Titelleiste: Befehlszeile, Update-Hinweis, laufender Timer, Einstellungen.
struct TopBarTrailing: View {
    var body: some View {
        HStack(spacing: 8) {
            CommandBarButton()
            UpdatePill()
            RunningTimerPill()
            SettingsLink {
                Image(systemName: "gearshape")
            }
            .buttonStyle(IconButtonStyle(size: 28))
            .help("Einstellungen (⌘,)")
        }
    }
}

/// Im Fokus links in der Titelleiste: zurück zur vorigen Seite (auch mit Esc).
struct FocusBackButton: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Button {
            model.leaveFocus()
        } label: {
            Label("Zurück", systemImage: "chevron.left")
        }
        .buttonStyle(GhostButtonStyle())
        .keyboardShortcut(.cancelAction)
        .help("Zurück (Esc)")
    }
}

/// Reiter oben: gewählt als helle Fläche, sonst nur Text.
struct TopBarTabLabel: View {
    let title: String
    let selected: Bool
    @State private var hovering = false

    var body: some View {
        Text(title)
            .font(.system(size: 14, weight: selected ? .medium : .regular))
            .foregroundStyle(selected ? Theme.text : (hovering ? Theme.text.opacity(0.85) : Theme.secondary))
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background {
                if selected || hovering {
                    RoundedRectangle(cornerRadius: Theme.Radius.control, style: .continuous)
                        .fill(Color.white.opacity(selected ? 0.08 : 0.04))
                }
            }
            .contentShape(Rectangle())
            .onHover { hovering = $0 }
    }
}

/// Läuft ein Timer, steht er oben rechts; ein Klick öffnet den Fokus.
struct RunningTimerPill: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if let pause = model.runningBreak {
            HStack(spacing: 8) {
                Button {
                    model.selection = .focus
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "fork.knife")
                        Text("Mittagspause \(TimeMath.format(pause.duration(now: model.now), showSeconds: true))")
                            .monospacedDigit()
                    }
                    .font(.callout)
                    .foregroundStyle(Theme.text)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Capsule().fill(Color.white.opacity(0.06)))
                    .overlay(Capsule().strokeBorder(Theme.border))
                }
                .buttonStyle(.plain)
                .help("Mittagspause – im Fokus öffnen")
                Button {
                    model.endBreak(resume: true)
                } label: {
                    Label(model.taskAfterBreak == nil ? "Beenden" : "Weiter", systemImage: model.taskAfterBreak == nil ? "stop.fill" : "play.fill")
                }
                .buttonStyle(GhostButtonStyle(prominent: model.taskAfterBreak != nil, small: true))
                .help(model.taskAfterBreak.map { "Weiter mit „\($0.title)“ (⌘T)" } ?? "Mittagspause beenden")
            }
            .padding(.trailing, 8)
        } else if let task = model.runningTask {
            HStack(spacing: 6) {
                Button {
                    model.openFocus(task.id)
                } label: {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(Theme.accent)
                            .frame(width: 7, height: 7)
                        Text(TimeMath.format(model.tracked(taskID: task.id, now: model.now), showSeconds: true))
                            .font(.system(.callout, design: .rounded).weight(.medium))
                            .monospacedDigit()
                            .foregroundStyle(Theme.text)
                        Text(task.title)
                            .lineLimit(1)
                            .foregroundStyle(Theme.secondary)
                            .frame(maxWidth: 130, alignment: .leading)
                        if let pomodoro = model.pomodoro, pomodoro.phase == .work {
                            Label(PomodoroText.clock(model.pomodoroRemaining), systemImage: "timer")
                                .monospacedDigit()
                                .foregroundStyle(Theme.accent)
                                .help("Pomodoro: so lange bis zur Pause")
                        }
                    }
                    .font(.callout)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Capsule().fill(Theme.accent.opacity(0.12)))
                    .overlay(Capsule().strokeBorder(Theme.accent.opacity(0.35)))
                }
                .buttonStyle(.plain)
                .help("Läuft – im Fokus öffnen. Rechtsklick: falsche Aufgabe? Zeit auf eine andere umhängen")
                .contextMenu {
                    Text("Laufende Zeit umhängen auf")
                    SwitchTaskItems(current: task.id, offersSearch: true)
                }
                Button {
                    model.startBreak()
                } label: {
                    Image(systemName: "fork.knife")
                }
                .buttonStyle(IconButtonStyle(size: 28))
                .help("Mittagspause: Timer anhalten, danach mit einem Klick weiter (⇧⌘P)")
            }
            .padding(.trailing, 8)
        } else if let pomodoro = model.pomodoro, pomodoro.phase.isBreak || pomodoro.phase == .ready {
            Button {
                model.selection = .focus
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: pomodoro.phase == .ready ? "play.circle.fill" : "cup.and.saucer.fill")
                    Text(pomodoro.phase == .ready ? "Pause vorbei – weiter" : "Pause \(PomodoroText.clock(model.pomodoroRemaining))")
                        .monospacedDigit()
                }
                .font(.callout)
                .foregroundStyle(pomodoro.phase == .ready ? Theme.accent : Theme.done)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Capsule().fill((pomodoro.phase == .ready ? Theme.accent : Theme.done).opacity(0.14)))
            }
            .buttonStyle(.plain)
            .padding(.trailing, 8)
            .help("Pomodoro – im Fokus öffnen")
        }
    }
}

/// Rahmen für die Rituale „Tag planen“ und „Tag abschließen“: Zurück zum Start oben links.
struct RitualPage<Content: View>: View {
    @Environment(AppModel.self) private var model
    let title: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button {
                    model.selection = .today
                } label: {
                    Label("Start", systemImage: "chevron.left")
                }
                .buttonStyle(.borderless)
                .foregroundStyle(Theme.secondary)
                Spacer()
            }
            .padding(.horizontal, 24)
            .padding(.top, 16)
            content()
        }
    }
}

/// Nachfrage nach einer erkannten Pause während eines laufenden Timers.
struct IdlePromptView: View {
    @Environment(AppModel.self) private var model
    let prompt: IdlePrompt

    var body: some View {
        let task = model.task(prompt.taskID)
        // Heute geplante Aufgaben und Standardaufgaben (z. B. ein Telefonat unter „Organisatorisches“)
        let others = (model.todayTasks + model.standingTasks).filter { $0.id != prompt.taskID && !$0.isDone }
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 16) {
                Image(systemName: "cup.and.saucer.fill")
                    .font(.system(size: 18, weight: .medium))
                    .foregroundStyle(Theme.onAccent)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(Theme.accent))
                VStack(alignment: .leading, spacing: 4) {
                    Text("Du warst \(prompt.minutes) Minuten weg")
                        .font(Theme.title)
                    Text("\(prompt.start.formatted(date: .omitted, time: .shortened))–\(prompt.end.formatted(date: .omitted, time: .shortened)) ohne Eingabe")
                        .font(.callout.monospacedDigit())
                        .foregroundStyle(Theme.secondary)
                }
            }
            Text("Der Timer für „\(task?.title ?? "die Aufgabe")“ lief weiter. Soll die Zeit zählen?")
                .foregroundStyle(Theme.secondary)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 10) {
                Button("Zeit behalten") { model.resolveIdle(.keep) }
                Menu("Einer anderen Aufgabe geben") {
                    ForEach(others) { other in
                        Button(other.title) { model.resolveIdle(.assign(to: other.id)) }
                    }
                }
                .fixedSize()
                .disabled(others.isEmpty)
                Spacer()
                if prompt.minutes >= 20 {
                    // Länger weg: vermutlich die Mittagspause
                    Button("Nur abziehen") { model.resolveIdle(.discard) }
                        .help("Die Zeit zählt nicht, eingetragen wird nichts; der Timer läuft ab jetzt weiter")
                    Button("Als Mittagspause eintragen") { model.resolveIdle(.discard, asLunchBreak: true) }
                        .buttonStyle(GhostButtonStyle(prominent: true))
                        .keyboardShortcut(.defaultAction)
                        .help("Die Zeit zählt nicht und steht als Mittagspause im Kalender; der Timer läuft ab jetzt weiter")
                } else {
                    Button("Pause abziehen") { model.resolveIdle(.discard) }
                        .buttonStyle(GhostButtonStyle(prominent: true))
                        .keyboardShortcut(.defaultAction)
                        .help("Die Zeit zählt nicht; kurze Pausen werden nicht eingetragen")
                }
            }
        }
        .padding(24)
        .frame(width: prompt.minutes >= 20 ? 740 : 560)
    }
}

/// Hinweis oben, wenn eine neue Fassung bereitliegt.
struct UpdatePill: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let updater = model.updater
        if updater.available != nil || updater.isInstalling {
            Button {
                updater.showsPrompt = true
            } label: {
                HStack(spacing: 6) {
                    if updater.isInstalling {
                        ProgressView().controlSize(.small)
                        Text("Aktualisiert …")
                    } else {
                        Image(systemName: "arrow.down.circle.fill")
                        Text("Update")
                    }
                }
                .font(.callout)
                .foregroundStyle(Theme.done)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Capsule().fill(Theme.done.opacity(0.14)))
            }
            .buttonStyle(.plain)
            .disabled(updater.isInstalling)
            .padding(.trailing, 8)
            .help(updater.status ?? "Neue Fassung verfügbar")
        }
    }
}

/// Nachfrage: neue Fassung, was neu ist, jetzt aktualisieren.
struct UpdatePromptView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let updater = model.updater
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Image(systemName: "arrow.down.app.fill")
                    .font(.system(size: 30))
                    .foregroundStyle(Theme.done)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Neue Fassung von Tagwerk")
                        .font(.title2.weight(.medium))
                    if let release = updater.available?.release {
                        Text("Stand \(release.shortCommit)\(release.publishedAt.map { " vom \($0.formatted(date: .abbreviated, time: .shortened))" } ?? "") · jetzt \(updater.currentBuild ?? "?")")
                            .font(.callout)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            if let changes = updater.available?.changes, !changes.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Was ist neu")
                        .font(.system(size: 14, weight: .medium))
                    ScrollView {
                        VStack(alignment: .leading, spacing: 4) {
                            ForEach(Array(changes.prefix(15).enumerated()), id: \.offset) { _, change in
                                HStack(alignment: .firstTextBaseline, spacing: 6) {
                                    Text("•")
                                    Text(change)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .frame(maxHeight: 200)
                }
            }
            Text("Tagwerk lädt die neue Fassung, ersetzt sich in „Programme“ und startet neu. Deine Daten bleiben, ein laufender Timer läuft weiter.")
                .font(.callout)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let status = updater.status, updater.isInstalling || status.contains("fehlgeschlagen") || status.contains("nicht") || status == Updater.rebuildingMessage {
                HStack(spacing: 8) {
                    if updater.isInstalling { ProgressView().controlSize(.small) }
                    Text(status)
                        .font(.callout)
                        .foregroundStyle(status.contains("fehlgeschlagen") ? Theme.danger : Color.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            HStack {
                Spacer()
                Button("Später") { updater.postpone() }
                    .keyboardShortcut(.cancelAction)
                    .disabled(updater.isInstalling)
                Button("Jetzt aktualisieren") {
                    Task { await updater.install() }
                }
                .buttonStyle(GhostButtonStyle(prominent: true))
                .keyboardShortcut(.defaultAction)
                .disabled(updater.isInstalling || updater.available == nil)
            }
        }
        .padding(24)
        .frame(width: 480)
    }
}
