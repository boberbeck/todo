// Werkzeuge für Claude (MCP), gleiche Namen und Parameter wie in der Mac-App (TagwerkTools.swift).
import * as A from "../core/absence";
import * as B from "../core/booking";
import * as G from "../core/goals";
import * as D from "../core/localDate";
import * as Plan from "../core/dayPlan";
import * as Timer from "../core/timerLogic";
import fs from "node:fs";
import { splitTitle } from "../core/durationParser";
import {
  hasTicket, isDone, linkedTicketNumber, makeCustomer, makeEntry, makeTask, newID, resolved,
  type Customer, type LongGoal, type Meeting, type TaskItem, type UUID,
} from "../core/models";
import type { Store } from "../core/store";
import { format, formatMinutes, trackedOn, trackedTask, trackedTaskOn } from "../core/timeMath";

export const INSTRUCTIONS =
  "Tagwerk ist die Aufgaben- und Zeiterfassungs-App des Nutzers (Windows). Aufgaben gehören optional zu einem Kunden, " +
  "haben einen geplanten Tag (sonst liegen sie im Eingang) und eine Schätzung in Minuten. Es läuft höchstens ein Timer. " +
  "Aufgaben können Unteraufgaben haben (aufgabe_anlegen mit unteraufgabe_von); diese erben Kunde und Ticket. " +
  "Eigene Aufgaben lassen sich einem Ticket aus ManageEngine zuordnen (Parameter ticket); die Zeit geht dann als Worklog dorthin. " +
  "Standardaufgaben (Werkzeug standardaufgaben, z. B. „Organisatorisches“) sind immer da und werden nie erledigt; " +
  "Zeit darauf erfasst man mit timer_starten und ihrer ID. Die Mittagspause zählt nicht als Arbeitszeit: pause_starten hält " +
  "den Timer an, pause_beenden macht (auf Wunsch) mit derselben Aufgabe weiter. " +
  "Lange Ziele (Werkzeug ziele) haben Zieldatum und Stundenziel; Aufgaben zahlen über den Parameter ziel darauf ein. " +
  "Meetings mit Transkript legt der Nutzer in der App am Termin ab (Werkzeuge meetings und meeting_transkript). " +
  "Aufgaben daraus legt aufgabe_anlegen mit dem Parameter meeting an: Kunde und Verweis aufs Meeting kommen dann von selbst. " +
  "Schlage Aufgaben erst vor und lege sie nach Zustimmung an; ohne Aufgaben markiert meeting_erledigt das Meeting. IDs aus den Antworten sind für Änderungen " +
  "nötig; die ersten 8 Zeichen reichen. Datumsangaben: heute, morgen, gestern, JJJJ-MM-TT oder TT.MM.JJJJ. Gebucht wird nur in der App selbst.";

type Args = Record<string, unknown>;
type Schema = Record<string, { type: string; description: string; enum?: string[] }>;

const text = (description: string) => ({ type: "string", description });
const number = (description: string) => ({ type: "number", description });
const flag = (description: string) => ({ type: "boolean", description });
const choice = (values: string[], description: string) => ({ type: "string", enum: values, description });

function tool(name: string, description: string, properties: Schema = {}, required: string[] = []) {
  return { name, description, inputSchema: { type: "object", properties, required } };
}

export class ToolError extends Error {}

export class TagwerkTools {
  constructor(private store: Store, private now: () => number = Date.now) {}

