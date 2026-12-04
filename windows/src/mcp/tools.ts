// Werkzeuge für Claude (MCP), gleiche Namen und Parameter wie in der Mac-App (TagwerkTools.swift).
import * as B from "../core/booking";
import * as D from "../core/localDate";
import * as Plan from "../core/dayPlan";
import * as Timer from "../core/timerLogic";
import { splitTitle } from "../core/durationParser";
import {
  hasTicket, isDone, linkedTicketNumber, makeCustomer, makeEntry, makeTask, newID, resolved,
  type Customer, type TaskItem, type UUID,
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
  "den Timer an, pause_beenden macht (auf Wunsch) mit derselben Aufgabe weiter. IDs aus den Antworten sind für Änderungen " +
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
      }, ["titel"]),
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
      case "timer_starten": return this.startTimer(args);
      case "timer_stoppen": return this.stopTimer();
      case "zeitauswertung": return this.report(args);
      case "tagesabschluss": return this.dayClose(args);
      case "kunden": return this.customers();
      case "standardaufgaben": return this.standing(args);
      case "pause_starten": return this.startBreak();
      case "pause_beenden": return this.endBreak(args);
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
    const task = makeTask({
      title, customerID: customer?.id ?? null, plannedDate: day, sortIndex, parentID: parent?.id ?? null,
      estimateMinutes: typeof args.schaetzung_min === "number" ? Math.round(args.schaetzung_min) : minutes,
      notes: String(args.notizen ?? ""), ticketNumber: ticket || null,
    });
    this.store.saveTask(task);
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
}
