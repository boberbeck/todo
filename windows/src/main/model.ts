// Zentraler Zustand der Windows-App im Hauptprozess (wie AppModel auf dem Mac): hält alle Daten im Speicher und
// schreibt jede Änderung sofort in die Datenbank. Das Fenster rechnet Ansichten selbst aus und schickt nur Befehle.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as A from "../core/absence";
import * as B from "../core/booking";
import * as Free from "../core/freeTime";
import * as D from "../core/localDate";
import * as Plan from "../core/dayPlan";
import * as ME from "../core/manageEngine";
import * as MT from "../core/meetings";
import * as P from "../core/pomodoro";
import * as Timer from "../core/timerLogic";
import { splitTitle } from "../core/durationParser";
import { decodeEntities } from "../core/htmlText";
import {
  hasTicket, isDone, linkedTicketKey, linkedTicketNumber, makeCustomer, makeEntry, makeTask, newID, resolved,
  type AbsenceKind, type Booking, type Customer, type LongGoal, type Meeting, type Snapshot, type TaskItem, type TimeEntry, type UUID,
  type WeeklyGoal, type WorkBreak,
} from "../core/models";
import { Store, inspectDatabase } from "../core/store";
import { overlap } from "../core/timeMath";
import { DEFAULT_SETTINGS, type Settings } from "../shared/settings";
import type { AppState } from "../shared/state";

export interface Host {
  dataDir: string;
  version: string;
  fetch: ME.FetchLike;
  getSecret(name: string): string | null;
  setSecret(name: string, value: string): void;
  notify(title: string, body: string, sound?: string): void;
  log(level: "info" | "warning" | "error", area: string, message: string): void;
  changed(): void;
  claudeConfigured(): boolean;
  outlook?: {
    events(from: number, to: number, startOutlook: boolean): Promise<import("../core/models").CalendarEvent[]>;
    flaggedMails(): Promise<{ id: string; subject: string; from: string; received: number }[]>;
    selectedMails(): Promise<{ id: string; subject: string; from: string; received: number }[]>;
  };
}

export class Model {
  store: Store;
  data: Snapshot;
  settings: Settings;
  pomodoro: P.PomodoroState | null = null;
  pomodorosToday = 0;
  private pomodoroCountDay: string | null = null;
  private pomodoroDismissedEntryID: UUID | null = null;
  focusedTaskID: UUID | null = null;
  openCloseDays: B.OpenDay[] = [];
  ticketSyncMessage: string | null = null;
  ticketSyncDetail: string | null = null;
  isSyncingTickets = false;
  isSendingBookings = false;
  toast: { id: number; text: string } | null = null;
  idlePrompt: { since: number; minutes: number } | null = null;
  /** Stand der automatischen Updates (setzt der Hauptprozess) */
  update: import("./updater").UpdateState | null = null;
  control: import("../shared/state").ControlInfo | null = null;
  /** Termine aus Outlook für die geladenen Wochen */
  events: import("../core/models").CalendarEvent[] = [];
  calendarStatus: string | null = null;
  outlookMailStatus: string | null = null;
  private eventsRange: { from: number; to: number } | null = null;
  private lastCalendarLoad = 0;
  private lastMailImport = 0;
  today: string = D.today();
  private lastTicketSync = 0;
  private dataVersion = 0;
  private tickCount = 0;
  readonly manageEngine: ME.ManageEngineClient;

  constructor(private host: Host) {
    this.settings = this.loadSettings();
    this.store = new Store(path.join(host.dataDir, "tagwerk.sqlite"));
    this.data = this.store.load();
    this.dataVersion = this.store.dataVersion();
    this.manageEngine = new ME.ManageEngineClient({
      config: () => this.meConfig,
      token: () => host.getSecret("manageengine"),
      fetch: host.fetch,
      rememberedVariant: () => this.settings.meWorklogVariant,
      rememberVariant: (v) => this.updateSettings({ meWorklogVariant: v }),
      log: (level, message) => host.log(level, "ManageEngine", message),
    });
    this.cleanUp();
    this.ensureStandingTasks();
    this.rollOver();
    this.refreshOpenCloseDays();
  }

  // MARK: Zustand fürs Fenster

  state(): AppState {
    return {
      data: this.data,
      settings: this.settings,
      pomodoro: this.pomodoro,
      pomodorosToday: this.pomodorosToday,
      focusedTaskID: this.focusedTaskID,
      openCloseDays: this.openCloseDays,
      hasMEToken: !!this.host.getSecret("manageengine"),
      meReady: this.manageEngine.isReady,
      ticketSyncMessage: this.ticketSyncMessage,
      ticketSyncDetail: this.ticketSyncDetail,
      isSyncingTickets: this.isSyncingTickets,
      isSendingBookings: this.isSendingBookings,
      toast: this.toast,
      dataFile: this.store.file,
      version: this.host.version,
      claudeConfigured: this.host.claudeConfigured(),
      idlePrompt: this.idlePrompt,
      update: this.update,
      hasGitHubToken: !!this.host.getSecret("github"),
      events: this.events,
      calendarStatus: this.calendarStatus,
      outlookMailStatus: this.outlookMailStatus,
      control: this.control,
    };
  }

  private changed() {
    this.host.changed();
  }

  showToast(text: string) {
    this.toast = { id: Date.now(), text };
    this.changed();
  }

  // MARK: Einstellungen

  private get settingsFile() {
    return path.join(this.host.dataDir, "settings.json");
  }

  private loadSettings(): Settings {
    try {
      const raw = JSON.parse(fs.readFileSync(this.settingsFile, "utf8"));
      return { ...DEFAULT_SETTINGS, ...raw };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  updateSettings(patch: Partial<Settings>) {
    const before = this.settings;
    this.settings = { ...this.settings, ...patch };
    fs.mkdirSync(this.host.dataDir, { recursive: true });
    fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2));
    if (patch.pomodoroEnabled !== undefined && patch.pomodoroEnabled !== before.pomodoroEnabled) {
      this.pomodoroEnabledChanged();
    }
    if (patch.remindOpenWorklogs !== undefined || patch.roundingStep !== undefined || patch.roundingMode !== undefined) {
      this.refreshOpenCloseDays();
    }
    this.changed();
  }

  get rules(): B.BookingRules {
    return { roundingStep: this.settings.roundingStep, roundingMode: this.settings.roundingMode };
  }

  get meConfig(): ME.ManageEngineConfig {
    return { baseURL: this.settings.meBaseURL, authKind: this.settings.meAuthKind, technicianID: this.settings.meTechnicianID };
  }

  setMEToken(value: string) {
    this.host.setSecret("manageengine", value.trim());
    this.refreshOpenCloseDays();
    this.changed();
  }

  setReflection(day: string, text: string) {
    this.updateSettings({ reflections: { ...this.settings.reflections, [day]: text } });
  }

  // MARK: Hilfen

  task(id: UUID | null | undefined): TaskItem | undefined {
    return id ? this.data.tasks.find((t) => t.id === id) : undefined;
  }

  resolvedTask(task: TaskItem): TaskItem {
    return resolved(task, this.task(task.parentID));
  }