  get definitions() {
    return [
      tool("tagesuebersicht", "Aufgaben eines Tages (Standard: heute) mit Status, Schätzung, erfasster Zeit, Zeitblock und laufendem Timer.",
        { datum: text("Tag, z. B. heute oder 2026-11-19") }),
      tool("aufgaben", "Aufgaben suchen und auflisten, z. B. offene Aufgaben eines Kunden oder den Eingang.", {
        status: choice(["offen", "erledigt", "alle"], "Standard: offen"),
        kunde: text("Kundenname oder Teil davon"),
        eingang: flag("true = nur Aufgaben ohne geplanten Tag"),
        suche: text("Text in Titel, Notiz oder Beschreibung"),
        limit: number("Höchstens so viele (Standard 50)"),
      }),
      tool("aufgabe_anlegen", "Neue Aufgabe anlegen. Ohne Datum landet sie im Eingang. Eine Zeit am Titelende wie „1h30“ wird zur Schätzung.", {
        titel: text("Titel der Aufgabe"),
        kunde: text("Kundenname"),
        datum: text("Geplanter Tag, z. B. heute; leer = Eingang"),
        schaetzung_min: number("Geschätzte Dauer in Minuten"),
        notizen: text("Notizen"),
        ticket: text("Ticketnummer aus ManageEngine; die Zeit geht dann auch als Worklog dorthin"),
        unteraufgabe_von: text("ID der übergeordneten Aufgabe; dann ist dies eine Unteraufgabe"),
        ziel: text("Langes Ziel, auf das die Aufgabe einzahlt (Titel oder ID, siehe „ziele“)"),
        meeting: text("ID des Meetings, aus dem die Aufgabe stammt; Kunde wird übernommen, das Meeting gilt dann als verarbeitet"),
      }, ["titel"]),
      tool("meetings", "Meetings mit Transkript, neueste zuerst: Titel, Zeit, Kunde, ob schon Aufgaben daraus gemacht wurden.", {
        kunde: text("Nur die Meetings dieses Kunden"),
        nur_offen: flag("true = nur Meetings, aus denen noch keine Aufgaben gemacht wurden"),
        limit: number("Höchstens so viele (Standard 20)"),
      }),
      tool("meeting_transkript", "Transkript eines Meetings lesen, mit Titel, Zeit, Kunde und den schon daraus angelegten Aufgaben.",
        { id: text("ID des Meetings (die ersten 8 Zeichen reichen) oder ein Teil des Titels (dann das neueste passende)") }, ["id"]),
      tool("meeting_erledigt", "Meeting als verarbeitet markieren, wenn keine (weiteren) Aufgaben daraus entstehen.", { id: text("ID des Meetings") }, ["id"]),
      tool("aufgabe_aendern", "Eine Aufgabe ändern: Titel, Notiz, Tag, Schätzung, Ticket, Beschreibung der Bearbeitung, Kunde oder erledigt.", {
        id: text("ID der Aufgabe (die ersten 8 Zeichen reichen)"),
        titel: text("Neuer Titel"),
        notizen: text("Neue Notizen"),
        datum: text("Neuer Tag; „eingang“ nimmt die Aufgabe aus dem Plan"),
        schaetzung_min: number("Schätzung in Minuten, 0 entfernt sie"),
        ticket: text("Ticketnummer zuordnen; leer entfernt die Zuordnung"),
        beschreibung: text("Beschreibung der Bearbeitung (Text für den Worklog im Ticket)"),
        kunde: text("Kundenname; leer entfernt den Kunden"),
        erledigt: flag("true = erledigt, false = wieder offen"),
        ziel: text("Langes Ziel (Titel oder ID); leer entfernt die Zuordnung"),
      }, ["id"]),
      tool("timer_starten", "Startet den Timer für eine Aufgabe. Ein laufender Timer wird dabei beendet.", { id: text("ID der Aufgabe") }, ["id"]),
      tool("timer_stoppen", "Stoppt den laufenden Timer."),
      tool("zeitauswertung", "Erfasste Zeit in einem Zeitraum (Standard: diese Woche), summiert je Tag, Kunde und Aufgabe.", {
        von: text("Erster Tag"), bis: text("Letzter Tag"), details: flag("true = auch die einzelnen Zeiteinträge"),
      }),
      tool("tagesabschluss", "Tagesabschluss: gerundete Zeit je Aufgabe, Status der Worklogs in ManageEngine und was dafür noch fehlt.",
        { datum: text("Tag, Standard: heute") }),
      tool("kunden", "Alle Kunden mit ManageEngine-Konto, offenen Aufgaben und Stunden im laufenden Monat."),
      tool("standardaufgaben", "Standardaufgaben wie „Organisatorisches“: immer da, nie erledigt, mit heute erfasster Zeit. Zum Erfassen timer_starten mit der ID.",
        { anlegen: text("Titel einer neuen Standardaufgabe") }),
      tool("pause_starten", "Mittagspause jetzt: hält den laufenden Timer an. Die Pause zählt nicht als Arbeitszeit."),
      tool("pause_beenden", "Beendet die laufende Mittagspause.", { weiter: flag("Standard true: danach mit der Aufgabe von vor der Pause weiter") }),
      tool("pause_eintragen", "Die Mittagspause (oder eine andere längere Pause, mindestens 5 Minuten) nachtragen.", {
        datum: text("Tag, Standard: heute"), von: text("Beginn, z. B. 12:00"), bis: text("Ende, z. B. 12:30"),
      }, ["von", "bis"]),
      tool("abwesenheit_eintragen", "Krank- oder Urlaubstag eintragen, auch für mehrere Tage (Wochenenden zählen nicht). Offene Aufgaben dieser Tage rücken auf den nächsten Arbeitstag, das Wochenziel wird kleiner.", {
        art: choice(["krank", "urlaub"], "krank oder urlaub"), von: text("Erster Tag, Standard: heute"), bis: text("Letzter Tag, Standard: wie von"),
        halber_tag: flag("Nur ein halber Tag (nur bei einem einzelnen Tag)"), notiz: text("Notiz"),
      }, ["art"]),
      tool("abwesenheiten", "Krank- und Urlaubstage in einem Zeitraum.", { von: text("Erster Tag"), bis: text("Letzter Tag") }),
      tool("abwesenheit_entfernen", "Einen eingetragenen Krank- oder Urlaubstag wieder entfernen.", { datum: text("Der Tag, z. B. heute oder 2026-11-24") }, ["datum"]),
      tool("ziele", "Lange Ziele über Wochen (z. B. „AZ-305 bestehen“) mit Zieldatum, Stundenziel, erfasster Zeit, nötigem Tempo und offenen Aufgaben.", { alle: flag("true = auch erreichte Ziele") }),
      tool("ziel_anlegen", "Ein langes Ziel anlegen, auf das Aufgaben einzahlen.", {
        titel: text("Titel"), zieldatum: text("Bis wann"), stunden: number("Stundenziel"),
      }, ["titel"]),
      tool("wochenziele", "Wochenziele einer Woche (Standard: diese Woche).", { woche: text("Ein Tag in der gewünschten Woche") }),
      tool("wochenziel_anlegen", "Ein Wochenziel anlegen.", { titel: text("Titel"), woche: text("Ein Tag in der Woche, Standard: diese Woche") }, ["titel"]),
    ];
  }