  get runningEntry(): TimeEntry | null {
    return Timer.running(this.data.entries);
  }

  get runningTask(): TaskItem | undefined {
    return this.task(this.runningEntry?.taskID);
  }

  get runningBreak(): WorkBreak | undefined {
    return this.data.breaks.find((b) => b.end === null);
  }

  get todayTasks(): TaskItem[] {
    return Plan.tasksFor(this.today, this.data.tasks);
  }

  get focusTask(): TaskItem | undefined {
    const focused = this.task(this.focusedTaskID);
    if (focused && !isDone(focused)) return focused;
    return this.runningTask ?? this.todayTasks.find((t) => !isDone(t));
  }

  persist(task: TaskItem) {
    this.store.saveTask(task);
    const index = this.data.tasks.findIndex((t) => t.id === task.id);
    if (index >= 0) this.data.tasks[index] = task;
    else this.data.tasks.push(task);
    this.markOwnWrite();
  }

  private saveEntry(entry: TimeEntry) {
    this.store.saveEntry(entry);
    const index = this.data.entries.findIndex((e) => e.id === entry.id);
    if (index >= 0) this.data.entries[index] = entry;
    else this.data.entries.push(entry);
    this.markOwnWrite();
  }

  private saveBooking(booking: Booking) {
    this.store.saveBooking(booking);
    const index = this.data.bookings.findIndex((b) => b.id === booking.id);
    if (index >= 0) this.data.bookings[index] = booking;
    else this.data.bookings.push(booking);
    this.markOwnWrite();
  }

  /** Eigene Schreibvorgänge zählen nicht als „von außen geändert“. */
  private markOwnWrite() {
    this.dataVersion = this.store.dataVersion();
  }

  private cleanUp() {
    for (const task of this.data.tasks) {
      if (!task.title.includes("&")) continue;
      const title = decodeEntities(task.title);
      if (title !== task.title) this.persist({ ...task, title });
    }
  }

  private ensureStandingTasks() {
    if (this.settings.standingCreated) return;
    if (!this.data.tasks.some((t) => t.isStanding)) {
      Plan.DEFAULT_STANDING_TITLES.forEach((title, i) => this.persist(makeTask({ title, isStanding: true, sortIndex: i + 1 })));
    }
    this.updateSettings({ standingCreated: true });
  }

  private rollOver() {
    for (const task of Plan.rollOver(this.data.tasks, this.today)) this.persist(task);
  }

  // MARK: Aufgaben

  addTask(rawTitle: string, options: { plannedDate?: string | null; customerID?: UUID | null; parentID?: UUID | null; top?: boolean; standing?: boolean } = {}): TaskItem | null {
    const { title, minutes } = splitTitle(rawTitle);
    if (!title) return null;
    const planned = options.plannedDate === undefined ? null : options.plannedDate;
    let sortIndex: number;
    if (options.parentID) {
      sortIndex = Plan.nextSortIndex(Plan.subtasksOf(options.parentID, this.data.tasks));
    } else if (planned) {
      const dayTasks = Plan.tasksFor(planned, this.data.tasks);
      sortIndex = options.top ? Math.min(0, ...dayTasks.map((t) => t.sortIndex)) - 1 : Plan.nextSortIndex(dayTasks);
    } else {
      sortIndex = Plan.nextSortIndex(this.data.tasks.filter((t) => t.plannedDate === null));
    }
    const parent = this.task(options.parentID);
    const task = makeTask({
      title, estimateMinutes: minutes, plannedDate: options.parentID ? null : planned, sortIndex,
      customerID: options.customerID ?? null, parentID: parent?.id ?? null, isStanding: !!options.standing,
    });
    this.persist(task);
    this.changed();
    return task;
  }

  updateTask(id: UUID, patch: Partial<TaskItem>) {
    const task = this.task(id);
    if (!task) return;
    const next = { ...task, ...patch, id: task.id };
    if (patch.title !== undefined) next.title = patch.title.trim() || task.title;
    this.persist(next);
    this.refreshOpenCloseDays();
    this.changed();
  }

  deleteTask(id: UUID) {
    const ids = [id, ...this.data.tasks.filter((t) => t.parentID === id).map((t) => t.id)];
    for (const taskID of ids) {
      this.store.deleteTask(taskID);
      this.data.tasks = this.data.tasks.filter((t) => t.id !== taskID);
      this.data.entries = this.data.entries.filter((e) => e.taskID !== taskID);
      this.data.bookings = this.data.bookings.filter((b) => b.taskID !== taskID);
    }
    if (this.focusedTaskID === id) this.focusedTaskID = null;
    this.markOwnWrite();
    this.changed();
  }

  complete(id: UUID) {
    const task = this.task(id);
    if (!task || task.isStanding) return;
    if (this.runningEntry?.taskID === id) this.stopTracking();
    this.persist({ ...task, status: "done", completedAt: Date.now() });
    if (this.focusedTaskID === id) this.focusedTaskID = Plan.nextOpenTask(id, this.todayTasks)?.id ?? null;
    this.changed();
  }

  reopen(id: UUID) {
    const task = this.task(id);
    if (!task) return;
    this.persist({ ...task, status: "open", completedAt: null, plannedDate: task.plannedDate ?? (task.parentID ? null : this.today) });
    this.changed();
  }

  /** Auf einen Tag planen (`null` = Eingang). Unteraufgaben werden einzeln geplant. */
  plan(id: UUID, day: string | null) {
    const task = this.task(id);
    if (!task) return;
    const next = { ...task, plannedDate: day };
    if (day) {
      const dayTasks = Plan.tasksFor(day, this.data.tasks).filter((t) => t.id !== id);
      if (task.parentID) next.daySortIndex = Plan.nextDayIndex(dayTasks);
      else next.sortIndex = Plan.nextSortIndex(dayTasks);
    } else if (task.parentID) {
      next.daySortIndex = null;
    }
    if (task.plannedDate !== day) next.scheduledStart = null;
    this.persist(next);
    this.changed();
  }

  reorderDay(day: string, ids: UUID[]) {
    for (const task of Plan.reorder(Plan.tasksFor(day, this.data.tasks), ids)) this.persist(task);
    this.changed();
  }

  reorderSubtasks(parentID: UUID, ids: UUID[]) {
    ids.forEach((id, index) => {
      const task = this.task(id);
      if (task && task.parentID === parentID) this.persist({ ...task, sortIndex: index + 1 });
    });
    this.changed();
  }

  focus(id: UUID | null) {
    this.focusedTaskID = id;
    this.changed();
  }

  focusNext() {
    const next = Plan.nextOpenTask(this.focusTask?.id ?? null, this.todayTasks);
    this.focusedTaskID = next?.id ?? null;
    this.changed();
  }

  // MARK: Timer

  startTimer(id: UUID) {
    this.endBreakForWork();
    this.applyTimer(Timer.start(id, this.data.entries, Date.now()));
    this.focusedTaskID = id;
    this.pomodoroTimerStarted(id);
    this.changed();
  }

  startTimerSince(id: UUID, since: number) {
    this.endBreakForWork();
    this.applyTimer(Timer.startSince(id, this.data.entries, since, Date.now()));
    this.focusedTaskID = id;
    this.pomodoroTimerStarted(id);
    this.changed();
  }

  stopTimer() {
    this.stopTracking();
    if (this.pomodoro?.phase === "work") this.pomodoro = null;
    this.changed();
  }

  toggleTimer(id: UUID) {
    if (this.runningEntry?.taskID === id) this.stopTimer();
    else this.startTimer(id);
  }

  toggleTimerForFocus() {
    if (this.runningBreak) this.endBreak(true);
    else if (this.runningEntry) this.stopTimer();
    else if (this.focusTask) this.startTimer(this.focusTask.id);
  }

  /** Falsche Aufgabe gestartet: die laufende Zeit wandert samt Start zur richtigen. */
  switchTask(id: UUID) {
    const target = this.task(id);
    if (!target || isDone(target)) return;
    const moved = Timer.reassignRunning(id, this.data.entries);
    if (moved) {
      this.saveEntry(moved);
      if (this.pomodoro?.phase === "work") this.pomodoro = { ...this.pomodoro, taskID: id };
      this.showToast(`Läuft jetzt für „${target.title}“, samt der Zeit seit dem Start`);
    }
    this.focusedTaskID = id;
    this.changed();
  }

  private stopTracking() {
    this.applyTimer(Timer.stop(this.data.entries, Date.now()));
  }

  private applyTimer(change: Timer.TimerChange) {
    for (const entry of change.discarded) {
      this.store.deleteEntry(entry.id);
      this.data.entries = this.data.entries.filter((e) => e.id !== entry.id);
    }
    for (const entry of change.stopped) this.saveEntry(entry);
    if (change.restarted) this.saveEntry(change.restarted);
    if (change.started) this.saveEntry(change.started);
    this.markOwnWrite();
  }

  // MARK: Zeiteinträge

  addEntry(taskID: UUID | null, start: number, end: number, note = "") {
    if (end <= start) return;
    this.saveEntry(makeEntry({ taskID, start, end, note }));
    this.refreshOpenCloseDays();
    this.changed();
  }

  /** „Zeit nachtragen“ mit neuer Aufgabe (erledigt). */
  addEntryWithNewTask(title: string, start: number, end: number, customerID: UUID | null) {
    const task = this.addTask(title, { plannedDate: D.dayOf(start), customerID });
    if (!task) return;
    this.persist({ ...task, status: "done", completedAt: end });
    this.addEntry(task.id, start, end);
  }

  updateEntry(id: UUID, patch: Partial<TimeEntry>) {
    const entry = this.data.entries.find((e) => e.id === id);
    if (!entry) return;
    const next = { ...entry, ...patch, id };
    if (next.end !== null && next.end <= next.start) return;
    this.saveEntry(next);
    this.refreshOpenCloseDays();
    this.changed();
  }

  deleteEntry(id: UUID) {
    this.store.deleteEntry(id);
    this.data.entries = this.data.entries.filter((e) => e.id !== id);
    this.markOwnWrite();
    this.refreshOpenCloseDays();
    this.changed();
  }

  // MARK: Mittagspause

  startBreak() {
    if (this.runningBreak) return;
    const resume = this.runningEntry?.taskID ?? null;
    this.stopTracking();
    if (this.pomodoro?.phase === "work") this.pomodoro = null;
    const item: WorkBreak = { id: newID(), start: Date.now(), end: null, note: "", resumeTaskID: resume };
    this.store.saveBreak(item);
    this.data.breaks.push(item);
    this.markOwnWrite();
    this.changed();
  }

  endBreak(resume: boolean) {
    const current = this.runningBreak;
    if (!current) return;
    const ended = { ...current, end: Date.now() };
    this.store.saveBreak(ended);
    this.data.breaks = this.data.breaks.map((b) => (b.id === ended.id ? ended : b));
    this.markOwnWrite();
    const task = this.task(current.resumeTaskID);
    if (resume && task && !isDone(task)) this.startTimer(task.id);
    this.changed();
  }

  private endBreakForWork() {
    const current = this.runningBreak;
    if (!current) return;
    const ended = { ...current, end: Date.now() };
    this.store.saveBreak(ended);
    this.data.breaks = this.data.breaks.map((b) => (b.id === ended.id ? ended : b));
  }

  addBreak(start: number, end: number) {
    if (end <= start) return;
    const item: WorkBreak = { id: newID(), start, end, note: "", resumeTaskID: null };
    this.store.saveBreak(item);
    this.data.breaks.push(item);
    this.markOwnWrite();
    this.changed();
  }

  deleteBreak(id: UUID) {
    this.store.deleteBreak(id);
    this.data.breaks = this.data.breaks.filter((b) => b.id !== id);
    this.markOwnWrite();
    this.changed();
  }

  // MARK: Kunden

  addCustomer(name: string): Customer | null {
    const clean = name.trim();
    if (!clean) return null;
    const used = new Set(this.data.customers.map((c) => c.colorIndex));
    let color = 0;
    while (used.has(color) && color < 8) color++;
    const customer = makeCustomer({ name: clean, colorIndex: color % 8 });
    this.store.saveCustomer(customer);
    this.data.customers.push(customer);
    this.markOwnWrite();
    this.changed();
    return customer;
  }

  updateCustomer(id: UUID, patch: Partial<Customer>) {
    const customer = this.data.customers.find((c) => c.id === id);
    if (!customer) return;
    const next = { ...customer, ...patch, id };
    this.store.saveCustomer(next);
    this.data.customers = this.data.customers.map((c) => (c.id === id ? next : c));
    this.markOwnWrite();
    this.changed();
  }

  deleteCustomer(id: UUID) {
    this.store.deleteCustomer(id);
    this.data.customers = this.data.customers.filter((c) => c.id !== id);
    this.data.tasks = this.data.tasks.map((t) => (t.customerID === id ? { ...t, customerID: null } : t));
    this.markOwnWrite();
    this.changed();
  }

  private customerIDForAccount(account: string | null): UUID | null {
    if (!account) return null;
    const existing = this.data.customers.find((c) => c.manageEngineAccount === account || c.name.toLowerCase() === account.toLowerCase());
    if (existing) return existing.id;
    const created = this.addCustomer(account);
    if (created) this.updateCustomer(created.id, { manageEngineAccount: account });
    return created?.id ?? null;
  }

  // MARK: Zeitblöcke im Kalender

  /** Zeitblock einer Aufgabe (auf 15 Minuten gerundet); `null` entfernt ihn. */
  schedule(id: UUID, start: number | null) {
    const task = this.task(id);
    if (!task) return;
    if (start === null) {
      this.persist({ ...task, scheduledStart: null });
    } else {
      const snapped = Math.round(start / 900_000) * 900_000;
      const day = D.dayOf(snapped);
      const next = { ...task, scheduledStart: snapped };
      if (task.plannedDate !== day) {
        next.plannedDate = day;
        const dayTasks = Plan.tasksFor(day, this.data.tasks).filter((t) => t.id !== id);
        if (task.parentID) next.daySortIndex = Plan.nextDayIndex(dayTasks);
        else next.sortIndex = Plan.nextSortIndex(dayTasks);
      }
      this.persist(next);
    }
    this.changed();
  }