  get names(): string[] {
    return this.definitions.map((d) => d.name);
  }

  call(name: string, args: Args): string {
    switch (name) {
      case "tagesuebersicht": return this.dayOverview(args);
      case "aufgaben": return this.listTasks(args);
      case "aufgabe_anlegen": return this.createTask(args);
      case "aufgabe_aendern": return this.changeTask(args);
      case "meetings": return this.meetings(args);
      case "meeting_transkript": return this.meetingTranscript(args);
      case "meeting_erledigt": return this.meetingProcessed(args);
      case "timer_starten": return this.startTimer(args);
      case "timer_stoppen": return this.stopTimer();
      case "zeitauswertung": return this.report(args);
      case "tagesabschluss": return this.dayClose(args);
      case "kunden": return this.customers();
      case "standardaufgaben": return this.standing(args);
      case "pause_starten": return this.startBreak();
      case "pause_beenden": return this.endBreak(args);
      case "pause_eintragen": return this.addBreak(args);
      case "abwesenheit_eintragen": return this.addAbsence(args);
      case "abwesenheiten": return this.absences(args);
      case "abwesenheit_entfernen": return this.removeAbsence(args);
      case "ziele": return this.goals(args);
      case "ziel_anlegen": return this.createGoal(args);
      case "wochenziele": return this.weeklyGoals(args);
      case "wochenziel_anlegen": return this.createWeeklyGoal(args);
      default: throw new ToolError(`Unbekanntes Werkzeug: ${name}`);
    }
  }

  // MARK: Hilfen

  private get today() {
    return D.today(this.now());
  }