  // MARK: Meetings und Kundenordner

  meeting(id: UUID | null | undefined): Meeting | undefined {
    return id ? this.data.meetings.find((m) => m.id === id) : undefined;
  }

  tasksFromMeeting(id: UUID): TaskItem[] {
    return this.data.tasks.filter((t) => t.meetingID === id).sort((a, b) => a.createdAt - b.createdAt);
  }

  /** Meeting-Fenster für eine Aufgabe: das Meeting, aus dem sie stammt, oder der Termin, aus dem sie erfasst wurde. */
  meetingContextForTask(taskID: UUID): MT.MeetingContext | null {
    const task = this.task(taskID);
    if (!task) return null;
    const meeting = this.meeting(task.meetingID);
    if (meeting) return MT.contextFromMeeting(meeting);
    if (task.source !== "calendar" || !task.externalID) return null;
    const event = this.events.find((e) => e.id === task.externalID);
    if (event) return MT.contextFromEvent(event);
    const saved = this.data.meetings.find((m) => m.eventID === task.externalID);
    if (saved) return MT.contextFromMeeting(saved);
    const own = this.data.entries.filter((e) => e.taskID === task.id).sort((a, b) => a.start - b.start);
    const start = own[0]?.start ?? task.completedAt ?? Date.now();
    const end = own[own.length - 1]?.end ?? start + (task.estimateMinutes ?? 30) * 60_000;
    return { meetingID: null, eventID: task.externalID, title: task.title, start, end };
  }

  /** Kunde, der für ein Meeting naheliegt: der gespeicherte, der der erfassten Aufgabe, sonst der zuletzt für diesen Titel gewählte. */
  suggestedMeetingCustomer(context: MT.MeetingContext): UUID | null {
    const meeting = MT.meetingFor(context, this.data.meetings);
    if (meeting) return meeting.customerID;
    if (context.eventID) {
      const logged = this.data.tasks.find((t) => t.source === "calendar" && t.externalID === context.eventID);
      if (logged?.customerID) return logged.customerID;
    }
    const remembered = this.settings.meetingCustomers[context.title.trim().toLowerCase()];
    return remembered && this.data.customers.some((c) => c.id === remembered) ? remembered : null;
  }

  private persistMeeting(meeting: Meeting) {
    this.store.saveMeeting(meeting);
    const index = this.data.meetings.findIndex((m) => m.id === meeting.id);
    if (index >= 0) this.data.meetings[index] = meeting;
    else this.data.meetings.push(meeting);
    this.markOwnWrite();
  }

  /** Legt das Meeting an oder ändert seinen Kunden; merkt sich den Kunden für diesen Termintitel. */
  saveMeeting(context: MT.MeetingContext, customerID: UUID | null): Meeting {
    const existing = MT.meetingFor(context, this.data.meetings);
    const meeting: Meeting = existing
      ? { ...existing, customerID }
      : {
        id: newID(), eventID: context.eventID, title: context.title, start: context.start, end: context.end, customerID,
        transcriptPath: null, processedAt: null, createdAt: Date.now(),
      };
    this.persistMeeting(meeting);
    this.updateSettings({ meetingCustomers: { ...this.settings.meetingCustomers, [context.title.trim().toLowerCase()]: customerID } });
    this.changed();
    return meeting;
  }

  /** Legt das Transkript als Datei im Ordner des Kunden ab (unter „Meetings“) und merkt sie am Meeting. */
  storeTranscript(context: MT.MeetingContext, customerID: UUID | null, text: string): string {
    const cleaned = MT.isVTT(text) ? MT.plainTranscript(text) : text.replace(/^\uFEFF/, "");
    if (!cleaned.trim()) throw new Error("Das Transkript ist leer.");
    const customer = this.data.customers.find((c) => c.id === customerID);
    const folder = customer
      ? path.join(this.ensureFolder(customer.id), MT.MEETINGS_FOLDER)
      : path.join(this.host.dataDir, MT.MEETINGS_FOLDER);
    fs.mkdirSync(folder, { recursive: true });
    const meeting = this.saveMeeting(context, customerID);
    const file = path.join(folder, MT.fileName(context.title, context.start));
    fs.writeFileSync(file, MT.documentText(context.title, context.start, context.end, customer?.name ?? null, cleaned), "utf8");
    this.persistMeeting({ ...meeting, transcriptPath: file });
    this.host.log("info", "Meeting", `Transkript abgelegt (${cleaned.length} Zeichen)`);
    this.changed();
    return file;
  }

  /** Meeting ohne (weitere) Aufgaben abschließen. */
  markMeetingProcessed(context: MT.MeetingContext) {
    const meeting = MT.meetingFor(context, this.data.meetings);
    if (!meeting || meeting.processedAt) return;
    this.persistMeeting({ ...meeting, processedAt: Date.now() });
    this.changed();
  }

  /** Basisordner für neue Kundenordner (Einstellungen › Claude), Standard „Kunden“ im Benutzerordner. */
  get customerFoldersBase(): string {
    return this.settings.customerFoldersBase.trim() || path.join(os.homedir(), "Kunden");
  }

  /** Ordner des Kunden; fehlt er, wird er im Basisordner angelegt (mit „Meetings“ und einer ersten CLAUDE.md). */
  ensureFolder(customerID: UUID): string {
    const customer = this.data.customers.find((c) => c.id === customerID);
    if (!customer) throw new Error("Der Kunde wurde nicht gefunden.");
    const folder = customer.folderPath?.trim() || path.join(this.customerFoldersBase, MT.folderName(customer.name));
    fs.mkdirSync(path.join(folder, MT.MEETINGS_FOLDER), { recursive: true });
    const instructions = path.join(folder, MT.INSTRUCTIONS_FILE);
    if (!fs.existsSync(instructions)) fs.writeFileSync(instructions, MT.claudeInstructions(customer.name), "utf8");
    if (customer.folderPath !== folder) {
      this.updateCustomer(customer.id, { folderPath: folder });
      this.host.log("info", "Kundenordner", "Angelegt bzw. verknüpft");
    }
    return folder;
  }

  /** Vorhandenen Ordner für den Kunden nehmen (oder die Verknüpfung lösen). */
  setCustomerFolder(customerID: UUID, folder: string | null) {
    this.updateCustomer(customerID, { folderPath: folder?.trim() || null });
  }

  // MARK: Outlook (klassische App über COM)

  /** Termine einer Spanne laden (Standard: diese und nächste Woche plus die letzte). */
  async loadCalendar(fromDay?: string, toDay?: string): Promise<void> {
    if (!this.settings.outlookCalendar || !this.host.outlook) {
      if (this.events.length) {
        this.events = [];
        this.changed();
      }
      return;
    }
    const monday = D.startOfWeek(this.today);
    const from = D.startMs(fromDay ?? D.addDays(monday, -7));
    const to = D.startMs(toDay ? D.addDays(toDay, 1) : D.addDays(monday, 14));
    this.lastCalendarLoad = Date.now();
    try {
      const loaded = await this.host.outlook.events(from, to, this.settings.outlookStartIfClosed);
      const keep = this.events.filter((e) => e.end <= from || e.start >= to);
      this.events = [...keep, ...loaded].sort((a, b) => a.start - b.start);
      this.eventsRange = { from: Math.min(from, this.eventsRange?.from ?? from), to: Math.max(to, this.eventsRange?.to ?? to) };
      this.calendarStatus = `${loaded.length} Termine aus Outlook geladen (${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}).`;
    } catch (error) {
      this.calendarStatus = `Outlook-Kalender: ${(error as Error).message}`;
      this.host.log("warning", "Outlook", this.calendarStatus);
    }
    this.changed();
  }

  /** Termin als erfasste Zeit übernehmen: erledigte Aufgabe mit dem Zeitraum des Termins. */
  logEvent(eventID: string, title?: string, customerID?: UUID | null) {
    const event = this.events.find((e) => e.id === eventID);
    if (!event || this.data.tasks.some((t) => t.source === "calendar" && t.externalID === event.id)) return;
    const task = makeTask({
      title: title?.trim() || (event.showsTitle ? event.title || "Termin" : "Termin"), customerID: customerID ?? null, source: "calendar",
      externalID: event.id, plannedDate: D.dayOf(event.start), estimateMinutes: Math.round((event.end - event.start) / 60_000),
      status: "done", completedAt: event.end, sortIndex: Plan.nextSortIndex(Plan.tasksFor(D.dayOf(event.start), this.data.tasks)),
    });
    this.persist(task);
    this.saveEntry(makeEntry({ taskID: task.id, start: event.start, end: event.end }));
    this.changed();
  }

  private mailTask(mail: { id: string; subject: string; from: string; received: number }, day: string | null): TaskItem {
    return makeTask({
      title: decodeEntities(mail.subject?.trim() || "Mail ohne Betreff"), source: "mail", externalID: mail.id,
      notes: mail.from ? `Von: ${mail.from}` : "", plannedDate: day, createdAt: mail.received || Date.now(),
      sortIndex: day ? Plan.nextSortIndex(Plan.tasksFor(day, this.data.tasks)) : 0,
    });
  }

  /** Markierte Mails aus Outlook als Aufgaben in den Eingang (jede nur einmal). */
  async importOutlookMails(): Promise<void> {
    if (!this.host.outlook) return;
    this.lastMailImport = Date.now();
    try {
      const mails = await this.host.outlook.flaggedMails();
      const known = new Set([...this.settings.importedMailIDs, ...this.data.tasks.filter((t) => t.source === "mail" && t.externalID).map((t) => t.externalID!)]);
      const fresh = mails.filter((m) => m.id && !known.has(m.id));
      for (const mail of fresh) this.persist(this.mailTask(mail, null));
      if (fresh.length) this.updateSettings({ importedMailIDs: [...this.settings.importedMailIDs, ...fresh.map((m) => m.id)].slice(-1000) });
      this.outlookMailStatus = fresh.length ? `${fresh.length} markierte Mail(s) im Eingang.` : `Keine neuen markierten Mails (${mails.length} markiert).`;
    } catch (error) {
      this.outlookMailStatus = `Outlook-Mails: ${(error as Error).message}`;
    }
    this.changed();
  }

  /** Die in Outlook ausgewählten Mails übernehmen (Eingang oder heute). */
  async importSelectedMails(today: boolean): Promise<number> {
    if (!this.host.outlook) return 0;
    try {
      const mails = await this.host.outlook.selectedMails();
      if (!mails.length) {
        this.showToast("In Outlook ist keine Mail ausgewählt.");
        return 0;
      }
      for (const mail of mails) this.persist(this.mailTask(mail, today ? this.today : null));
      this.showToast(mails.length === 1 ? `„${mails[0].subject}“ übernommen` : `${mails.length} Mails übernommen`);
      this.changed();
      return mails.length;
    } catch (error) {
      this.showToast((error as Error).message);
      return 0;
    }
  }

  // MARK: Tag planen

  /** Offene Aufgaben ohne Zeitblock in freie Lücken neben Terminen und Blöcken legen. Gibt zurück, was nicht passte. */
  autoScheduleToday(): number {
    const now = Date.now();
    const window = { start: D.at(this.today, this.settings.workdayStart), end: D.at(this.today, this.settings.workdayEnd) };
    const open = this.todayTasks.filter((t) => !isDone(t) && t.scheduledStart === null && !t.isStanding);
    const busy = [
      ...this.events.filter((e) => !e.isAllDay && e.end > window.start && e.start < window.end).map((e) => ({ start: e.start, end: e.end })),
      ...this.todayTasks.filter((t) => t.scheduledStart !== null).map((t) => ({ start: t.scheduledStart!, end: t.scheduledStart! + Math.max(15, t.estimateMinutes ?? 30) * 60_000 })),
    ];
    const placed = Free.autoSchedule(open.map((t) => ({ id: t.id, minutes: Math.max(15, t.estimateMinutes ?? 30) })), Free.gaps(window, busy), Math.max(now, window.start));
    for (const [id, start] of placed) {
      const task = this.task(id);
      if (task) this.persist({ ...task, scheduledStart: start });
    }
    this.changed();
    return open.length - placed.size;
  }

  finishPlanning() {
    this.updateSettings({ lastPlannedDay: this.today });
  }

  // MARK: Krank und Urlaub

  addAbsence(kind: AbsenceKind, from: string, through: string, halfDay = false, note = ""): number {
    const created = A.make(kind, from, through, halfDay, note).filter((a) => !this.data.absences.some((x) => x.day === a.day));
    for (const absence of created) {
      this.store.saveAbsence(absence);
      this.data.absences.push(absence);
    }
    this.markOwnWrite();
    for (const absence of created) if (!absence.halfDay) this.moveOpenTasks(absence.day, false);
    this.changed();
    return created.length;
  }

  removeAbsence(day: string) {
    for (const absence of this.data.absences.filter((a) => a.day === day)) this.store.deleteAbsence(absence.id);
    this.data.absences = this.data.absences.filter((a) => a.day !== day);
    this.markOwnWrite();
    this.changed();
  }

  /** Offene Aufgaben eines Tages auf den nächsten Arbeitstag. */
  moveOpenTasks(day: string, notify = true) {
    const target = A.nextWorkingDay(day, this.data.absences);
    const open = Plan.tasksFor(day, this.data.tasks).filter((t) => !isDone(t) && !t.isStanding);
    let index = Plan.nextSortIndex(Plan.tasksFor(target, this.data.tasks));
    for (const task of open) this.persist({ ...task, plannedDate: target, scheduledStart: null, ...(task.parentID ? { daySortIndex: index++ } : { sortIndex: index++ }) });
    if (notify && open.length) this.showToast(`${open.length} Aufgabe(n) auf ${D.shortLabel(target)} verschoben`);
    this.changed();
  }

  // MARK: Ziele

  addLongGoal(title: string, dueDate: string | null, targetMinutes: number | null, customerID: UUID | null = null): UUID | null {
    const clean = title.trim();
    if (!clean) return null;
    const goal: LongGoal = { id: newID(), title: clean, customerID, dueDate, targetMinutes, notes: "", isDone: false, completedAt: null, createdAt: Date.now() };
    this.store.saveLongGoal(goal);
    this.data.longGoals.push(goal);
    this.markOwnWrite();
    this.changed();
    return goal.id;
  }