  private day(value: unknown, fallback?: string): string {
    const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (!raw) {
      if (fallback) return fallback;
      throw new ToolError("Datum fehlt");
    }
    if (raw === "heute") return this.today;
    if (raw === "morgen") return D.addDays(this.today, 1);
    if (raw === "gestern") return D.addDays(this.today, -1);
    if (raw === "übermorgen" || raw === "uebermorgen") return D.addDays(this.today, 2);
    const german = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})?$/);
    if (german) {
      const year = german[3] ? (german[3].length === 2 ? 2000 + Number(german[3]) : Number(german[3])) : D.parts(this.today).year;
      return D.fromParts(year, Number(german[2]), Number(german[1]));
    }
    const parsed = D.parse(raw);
    if (!parsed) throw new ToolError(`Datum nicht verstanden: ${value}`);
    return parsed;
  }

  private task(id: unknown) {
    const key = String(id ?? "").trim().toUpperCase();
    if (!key) throw new ToolError("ID fehlt");
    const tasks = this.store.load().tasks;
    const matches = tasks.filter((t) => t.id.startsWith(key));
    if (matches.length === 0) throw new ToolError(`Keine Aufgabe mit der ID ${id}`);
    if (matches.length > 1) throw new ToolError(`Mehrere Aufgaben beginnen mit ${id}; bitte mehr Zeichen angeben`);
    return matches[0];
  }

  private customer(name: unknown, create = false): Customer | null {
    const clean = String(name ?? "").trim();
    if (!clean) return null;
    const customers = this.store.load().customers;
    const lower = clean.toLowerCase();
    const found = customers.find((c) => c.name.toLowerCase() === lower) ?? customers.find((c) => c.name.toLowerCase().includes(lower));
    if (found) return found;
    if (!create) throw new ToolError(`Kein Kunde „${clean}“`);
    const created = makeCustomer({ name: clean, colorIndex: customers.length % 8 });
    this.store.saveCustomer(created);
    return created;
  }

  private line(task: TaskItem, all: TaskItem[], customers: Customer[]): string {
    const now = this.now();
    const snapshot = this.store.load();
    const parent = task.parentID ? all.find((t) => t.id === task.parentID) : undefined;
    const effective = resolved(task, parent);
    const parts = [`[${task.id.slice(0, 8)}] ${isDone(task) ? "✓ " : ""}${task.title}`];
    const customer = customers.find((c) => c.id === effective.customerID);
    if (customer) parts.push(`Kunde: ${customer.name}`);
    if (parent) parts.push(`Unteraufgabe von „${parent.title}“`);
    if (task.plannedDate) parts.push(`Tag: ${task.plannedDate}`);
    if (task.estimateMinutes) parts.push(`Schätzung: ${task.estimateMinutes} min`);
    const tracked = trackedTask(task.id, snapshot.entries, now);
    if (tracked > 0) parts.push(`erfasst: ${format(tracked)} h`);
    if (hasTicket(effective)) parts.push(`Ticket #${linkedTicketNumber(effective) ?? "?"}`);
    if (Timer.running(snapshot.entries)?.taskID === task.id) parts.push("⏱ läuft");
    return parts.join(" · ");
  }

  // MARK: Werkzeuge

  private dayOverview(args: Args): string {
    const day = this.day(args.datum, this.today);
    const data = this.store.load();
    const tasks = Plan.tasksFor(day, data.tasks);
    const running = Timer.running(data.entries);
    const runningTask = running ? data.tasks.find((t) => t.id === running.taskID) : undefined;
    const lines = [`${D.longLabel(day)}: ${tasks.length} Aufgaben, erfasst ${format(trackedOn(day, data.entries, this.now()))} h`];
    if (runningTask) lines.push(`Timer läuft für „${runningTask.title}“ seit ${new Date(running!.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`);
    for (const task of tasks) lines.push(`- ${this.line(task, data.tasks, data.customers)}`);
    const open = data.breaks.find((b) => b.end === null);
    if (open) lines.push("Mittagspause läuft.");
    return lines.join("\n");
  }

  private listTasks(args: Args): string {
    const data = this.store.load();
    const status = String(args.status ?? "offen");
    let tasks = data.tasks.filter((t) => !t.isStanding);
    if (status === "offen") tasks = tasks.filter((t) => !isDone(t));
    if (status === "erledigt") tasks = tasks.filter(isDone);
    if (args.eingang === true) tasks = tasks.filter((t) => t.plannedDate === null && t.parentID === null);
    if (args.kunde) {
      const customer = this.customer(args.kunde);
      tasks = tasks.filter((t) => resolved(t, data.tasks.find((p) => p.id === t.parentID)).customerID === customer?.id);
    }
    if (args.suche) {
      const needle = String(args.suche).toLowerCase();
      tasks = tasks.filter((t) => [t.title, t.notes, t.workDescription].some((s) => s.toLowerCase().includes(needle)));
    }
    const limit = Math.max(1, Math.min(200, Number(args.limit ?? 50) || 50));
    tasks = tasks.sort((a, b) => (a.plannedDate ?? "9") < (b.plannedDate ?? "9") ? -1 : 1).slice(0, limit);
    if (!tasks.length) return "Keine passenden Aufgaben.";
    return tasks.map((t) => `- ${this.line(t, data.tasks, data.customers)}`).join("\n");
  }

  private createTask(args: Args): string {
    const raw = String(args.titel ?? "").trim();
    if (!raw) throw new ToolError("Titel fehlt");
    const { title, minutes } = splitTitle(raw);
    const data = this.store.load();
    const parent = args.unteraufgabe_von ? this.task(args.unteraufgabe_von) : null;
    const customer = this.customer(args.kunde, true);
    const day = args.datum && !parent ? this.day(args.datum) : null;
    const sortIndex = parent
      ? Plan.nextSortIndex(Plan.subtasksOf(parent.id, data.tasks))
      : day ? Plan.nextSortIndex(Plan.tasksFor(day, data.tasks)) : Plan.nextSortIndex(data.tasks.filter((t) => t.plannedDate === null));
    const ticket = String(args.ticket ?? "").replace(/^#/, "").trim();
    const goal = args.ziel ? this.longGoal(args.ziel) : null;
    const meeting = args.meeting ? this.meeting(args.meeting) : null;
    const task = makeTask({
      title, customerID: customer?.id ?? goal?.customerID ?? meeting?.customerID ?? null, plannedDate: day, sortIndex, parentID: parent?.id ?? null,
      estimateMinutes: typeof args.schaetzung_min === "number" ? Math.round(args.schaetzung_min) : minutes,
      notes: String(args.notizen ?? ""), ticketNumber: ticket || null, longGoalID: goal?.id ?? null, meetingID: meeting?.id ?? null,
    });
    this.store.saveTask(task);
    if (meeting && !meeting.processedAt) this.store.saveMeeting({ ...meeting, processedAt: this.now() });
    return `Angelegt: ${this.line(task, [...data.tasks, task], this.store.load().customers)}`;
  }

  private changeTask(args: Args): string {
    const task = { ...this.task(args.id) };
    if (typeof args.titel === "string" && args.titel.trim()) task.title = args.titel.trim();
    if (typeof args.notizen === "string") task.notes = args.notizen;
    if (typeof args.beschreibung === "string") task.workDescription = args.beschreibung;
    if (typeof args.schaetzung_min === "number") task.estimateMinutes = args.schaetzung_min > 0 ? Math.round(args.schaetzung_min) : null;
    if (typeof args.datum === "string") {
      const value = args.datum.trim().toLowerCase();
      if (value === "eingang" || value === "") {
        task.plannedDate = null;
        task.daySortIndex = null;
      } else {
        task.plannedDate = this.day(args.datum);
        const dayTasks = Plan.tasksFor(task.plannedDate, this.store.load().tasks).filter((t) => t.id !== task.id);
        if (task.parentID) task.daySortIndex = Plan.nextDayIndex(dayTasks);
        else task.sortIndex = Plan.nextSortIndex(dayTasks);
      }
      task.scheduledStart = null;
    }
    if (typeof args.ticket === "string") {
      const ticket = args.ticket.replace(/^#/, "").trim();
      task.ticketNumber = ticket || null;
      task.ticketKey = null;
      task.ticketTitle = null;
    }
    if (typeof args.kunde === "string") task.customerID = args.kunde.trim() ? this.customer(args.kunde, true)?.id ?? null : null;
    if (typeof args.ziel === "string") task.longGoalID = args.ziel.trim() ? this.longGoal(args.ziel).id : null;
    if (typeof args.erledigt === "boolean") {
      task.status = args.erledigt ? "done" : "open";
      task.completedAt = args.erledigt ? this.now() : null;
      if (args.erledigt) {
        const running = Timer.running(this.store.load().entries);
        if (running?.taskID === task.id) this.applyStop();
      }
    }
    this.store.saveTask(task);
    const data = this.store.load();
    return `Geändert: ${this.line(task, data.tasks, data.customers)}`;
  }

  private applyStop() {
    const change = Timer.stop(this.store.load().entries, this.now());
    for (const e of change.discarded) this.store.deleteEntry(e.id);
    for (const e of change.stopped) this.store.saveEntry(e);
    return change;
  }

  private startTimer(args: Args): string {
    const task = this.task(args.id);
    if (isDone(task)) throw new ToolError("Die Aufgabe ist erledigt.");
    const data = this.store.load();
    const open = data.breaks.find((b) => b.end === null);
    if (open) this.store.saveBreak({ ...open, end: this.now() });
    const change = Timer.start(task.id, data.entries, this.now());
    for (const e of change.discarded) this.store.deleteEntry(e.id);
    for (const e of change.stopped) this.store.saveEntry(e);
    if (change.started) this.store.saveEntry(change.started);
    return change.started ? `Timer läuft für „${task.title}“.` : `Der Timer lief schon für „${task.title}“.`;
  }

  private stopTimer(): string {
    const data = this.store.load();
    const running = Timer.running(data.entries);
    if (!running) return "Es lief kein Timer.";
    const title = data.tasks.find((t) => t.id === running.taskID)?.title ?? "Aufgabe";
    const change = this.applyStop();
    const stopped = change.stopped[0];
    return stopped ? `Gestoppt: „${title}“, ${format(stopped.end! - stopped.start)} h.` : `Gestoppt (unter 5 Sekunden, verworfen).`;
  }

  private report(args: Args): string {
    const from = this.day(args.von, D.startOfWeek(this.today));
    const to = this.day(args.bis, D.addDays(D.startOfWeek(this.today), 6));
    const data = this.store.load();
    const now = this.now();
    const lines = [`Zeit vom ${from} bis ${to}`];
    let total = 0;
    const byCustomer = new Map<string, number>();
    const byTask = new Map<UUID, number>();
    for (let day = from; day <= to; day = D.addDays(day, 1)) {
      const ms = trackedOn(day, data.entries, now);
      total += ms;
      if (ms > 0) lines.push(`${D.shortLabel(day)}: ${format(ms)} h`);
      for (const task of data.tasks) {
        const t = trackedTaskOn(task.id, day, data.entries, now);
        if (t <= 0) continue;
        byTask.set(task.id, (byTask.get(task.id) ?? 0) + t);
        const effective = resolved(task, data.tasks.find((p) => p.id === task.parentID));
        const name = data.customers.find((c) => c.id === effective.customerID)?.name ?? "ohne Kunde";
        byCustomer.set(name, (byCustomer.get(name) ?? 0) + t);
      }
    }
    lines.push(`Summe: ${format(total)} h`, "Je Kunde:");
    for (const [name, ms] of [...byCustomer].sort((a, b) => b[1] - a[1])) lines.push(`- ${name}: ${format(ms)} h`);
    lines.push("Je Aufgabe:");
    for (const [id, ms] of [...byTask].sort((a, b) => b[1] - a[1]).slice(0, 40)) {
      lines.push(`- [${id.slice(0, 8)}] ${data.tasks.find((t) => t.id === id)?.title}: ${format(ms)} h`);
    }
    if (args.details === true) {
      const start = D.startMs(from);
      const end = D.startMs(D.addDays(to, 1));
      lines.push("Einträge:");
      for (const e of data.entries.filter((e) => e.start < end && (e.end ?? now) > start)) {
        const title = data.tasks.find((t) => t.id === e.taskID)?.title ?? "ohne Aufgabe";
        lines.push(`- ${new Date(e.start).toLocaleString("de-DE")} bis ${e.end ? new Date(e.end).toLocaleTimeString("de-DE") : "läuft"}: ${title}`);
      }
    }
    return lines.join("\n");
  }

  private dayClose(args: Args): string {
    const day = this.day(args.datum, this.today);
    const data = this.store.load();
    const lines = B.lines(day, data.tasks, data.entries, data.bookings, B.DEFAULT_RULES, this.now());
    if (!lines.length) return `${D.longLabel(day)}: keine erfasste Zeit.`;
    const out = [`Tagesabschluss ${D.longLabel(day)} (gerundet auf 15 Minuten):`];
    for (const line of lines) {
      const status = line.targets.length
        ? (line.bookings.manageEngine ? `Worklog: ${line.bookings.manageEngine.status}` : "Worklog: offen")
        : "ohne Ticket";
      const issues = B.openIssues(line).map((i) => B.ISSUE_MESSAGE[i]).join("; ");
      out.push(`- ${B.displayTitle(line)}: ${formatMinutes(line.minutes)} h · ${status}${issues ? ` · fehlt: ${issues}` : ""}${line.parts.length > 1 ? ` · teile: ${line.parts.map((p) => p.task.title).join(", ")}` : ""}`);
    }
    return out.join("\n");
  }

  private customers(): string {
    const data = this.store.load();
    if (!data.customers.length) return "Noch keine Kunden.";
    const month = D.today(this.now()).slice(0, 7);
    const now = this.now();
    return data.customers
      .filter((c) => !c.isArchived)
      .map((c) => {
        const tasks = data.tasks.filter((t) => t.customerID === c.id);
        const open = tasks.filter((t) => !isDone(t)).length;
        let ms = 0;
        for (const t of tasks) {
          for (const e of data.entries) if (e.taskID === t.id && D.dayOf(e.start).startsWith(month)) ms += (e.end ?? now) - e.start;
        }
        return `- ${c.name}${c.manageEngineAccount ? ` (ManageEngine: ${c.manageEngineAccount})` : ""}: ${open} offen, ${format(ms)} h im Monat`;
      })
      .join("\n");
  }

  private standing(args: Args): string {
    if (typeof args.anlegen === "string" && args.anlegen.trim()) {
      const data = this.store.load();
      const task = makeTask({ title: args.anlegen.trim(), isStanding: true, sortIndex: Plan.nextSortIndex(Plan.standing(data.tasks)) });
      this.store.saveTask(task);
    }
    const data = this.store.load();
    const now = this.now();
    const list = Plan.standing(data.tasks);
    if (!list.length) return "Keine Standardaufgaben.";
    return list.map((t) => `- [${t.id.slice(0, 8)}] ${t.title}: heute ${format(trackedTaskOn(t.id, this.today, data.entries, now))} h`).join("\n");
  }

  private clockOn(day: string, value: unknown): number {
    const m = String(value ?? "").trim().match(/^(\d{1,2})(?::(\d{2}))?$/);
    if (!m) throw new ToolError(`Uhrzeit nicht verstanden: ${value}`);
    return D.at(day, Number(m[1]) * 60 + Number(m[2] ?? 0));
  }

  private addBreak(args: Args): string {
    const day = this.day(args.datum, this.today);
    const start = this.clockOn(day, args.von);
    const end = this.clockOn(day, args.bis);
    if (end - start < 5 * 60_000) throw new ToolError("Eine Pause dauert mindestens 5 Minuten.");
    this.store.saveBreak({ id: newID(), start, end, note: "", resumeTaskID: null });
    // Erfasste Arbeit in dieser Zeit herausschneiden
    for (const entry of this.store.load().entries) {
      const entryEnd = entry.end ?? this.now();
      if (entry.start >= end || entryEnd <= start) continue;
      if (entry.start >= start && entryEnd <= end) this.store.deleteEntry(entry.id);
      else if (entry.start < start && entryEnd > end) {
        this.store.saveEntry({ ...entry, end: start });
        this.store.saveEntry(makeEntry({ taskID: entry.taskID, start: end, end: entry.end }));
      } else if (entry.start < start) this.store.saveEntry({ ...entry, end: start });
      else this.store.saveEntry({ ...entry, start: end });
    }
    return `Pause am ${D.shortLabel(day)} von ${String(args.von)} bis ${String(args.bis)} eingetragen.`;
  }

  private addAbsence(args: Args): string {
    const kind = String(args.art ?? "").toLowerCase().startsWith("u") ? "vacation" : "sick";
    const from = this.day(args.von, this.today);
    const through = this.day(args.bis, from);
    const existing = this.store.load().absences;
    const created = A.make(kind, from, through, args.halber_tag === true, String(args.notiz ?? "")).filter((a) => !existing.some((x) => x.day === a.day));
    for (const absence of created) this.store.saveAbsence(absence);
    // Offene Aufgaben dieser Tage auf den nächsten Arbeitstag
    let moved = 0;
    const all = this.store.load();
    for (const absence of created.filter((a) => !a.halfDay)) {
      const target = A.nextWorkingDay(absence.day, all.absences);
      for (const task of Plan.tasksFor(absence.day, all.tasks).filter((t) => !isDone(t) && !t.isStanding)) {
        this.store.saveTask({ ...task, plannedDate: target, scheduledStart: null });
        moved++;
      }
    }
    if (!created.length) return "Für diese Tage ist schon etwas eingetragen.";
    return `${kind === "sick" ? "Krank" : "Urlaub"} eingetragen: ${created.map((a) => D.shortLabel(a.day)).join(", ")}${moved ? `; ${moved} offene Aufgabe(n) verschoben` : ""}.`;
  }

  private absences(args: Args): string {
    const from = this.day(args.von, D.startOfWeek(this.today));
    const to = this.day(args.bis, D.addDays(from, 30));
    const list = this.store.load().absences.filter((a) => a.day >= from && a.day <= to).sort((a, b) => (a.day < b.day ? -1 : 1));
    if (!list.length) return "Keine Krank- oder Urlaubstage in diesem Zeitraum.";
    return list.map((a) => `- ${D.shortLabel(a.day)}: ${a.kind === "sick" ? "krank" : "Urlaub"}${a.halfDay ? " (halber Tag)" : ""}${a.note ? ` · ${a.note}` : ""}`).join("\n");
  }

  private removeAbsence(args: Args): string {
    const day = this.day(args.datum);
    const list = this.store.load().absences.filter((a) => a.day === day);
    for (const a of list) this.store.deleteAbsence(a.id);
    return list.length ? `Entfernt: ${D.shortLabel(day)}.` : "An diesem Tag war nichts eingetragen.";
  }

  private goals(args: Args): string {
    const data = this.store.load();
    const goals = G.sorted(data.longGoals).filter((g) => args.alle === true || !g.isDone);
    if (!goals.length) return "Keine langen Ziele.";
    return goals.map((g) => {
      const p = G.progress(g, data.tasks, data.entries, this.today, this.now());
      return `- [${g.id.slice(0, 8)}] ${g.title}${g.isDone ? " ✓" : ""}: ${format(p.trackedMs)} h${p.targetMinutes ? ` von ${formatMinutes(p.targetMinutes)} h` : ""}` +
        `${g.dueDate ? ` · bis ${g.dueDate}` : ""}${p.minutesPerWeekNeeded ? ` · ≈ ${formatMinutes(p.minutesPerWeekNeeded)} h pro Woche nötig` : ""} · ${p.openTasks} offen${p.isBehind ? " · im Verzug" : ""}`;
    }).join("\n");
  }

  private createGoal(args: Args): string {
    const title = String(args.titel ?? "").trim();
    if (!title) throw new ToolError("Titel fehlt");
    const goal = { id: newID(), title, customerID: null, dueDate: args.zieldatum ? this.day(args.zieldatum) : null,
      targetMinutes: typeof args.stunden === "number" ? Math.round(args.stunden * 60) : null, notes: "", isDone: false, completedAt: null, createdAt: this.now() };
    this.store.saveLongGoal(goal);
    return `Ziel angelegt: [${goal.id.slice(0, 8)}] ${title}`;
  }

  private weeklyGoals(args: Args): string {
    const monday = D.startOfWeek(this.day(args.woche, this.today));
    const list = this.store.load().goals.filter((g) => g.weekStart === monday);
    if (!list.length) return `Keine Wochenziele für die Woche ab ${D.shortLabel(monday)}.`;
    return list.map((g) => `- ${g.isDone ? "✓ " : ""}${g.title}`).join("\n");
  }

  private createWeeklyGoal(args: Args): string {
    const title = String(args.titel ?? "").trim();
    if (!title) throw new ToolError("Titel fehlt");
    const monday = D.startOfWeek(this.day(args.woche, this.today));
    this.store.saveWeeklyGoal({ id: newID(), weekStart: monday, customerID: null, title, isDone: false, createdAt: this.now() });
    return `Wochenziel für die Woche ab ${D.shortLabel(monday)}: ${title}`;
  }

  private startBreak(): string {
    const data = this.store.load();
    if (data.breaks.some((b) => b.end === null)) return "Die Mittagspause läuft schon.";
    const running = Timer.running(data.entries);
    this.applyStop();
    this.store.saveBreak({ id: newID(), start: this.now(), end: null, note: "", resumeTaskID: running?.taskID ?? null });
    return "Mittagspause läuft. Der Timer ist angehalten.";
  }

  private endBreak(args: Args): string {
    const data = this.store.load();
    const open = data.breaks.find((b) => b.end === null);
    if (!open) return "Es läuft keine Mittagspause.";
    this.store.saveBreak({ ...open, end: this.now() });
    const resume = args.weiter !== false && open.resumeTaskID ? data.tasks.find((t) => t.id === open.resumeTaskID) : undefined;
    if (resume && !isDone(resume)) {
      this.store.saveEntry(makeEntry({ taskID: resume.id, start: this.now() }));
      return `Mittagspause beendet nach ${format(this.now() - open.start)} h. Weiter mit „${resume.title}“.`;
    }
    return `Mittagspause beendet nach ${format(this.now() - open.start)} h.`;
  }

  // MARK: Meetings

  /** ID (Anfang reicht) oder ein Teil des Titels; bei mehreren passenden Titeln das neueste Meeting. */
  private meeting(reference: unknown): Meeting {
    const key = String(reference ?? "").trim();
    if (!key) throw new ToolError("Bitte die ID des Meetings angeben.");
    const meetings = this.store.load().meetings;
    if (key.length >= 4) {
      const matches = meetings.filter((m) => m.id.toLowerCase().startsWith(key.toLowerCase()));
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) throw new ToolError(`Die ID „${key}“ ist nicht eindeutig.`);
    }
    const needle = key.toLowerCase();
    const byTitle = meetings.filter((m) => m.title.toLowerCase().includes(needle)).sort((a, b) => b.start - a.start);
    if (byTitle[0]) return byTitle[0];
    throw new ToolError(`Kein Meeting „${key}“. Das Werkzeug meetings listet alle.`);
  }

  private longGoal(reference: unknown): LongGoal {
    const key = String(reference ?? "").trim();
    const goals = this.store.load().longGoals;
    const byID = key.length >= 4 ? goals.filter((g) => g.id.toLowerCase().startsWith(key.toLowerCase())) : [];
    if (byID.length === 1) return byID[0];
    const found = goals.find((g) => g.title.toLowerCase() === key.toLowerCase()) ?? goals.find((g) => g.title.toLowerCase().includes(key.toLowerCase()));
    if (!found) throw new ToolError(`Kein Ziel „${key}“. Das Werkzeug ziele listet alle.`);
    return found;
  }

  private meetingLine(meeting: Meeting): string {
    const data = this.store.load();
    const clock = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const parts = [`[${meeting.id.slice(0, 8)}] ${meeting.title}`, `${D.dayOf(meeting.start)} ${clock(meeting.start)}–${clock(meeting.end)}`];
    const customer = data.customers.find((c) => c.id === meeting.customerID);
    if (customer) parts.push(`Kunde: ${customer.name}`);
    const tasks = data.tasks.filter((t) => t.meetingID === meeting.id);
    parts.push(tasks.length ? `${tasks.length} Aufgabe(n) daraus` : meeting.processedAt ? "verarbeitet, ohne Aufgaben" : "noch offen");
    if (!meeting.transcriptPath) parts.push("ohne Transkript");
    return parts.join(" · ");
  }

  private meetings(args: Args): string {
    const data = this.store.load();
    let list = data.meetings;
    if (args.kunde) {
      const customer = this.customer(args.kunde);
      list = list.filter((m) => m.customerID === customer?.id);
    }
    if (args.nur_offen === true) list = list.filter((m) => !m.processedAt);
    const limit = Math.max(1, Number(args.limit ?? 20) || 20);
    const sorted = [...list].sort((a, b) => b.start - a.start).slice(0, limit);
    if (!sorted.length) return args.nur_offen === true ? "Keine offenen Meetings." : "Keine Meetings mit Transkript.";
    return [`${list.length} Meeting(s):`, ...sorted.map((m) => `- ${this.meetingLine(m)}`)].join("\n");
  }

  private meetingTranscript(args: Args): string {
    const meeting = this.meeting(args.id);
    if (!meeting.transcriptPath) throw new ToolError(`Zu „${meeting.title}“ ist kein Transkript abgelegt.`);
    let text: string;
    try {
      text = fs.readFileSync(meeting.transcriptPath, "utf8");
    } catch {
      throw new ToolError(`Die Transkript-Datei fehlt: ${meeting.transcriptPath}`);
    }
    const limit = 300_000;
    const cut = text.length > limit;
    const data = this.store.load();
    const tasks = data.tasks.filter((t) => t.meetingID === meeting.id);
    const lines = [this.meetingLine(meeting), `Datei: ${meeting.transcriptPath}`];
    if (tasks.length) lines.push("Schon angelegt:", ...tasks.map((t) => `- [${t.id.slice(0, 8)}] ${isDone(t) ? "✓ " : ""}${t.title}`));
    lines.push("", cut ? text.slice(0, limit) : text);
    if (cut) lines.push("", "(gekürzt)");
    return lines.join("\n");
  }

  private meetingProcessed(args: Args): string {
    const meeting = this.meeting(args.id);
    if (!meeting.processedAt) this.store.saveMeeting({ ...meeting, processedAt: this.now() });
    return `Erledigt: ${this.meetingLine({ ...meeting, processedAt: meeting.processedAt ?? this.now() })}`;
  }
}