  updateLongGoal(id: UUID, patch: Partial<LongGoal>) {
    const goal = this.data.longGoals.find((g) => g.id === id);
    if (!goal) return;
    const next = { ...goal, ...patch, id };
    if (patch.isDone !== undefined) next.completedAt = patch.isDone ? Date.now() : null;
    this.store.saveLongGoal(next);
    this.data.longGoals = this.data.longGoals.map((g) => (g.id === id ? next : g));
    this.markOwnWrite();
    this.changed();
  }

  deleteLongGoal(id: UUID) {
    this.store.deleteLongGoal(id);
    this.data.longGoals = this.data.longGoals.filter((g) => g.id !== id);
    this.data.tasks = this.data.tasks.map((t) => (t.longGoalID === id ? { ...t, longGoalID: null } : t));
    this.markOwnWrite();
    this.changed();
  }

  addWeeklyGoal(weekStart: string, title: string, customerID: UUID | null = null) {
    const clean = title.trim();
    if (!clean) return;
    const goal: WeeklyGoal = { id: newID(), weekStart, customerID, title: clean, isDone: false, createdAt: Date.now() };
    this.store.saveWeeklyGoal(goal);
    this.data.goals.push(goal);
    this.markOwnWrite();
    this.changed();
  }

  toggleWeeklyGoal(id: UUID) {
    const goal = this.data.goals.find((g) => g.id === id);
    if (!goal) return;
    const next = { ...goal, isDone: !goal.isDone };
    this.store.saveWeeklyGoal(next);
    this.data.goals = this.data.goals.map((g) => (g.id === id ? next : g));
    this.markOwnWrite();
    this.changed();
  }

  deleteWeeklyGoal(id: UUID) {
    this.store.deleteWeeklyGoal(id);
    this.data.goals = this.data.goals.filter((g) => g.id !== id);
    this.markOwnWrite();
    this.changed();
  }

  // MARK: Pomodoro

  get pomodoroSettings(): P.PomodoroSettings {
    return P.pomodoroSettings({
      workMinutes: this.settings.pomodoroWork, shortBreakMinutes: this.settings.pomodoroShortBreak,
      longBreakMinutes: this.settings.pomodoroLongBreak, roundsUntilLongBreak: this.settings.pomodoroRounds,
    });
  }

  private pomodoroEnabledChanged() {
    if (this.settings.pomodoroEnabled) {
      const running = this.runningEntry;
      if (running?.taskID && !this.pomodoro) this.pomodoro = P.startWork(null, running.taskID, Date.now());
    } else {
      this.pomodoro = null;
    }
  }

  /** Pomodoro an: jeder Timer-Start startet auch die Runde. */
  private pomodoroTimerStarted(taskID: UUID) {
    if (!this.settings.pomodoroEnabled) return;
    this.pomodoroDismissedEntryID = null;
    if (this.pomodoro?.phase === "work") this.pomodoro = { ...this.pomodoro, taskID };
    else this.pomodoro = P.startWork(this.pomodoro, taskID, Date.now());
  }

  /** Timer von außen gestartet (Claude): die Runde läuft trotzdem mit. */
  private syncPomodoroWithTimer() {
    const running = this.runningEntry;
    if (!this.settings.pomodoroEnabled || !running?.taskID || running.id === this.pomodoroDismissedEntryID) return;
    const now = Date.now();
    if (this.pomodoro) {
      if (this.pomodoro.phase === "work" || running.start <= this.pomodoro.phaseStart) return;
      this.pomodoro = P.startWork(this.pomodoro, running.taskID, now);
    } else {
      this.pomodoro = P.startWork(null, running.taskID, now - running.start < 120_000 ? running.start : now);
    }
    this.changed();
  }

  skipPomodoroBreak() {
    if (!this.pomodoro) return;
    this.pomodoro = P.skipBreak(this.pomodoro, Date.now());
    this.changed();
  }

  continuePomodoro() {
    const remembered = this.pomodoro?.taskID && !isDone(this.task(this.pomodoro.taskID) ?? ({ status: "done" } as TaskItem)) ? this.pomodoro.taskID : null;
    const taskID = remembered ?? this.focusTask?.id;
    if (!taskID) return;
    if (this.pomodoro && P.isBreak(this.pomodoro.phase)) this.pomodoro = P.skipBreak(this.pomodoro, Date.now());
    this.startTimer(taskID);
  }

  endPomodoro() {
    this.pomodoroDismissedEntryID = this.runningEntry?.id ?? null;
    this.pomodoro = null;
    this.changed();
  }

  private checkPomodoro() {
    if (!this.pomodoro) return;
    const next = P.advance(this.pomodoro, this.pomodoroSettings, Date.now());
    if (!next) return;
    const s = this.pomodoroSettings;
    if (P.isBreak(next.phase)) {
      if (this.runningEntry) this.stopTracking();
      if (this.pomodoroCountDay !== this.today) {
        this.pomodorosToday = 0;
        this.pomodoroCountDay = this.today;
      }
      this.pomodorosToday += 1;
      this.pomodoro = next;
      const minutes = next.phase === "longBreak" ? s.longBreakMinutes : s.shortBreakMinutes;
      this.host.notify(next.phase === "longBreak" ? "Lange Pause" : "Pause",
        `${next.completedInSet}. Pomodoro geschafft. ${minutes} Minuten Pause, die Zeit läuft nicht mit.`,
        next.phase === "longBreak" ? "longBreak" : "shortBreak");
    } else if (next.phase === "ready") {
      this.pomodoro = next;
      const title = this.task(next.taskID)?.title;
      this.host.notify("Pause vorbei", title ? `Weiter mit „${title}“.` : "Weiter geht's.", "resume");
      if (this.settings.pomodoroAutoContinue) this.continuePomodoro();
    }
    this.changed();
  }

  // MARK: Tagesabschluss und ManageEngine

  closeLines(day: string): B.BookingLine[] {
    return B.lines(day, this.data.tasks, this.data.entries, this.data.bookings, this.rules, Date.now());
  }

  refreshOpenCloseDays() {
    if (!this.manageEngine.isReady || !this.settings.remindOpenWorklogs) {
      this.openCloseDays = [];
      return;
    }
    const ignored = new Set(this.settings.ignoredOpenDays);
    this.openCloseDays = B.openDays(this.today, this.data.tasks, this.data.entries, this.data.bookings, this.rules, Date.now())
      .filter((d) => !ignored.has(d.day));
  }

  ignoreOpenDays(days: string[]) {
    const oldest = D.addDays(this.today, -30);
    const kept = [...new Set([...this.settings.ignoredOpenDays, ...days])].filter((d) => d >= oldest).sort();
    this.updateSettings({ ignoredOpenDays: kept });
    this.refreshOpenCloseDays();
    this.changed();
  }

  skipLine(day: string, taskID: UUID, minutes: number) {
    const line = this.closeLines(day).find((l) => l.id === taskID);
    if (!line) return;
    this.saveBooking(B.skipped(line, "manageEngine", minutes, Date.now()));
    this.refreshOpenCloseDays();
    this.changed();
  }

  unskipLine(day: string, taskID: UUID) {
    const booking = this.closeLines(day).find((l) => l.id === taskID)?.bookings.manageEngine;
    if (!booking || booking.status !== "skipped") return;
    this.saveBooking({ ...booking, status: "pending", updatedAt: Date.now() });
    this.refreshOpenCloseDays();
    this.changed();
  }

  skipOpenWorklogs(day: string): number {
    const open = this.closeLines(day).filter((l) => l.targets.length > 0 && !B.lineIsDone(l));
    for (const line of open) this.saveBooking(B.skipped(line, "manageEngine", line.minutes, Date.now()));
    this.refreshOpenCloseDays();
    this.changed();
    return open.length;
  }

  async bookDay(day: string, overrides: Record<UUID, number>): Promise<string> {
    await this.connectMissingTickets(day);
    for (const line of this.closeLines(day)) {
      for (const booking of B.prepare(line, overrides[line.id], Date.now())) this.saveBooking(booking);
    }
    const pending = B.due(this.data.bookings.filter((b) => b.day === day), "manageEngine", Date.now());
    let message = "Alle Worklogs sind gesendet.";
    if (pending.length) {
      message = this.manageEngine.isReady
        ? await this.sendManageEngine(pending)
        : `${pending.length} Worklog(s) warten, bis ManageEngine in den Einstellungen eingerichtet ist.`;
    }
    this.refreshOpenCloseDays();
    this.changed();
    return message;
  }

  private async sendManageEngine(due: Booking[]): Promise<string> {
    this.isSendingBookings = true;
    this.changed();
    let sent = 0;
    let failedCount = 0;
    try {
      for (const original of due) {
        const booking = { ...original };
        const key = await this.ticketKeyFor(booking);
        if (!key) {
          const number = this.task(booking.taskID) ? linkedTicketNumber(this.resolvedTask(this.task(booking.taskID)!)) : null;
          const error = number ? `Ticket #${number} wurde in ManageEngine nicht gefunden. Nummer prüfen oder das Ticket neu zuordnen.` : "Der Aufgabe ist kein Ticket zugeordnet.";
          this.saveBooking(B.failed(booking, error, Date.now()));
          this.host.log("error", "Worklog", error);
          failedCount++;
          continue;
        }
        booking.ticketKey = key;
        try {
          const reference = await this.manageEngine.addWorklog(key, booking.description, booking.minutes, this.worklogStart(booking),
            this.worklogType(this.task(booking.taskID)));
          this.saveBooking(B.confirmed(booking, reference, Date.now()));
          this.host.log("info", "Worklog", `Ticket ${key}: ${booking.minutes} Minuten gebucht`);
          sent++;
        } catch (error) {
          this.saveBooking(B.failed(booking, (error as Error).message, Date.now()));
          this.host.log("error", "Worklog", `Ticket ${key}: ${(error as Error).message}`);
          failedCount++;
        }
      }
    } finally {
      this.isSendingBookings = false;
    }
    if (failedCount === 0) return `${sent} Worklog(s) an ManageEngine gesendet.`;
    return `${sent} gesendet, ${failedCount} fehlgeschlagen (Grund in der Zeile).`;
  }

  async retryManageEngine(): Promise<string> {
    const due = B.due(this.data.bookings, "manageEngine", Date.now());
    if (!due.length) return "Nichts zu senden.";
    const result = await this.sendManageEngine(due);
    this.changed();
    return result;
  }

  worklogType(task: TaskItem | undefined): string {
    if (task?.worklogType) return task.worklogType;
    const parent = task ? this.task(task.parentID) : undefined;
    if (parent?.worklogType) return parent.worklogType;
    return this.settings.defaultWorklogType || "Ticketbearbeitung";
  }

  private worklogStart(booking: Booking): number {
    const line = this.closeLines(booking.day).find((l) => l.id === booking.taskID);
    const ids = line ? line.parts.map((p) => p.task.id) : [booking.taskID];
    const span = D.interval(booking.day);
    const starts = this.data.entries
      .filter((e) => e.taskID && ids.includes(e.taskID) && overlap(e, span, Date.now()) > 0)
      .map((e) => e.start);
    return starts.length ? Math.min(...starts) : D.at(booking.day, 9 * 60);
  }

  private async ticketKeyFor(booking: Booking): Promise<string | null> {
    if (booking.ticketKey) return booking.ticketKey;
    const current = this.task(booking.taskID);
    if (!current) return null;
    const effective = this.resolvedTask(current);
    const key = linkedTicketKey(effective);
    if (key) return key;
    const number = linkedTicketNumber(effective);
    return number ? this.lookUpTicketKey(number) : null;
  }

  private async lookUpTicketKey(number: string): Promise<string | null> {
    const search = await this.manageEngine.findTickets(number);
    const ticket = search.tickets.find((t) => t.number === number) ?? (search.tickets.length === 1 ? search.tickets[0] : undefined);
    if (!ticket) {
      this.host.log("warning", "Worklog", `Ticket #${number} nicht gefunden: ${search.attempts.join("; ")}`);
      return null;
    }
    this.rememberTicketKey(ticket, number);
    return ticket.key;
  }

  private rememberTicketKey(ticket: ME.Ticket, number: string) {
    for (const item of this.data.tasks) {
      if (item.source === "ticket" || item.ticketNumber !== number || item.ticketKey) continue;
      this.persist({ ...item, ticketKey: ticket.key, ticketTitle: item.ticketTitle || ticket.subject });
    }
  }

  async connectMissingTickets(day: string) {
    if (!this.manageEngine.isReady) return;
    const numbers = new Set(this.closeLines(day).filter((l) => l.issues.includes("missingTicketKey")).map((l) => linkedTicketNumber(l.task)).filter((n): n is string => !!n));
    for (const number of [...numbers].sort()) await this.lookUpTicketKey(number);
  }

  async importTickets(): Promise<void> {
    if (!this.manageEngine.isReady) {
      this.ticketSyncMessage = "ManageEngine ist noch nicht eingerichtet (Einstellungen › ManageEngine).";
      this.changed();
      return;
    }
    this.isSyncingTickets = true;
    this.changed();
    try {
      const tickets = await this.manageEngine.fetchTickets();
      let added = 0;
      let known = 0;
      for (const ticket of tickets) {
        this.updateTicketTitle(ticket);
        if (!ticket.isOpen) continue;
        if (this.data.tasks.some((t) => linkedTicketKey(t) === ticket.key || linkedTicketNumber(t) === ticket.number)) {
          known++;
          continue;
        }
        this.persist(makeTask({
          title: ticket.subject, customerID: this.customerIDForAccount(ticket.accountName), source: "ticket",
          externalID: ticket.number, externalURL: ticket.webURL, externalKey: ticket.key, ticketTitle: ticket.subject,
        }));
        added++;
      }
      this.lastTicketSync = Date.now();
      const open = tickets.filter((t) => t.isOpen).length;
      this.ticketSyncMessage = added === 0 ? "Keine neuen Tickets." : `${added} neue(s) Ticket(s) im Eingang.`;
      this.ticketSyncDetail = `${new Date().toLocaleTimeString("de-DE")}: ManageEngine lieferte ${tickets.length} Tickets. Offen: ${open}, davon schon in Tagwerk: ${known}, neu: ${added}.`;
      this.host.log("info", "Tickets", this.ticketSyncDetail);
    } catch (error) {
      this.ticketSyncMessage = (error as Error).message;
      this.ticketSyncDetail = `${new Date().toLocaleTimeString("de-DE")}: ${(error as Error).message}`;
      this.host.log("error", "Tickets", `Abruf fehlgeschlagen: ${(error as Error).message}`);
    } finally {
      this.isSyncingTickets = false;
      this.changed();
    }
  }

  private updateTicketTitle(ticket: ME.Ticket) {
    if (!ticket.subject) return;
    for (const task of this.data.tasks) {
      if ((linkedTicketKey(task) === ticket.key || linkedTicketNumber(task) === ticket.number) && task.ticketTitle !== ticket.subject) {
        this.persist({ ...task, ticketTitle: ticket.subject });
      }
    }
  }

  async findTickets(query: string) {
    return this.manageEngine.findTickets(query);
  }

  /** Aufgabe einem Ticket zuordnen (oder mit `null` lösen). */
  assignTicket(taskID: UUID, ticket: { number: string; key: string | null; subject: string | null } | null) {
    const task = this.task(taskID);
    if (!task) return;
    if (!ticket) {
      this.persist({ ...task, ticketNumber: null, ticketKey: null, ticketTitle: null });
    } else {
      this.persist({ ...task, ticketNumber: ticket.number.replace(/^#/, ""), ticketKey: ticket.key, ticketTitle: ticket.subject });
    }
    this.refreshOpenCloseDays();
    this.changed();
  }

  async testManageEngine(): Promise<{ ok: boolean; message: string; technicians: ME.Technician[] }> {
    try {
      const technicians = await this.manageEngine.testConnection();
      return { ok: true, message: `Verbindung steht. ${technicians.length} Techniker in den neuesten Tickets gefunden.`, technicians };
    } catch (error) {
      return { ok: false, message: (error as Error).message, technicians: [] };
    }
  }

  async searchTechnicians(query: string) {
    try {
      return { technicians: await this.manageEngine.searchTechnicians(query), error: null };
    } catch (error) {
      return { technicians: [], error: (error as Error).message };
    }
  }

  // MARK: Daten

  /** Mac-Datenbank übernehmen: ersetzt die Daten dieses Rechners (vorher wird gesichert). */
  importDatabase(file: string): { ok: boolean; message: string } {
    const info = inspectDatabase(file);
    if (!info.ok) return { ok: false, message: info.message };
    const target = this.store.file;
    this.backup(true);
    this.store.close();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(target + suffix, { force: true });
      } catch {
        // egal
      }
    }
    fs.copyFileSync(file, target);
    this.store = new Store(target);
    this.data = this.store.load();
    this.dataVersion = this.store.dataVersion();
    this.pomodoro = null;
    this.focusedTaskID = null;
    this.rollOver();
    this.refreshOpenCloseDays();
    this.host.log("info", "Daten", `Datenbank übernommen: ${info.tasks} Aufgaben, ${info.entries} Zeiteinträge`);
    this.changed();
    return { ok: true, message: `Übernommen: ${info.tasks} Aufgaben und ${info.entries} Zeiteinträge.` };
  }

  /** Tägliche Sicherung, die letzten 14 bleiben. */
  backup(force = false) {
    if (!force && this.settings.lastBackupDay === this.today) return;
    const dir = path.join(this.host.dataDir, "Sicherungen");
    const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
    try {
      this.store.backup(path.join(dir, `tagwerk-${stamp}.sqlite`));
      const files = fs.readdirSync(dir).filter((f) => f.startsWith("tagwerk-") && f.endsWith(".sqlite")).sort();
      for (const old of files.slice(0, Math.max(0, files.length - 14))) fs.rmSync(path.join(dir, old), { force: true });
      if (!force) this.updateSettings({ lastBackupDay: this.today });
    } catch (error) {
      this.host.log("error", "Sicherung", (error as Error).message);
    }
  }

  // MARK: Takt (jede Sekunde)

  tick() {
    const current = D.today();
    if (current !== this.today) {
      this.today = current;
      this.rollOver();
      this.backup();
      this.refreshOpenCloseDays();
      this.changed();
    }
    this.reloadIfChangedElsewhere();
    this.syncPomodoroWithTimer();
    this.checkPomodoro();
    this.tickCount++;
    if (this.tickCount % 60 === 10) {
      this.refreshOpenCloseDays();
      this.changed();
    }
    if (this.tickCount === 5) this.backup();
    if (this.settings.outlookCalendar && Date.now() - this.lastCalendarLoad > 5 * 60_000) void this.loadCalendar();
    if (this.settings.outlookFlaggedImport && Date.now() - this.lastMailImport > 15 * 60_000) void this.importOutlookMails();
    if (this.settings.meAutoFetch && this.manageEngine.isReady && !this.isSyncingTickets && Date.now() - this.lastTicketSync > 5 * 60_000) {
      this.lastTicketSync = Date.now();
      void this.importTickets();
    }
  }

  /** Hat der MCP-Server (Claude) etwas geändert, neu laden. */
  private reloadIfChangedElsewhere() {
    const version = this.store.dataVersion();
    if (version === this.dataVersion) return;
    this.dataVersion = version;
    this.data = this.store.load();
    this.refreshOpenCloseDays();
    this.changed();
  }

  // MARK: Leerlauf

  idleDetected(idleSeconds: number) {
    if (this.idlePrompt || !this.runningEntry) return;
    if (idleSeconds < this.settings.idleMinutes * 60) return;
    this.idlePrompt = { since: Date.now() - idleSeconds * 1000, minutes: Math.round(idleSeconds / 60) };
    this.changed();
  }

  /** Antwort auf „Du warst weg“: behalten, abziehen oder als Mittagspause eintragen. */
  resolveIdle(choice: "keep" | "discard" | "break") {
    const prompt = this.idlePrompt;
    this.idlePrompt = null;
    const running = this.runningEntry;
    if (!prompt || !running || choice === "keep") {
      this.changed();
      return;
    }
    const cut = Math.max(prompt.since, running.start);
    const taskID = running.taskID;
    this.saveEntry({ ...running, end: cut });
    if (choice === "break") this.addBreak(cut, Date.now());
    if (taskID) this.saveEntry(makeEntry({ taskID, start: Date.now() }));
    this.changed();
  }

  /** Für das Symbol in der Taskleiste */
  trayTitle(): string {
    const running = this.runningEntry;
    const task = this.runningTask;
    if (this.runningBreak) return "Mittagspause";
    if (!running) return "Tagwerk – kein Timer";
    const minutes = Math.floor((Date.now() - running.start) / 60_000);
    return `${task?.title ?? "Läuft"} · ${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  }

  ticketLabel(task: TaskItem): string | null {
    const effective = this.resolvedTask(task);
    if (!hasTicket(effective)) return null;
    const number = linkedTicketNumber(effective);
    return number ? `#${number}` : "Ticket";
  }
}
