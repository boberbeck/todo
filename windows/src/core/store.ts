// SQLite wie in der Mac-App (gleiche Tabellen und Spalten). Nur im Hauptprozess und im MCP-Server, nicht im Fenster.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { MIGRATIONS, SCHEMA_VERSION } from "./schema";
import type {
  Absence, Booking, Customer, LongGoal, Meeting, Snapshot, TaskItem, TimeEntry, UUID, WeeklyGoal, WorkBreak,
} from "./models";

// Mac speichert Zeitpunkte als Sekunden seit 1970 (REAL); hier Millisekunden.
const toSec = (ms: number | null | undefined) => (ms === null || ms === undefined ? null : ms / 1000);
const toMs = (sec: number | null | undefined) => (sec === null || sec === undefined ? null : Math.round(sec * 1000));
const bool = (v: unknown) => v === 1 || v === true;
const int = (v: boolean) => (v ? 1 : 0);

type Row = Record<string, any>;

export class Store {
  readonly db: Database.Database;
  readonly file: string;

  constructor(file: string) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma("busy_timeout = 3000");
    this.db.pragma("journal_mode = WAL");
    this.migrate();
  }

  close() {
    this.db.close();
  }

  get version(): number {
    return this.db.pragma("user_version", { simple: true }) as number;
  }

  private migrate() {
    const current = this.version;
    if (current > SCHEMA_VERSION) {
      throw new Error(`Die Datenbank ist neuer (Stufe ${current}) als diese Fassung von Tagwerk (Stufe ${SCHEMA_VERSION}). Bitte Tagwerk aktualisieren.`);
    }
    for (let v = current; v < SCHEMA_VERSION; v++) {
      this.db.exec("BEGIN;");
      try {
        this.db.exec(MIGRATIONS[v]);
        this.db.exec("COMMIT;");
      } catch (error) {
        this.db.exec("ROLLBACK;");
        throw error;
      }
    }
  }

  /** Zählt Änderungen durch andere Verbindungen (z. B. den MCP-Server für Claude). */
  dataVersion(): number {
    return this.db.pragma("data_version", { simple: true }) as number;
  }

  load(): Snapshot {
    const all = (sql: string) => this.db.prepare(sql).all() as Row[];
    return {
      customers: all("SELECT * FROM customer").map(customerFrom),
      tasks: all("SELECT * FROM task").map(taskFrom),
      entries: all("SELECT * FROM time_entry ORDER BY start_at").map(entryFrom),
      bookings: all("SELECT * FROM booking").map(bookingFrom),
      goals: all("SELECT * FROM weekly_goal").map(weeklyGoalFrom),
      longGoals: all("SELECT * FROM long_goal").map(longGoalFrom),
      absences: all("SELECT * FROM absence").map(absenceFrom),
      breaks: all("SELECT * FROM work_break ORDER BY start_at").map(breakFrom),
      meetings: all("SELECT * FROM meeting ORDER BY start_at").map(meetingFrom),
    };
  }

  saveCustomer(c: Customer) {
    this.db.prepare(`INSERT INTO customer (id, name, color_index, is_archived, created_at, manage_engine_account, folder_path)
      VALUES (@id, @name, @color, @archived, @created, @account, @folder)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, color_index = excluded.color_index, is_archived = excluded.is_archived,
        manage_engine_account = excluded.manage_engine_account, folder_path = excluded.folder_path`).run({
      id: c.id, name: c.name, color: c.colorIndex, archived: int(c.isArchived), created: toSec(c.createdAt),
      account: c.manageEngineAccount, folder: c.folderPath,
    });
  }

  saveTask(t: TaskItem) {
    this.db.prepare(`INSERT INTO task (id, title, notes, customer_id, source, external_id, external_url, planned_date,
        estimate_minutes, work_description, status, completed_at, sort_index, created_at, scheduled_start, calendar_event_id,
        external_key, goal_id, worklog_type, parent_id, ticket_number, ticket_key, long_goal_id, ticket_title, is_standing,
        day_sort_index, meeting_id)
      VALUES (@id, @title, @notes, @customer, @source, @externalID, @externalURL, @planned, @estimate, @work, @status, @completed,
        @sort, @created, @scheduled, @eventID, @externalKey, @goal, @worklogType, @parent, @ticketNumber, @ticketKey, @longGoal,
        @ticketTitle, @standing, @daySort, @meeting)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, notes = excluded.notes, customer_id = excluded.customer_id,
        source = excluded.source, external_id = excluded.external_id, external_url = excluded.external_url,
        planned_date = excluded.planned_date, estimate_minutes = excluded.estimate_minutes,
        work_description = excluded.work_description, status = excluded.status, completed_at = excluded.completed_at,
        sort_index = excluded.sort_index, scheduled_start = excluded.scheduled_start,
        calendar_event_id = excluded.calendar_event_id, external_key = excluded.external_key, goal_id = excluded.goal_id,
        worklog_type = excluded.worklog_type, parent_id = excluded.parent_id, ticket_number = excluded.ticket_number,
        ticket_key = excluded.ticket_key, long_goal_id = excluded.long_goal_id, ticket_title = excluded.ticket_title,
        is_standing = excluded.is_standing, day_sort_index = excluded.day_sort_index, meeting_id = excluded.meeting_id`).run({
      id: t.id, title: t.title, notes: t.notes, customer: t.customerID, source: t.source, externalID: t.externalID,
      externalURL: t.externalURL, planned: t.plannedDate, estimate: t.estimateMinutes, work: t.workDescription,
      status: t.status, completed: toSec(t.completedAt), sort: t.sortIndex, created: toSec(t.createdAt),
      scheduled: toSec(t.scheduledStart), eventID: t.calendarEventID, externalKey: t.externalKey, goal: t.goalID,
      worklogType: t.worklogType, parent: t.parentID, ticketNumber: t.ticketNumber, ticketKey: t.ticketKey,
      longGoal: t.longGoalID, ticketTitle: t.ticketTitle, standing: int(t.isStanding), daySort: t.daySortIndex,
      meeting: t.meetingID,
    });
  }

  saveEntry(e: TimeEntry) {
    this.db.prepare(`INSERT INTO time_entry (id, task_id, start_at, end_at, note) VALUES (@id, @task, @start, @end, @note)
      ON CONFLICT(id) DO UPDATE SET task_id = excluded.task_id, start_at = excluded.start_at, end_at = excluded.end_at,
        note = excluded.note`).run({ id: e.id, task: e.taskID, start: toSec(e.start), end: toSec(e.end), note: e.note });
  }

  saveBooking(b: Booking) {
    this.db.prepare(`INSERT INTO booking (id, task_id, day, target, minutes, description, ticket_key, status, reference,
        last_error, attempts, updated_at)
      VALUES (@id, @task, @day, @target, @minutes, @description, @ticketKey, @status, @reference, @error, @attempts, @updated)
      ON CONFLICT(id) DO UPDATE SET minutes = excluded.minutes, description = excluded.description,
        ticket_key = excluded.ticket_key, status = excluded.status, reference = excluded.reference,
        last_error = excluded.last_error, attempts = excluded.attempts, updated_at = excluded.updated_at`).run({
      id: b.id, task: b.taskID, day: b.day, target: b.target, minutes: b.minutes, description: b.description,
      ticketKey: b.ticketKey, status: b.status, reference: b.reference, error: b.lastError, attempts: b.attempts,
      updated: toSec(b.updatedAt),
    });
  }

  saveWeeklyGoal(g: WeeklyGoal) {
    this.db.prepare(`INSERT INTO weekly_goal (id, week_start, customer_id, title, is_done, created_at)
      VALUES (@id, @week, @customer, @title, @done, @created)
      ON CONFLICT(id) DO UPDATE SET week_start = excluded.week_start, customer_id = excluded.customer_id,
        title = excluded.title, is_done = excluded.is_done`).run({
      id: g.id, week: g.weekStart, customer: g.customerID, title: g.title, done: int(g.isDone), created: toSec(g.createdAt),
    });
  }

  saveLongGoal(g: LongGoal) {
    this.db.prepare(`INSERT INTO long_goal (id, title, customer_id, due_date, target_minutes, notes, is_done, completed_at, created_at)
      VALUES (@id, @title, @customer, @due, @target, @notes, @done, @completed, @created)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, customer_id = excluded.customer_id, due_date = excluded.due_date,
        target_minutes = excluded.target_minutes, notes = excluded.notes, is_done = excluded.is_done,
        completed_at = excluded.completed_at`).run({
      id: g.id, title: g.title, customer: g.customerID, due: g.dueDate, target: g.targetMinutes, notes: g.notes,
      done: int(g.isDone), completed: toSec(g.completedAt), created: toSec(g.createdAt),
    });
  }

  saveAbsence(a: Absence) {
    this.db.prepare(`INSERT INTO absence (id, day, kind, half_day, note, created_at) VALUES (@id, @day, @kind, @half, @note, @created)
      ON CONFLICT(id) DO UPDATE SET day = excluded.day, kind = excluded.kind, half_day = excluded.half_day, note = excluded.note`).run({
      id: a.id, day: a.day, kind: a.kind, half: int(a.halfDay), note: a.note, created: toSec(a.createdAt),
    });
  }

  saveBreak(b: WorkBreak) {
    this.db.prepare(`INSERT INTO work_break (id, start_at, end_at, note, resume_task_id) VALUES (@id, @start, @end, @note, @resume)
      ON CONFLICT(id) DO UPDATE SET start_at = excluded.start_at, end_at = excluded.end_at, note = excluded.note,
        resume_task_id = excluded.resume_task_id`).run({
      id: b.id, start: toSec(b.start), end: toSec(b.end), note: b.note, resume: b.resumeTaskID,
    });
  }

  saveMeeting(m: Meeting) {
    this.db.prepare(`INSERT INTO meeting (id, event_id, title, start_at, end_at, customer_id, transcript_path, processed_at, created_at)
      VALUES (@id, @event, @title, @start, @end, @customer, @path, @processed, @created)
      ON CONFLICT(id) DO UPDATE SET event_id = excluded.event_id, title = excluded.title, start_at = excluded.start_at,
        end_at = excluded.end_at, customer_id = excluded.customer_id, transcript_path = excluded.transcript_path,
        processed_at = excluded.processed_at`).run({
      id: m.id, event: m.eventID, title: m.title, start: toSec(m.start), end: toSec(m.end), customer: m.customerID,
      path: m.transcriptPath, processed: toSec(m.processedAt), created: toSec(m.createdAt),
    });
  }

  private tx(work: () => void) {
    this.db.transaction(work)();
  }

  deleteTask(id: UUID) {
    this.tx(() => {
      this.db.prepare("DELETE FROM booking WHERE task_id = ?").run(id);
      this.db.prepare("DELETE FROM time_entry WHERE task_id = ?").run(id);
      this.db.prepare("DELETE FROM task WHERE id = ?").run(id);
    });
  }

  deleteEntry(id: UUID) {
    this.db.prepare("DELETE FROM time_entry WHERE id = ?").run(id);
  }

  deleteCustomer(id: UUID) {
    this.tx(() => {
      this.db.prepare("UPDATE task SET customer_id = NULL WHERE customer_id = ?").run(id);
      this.db.prepare("DELETE FROM customer WHERE id = ?").run(id);
    });
  }

  deleteWeeklyGoal(id: UUID) {
    this.tx(() => {
      this.db.prepare("UPDATE task SET goal_id = NULL WHERE goal_id = ?").run(id);
      this.db.prepare("DELETE FROM weekly_goal WHERE id = ?").run(id);
    });
  }

  deleteLongGoal(id: UUID) {
    this.tx(() => {
      this.db.prepare("UPDATE task SET long_goal_id = NULL WHERE long_goal_id = ?").run(id);
      this.db.prepare("DELETE FROM long_goal WHERE id = ?").run(id);
    });
  }

  deleteAbsence(id: UUID) {
    this.db.prepare("DELETE FROM absence WHERE id = ?").run(id);
  }

  deleteBreak(id: UUID) {
    this.db.prepare("DELETE FROM work_break WHERE id = ?").run(id);
  }

  deleteMeeting(id: UUID) {
    this.tx(() => {
      this.db.prepare("UPDATE task SET meeting_id = NULL WHERE meeting_id = ?").run(id);
      this.db.prepare("DELETE FROM meeting WHERE id = ?").run(id);
    });
  }

  /** Sicherung im laufenden Betrieb (VACUUM INTO). */
  backup(target: string) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (fs.existsSync(target)) fs.rmSync(target);
    this.db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  }
}

/** Prüft, ob eine Datei eine Tagwerk-Datenbank ist (z. B. vom Mac kopiert), ohne sie zu verändern. */
export function inspectDatabase(file: string): { ok: boolean; version: number; tasks: number; entries: number; message: string } {
  try {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    try {
      const version = db.pragma("user_version", { simple: true }) as number;
      const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Row[]).map((r) => r.name);
      if (!tables.includes("task") || !tables.includes("time_entry")) {
        return { ok: false, version, tasks: 0, entries: 0, message: "Das ist keine Tagwerk-Datenbank." };
      }
      if (version > SCHEMA_VERSION) {
        return { ok: false, version, tasks: 0, entries: 0, message: `Die Datenbank ist neuer (Stufe ${version}) als diese Fassung (Stufe ${SCHEMA_VERSION}). Erst Tagwerk für Windows aktualisieren.` };
      }
      const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as Row).n as number;
      return { ok: true, version, tasks: count("task"), entries: count("time_entry"), message: "" };
    } finally {
      db.close();
    }
  } catch (error) {
    return { ok: false, version: 0, tasks: 0, entries: 0, message: `Datei lässt sich nicht öffnen: ${(error as Error).message}` };
  }
}

function customerFrom(r: Row): Customer {
  return {
    id: r.id, name: r.name, colorIndex: r.color_index ?? 0, isArchived: bool(r.is_archived), createdAt: toMs(r.created_at) ?? 0,
    manageEngineAccount: r.manage_engine_account ?? null, folderPath: r.folder_path ?? null,
  };
}

function taskFrom(r: Row): TaskItem {
  return {
    id: r.id, title: r.title, notes: r.notes ?? "", customerID: r.customer_id ?? null, source: r.source ?? "local",
    externalID: r.external_id ?? null, externalURL: r.external_url ?? null, plannedDate: r.planned_date ?? null,
    estimateMinutes: r.estimate_minutes ?? null, workDescription: r.work_description ?? "", status: r.status === "done" ? "done" : "open",
    completedAt: toMs(r.completed_at), sortIndex: r.sort_index ?? 0, createdAt: toMs(r.created_at) ?? 0,
    scheduledStart: toMs(r.scheduled_start), calendarEventID: r.calendar_event_id ?? null, externalKey: r.external_key ?? null,
    goalID: r.goal_id ?? null, worklogType: r.worklog_type ?? null, parentID: r.parent_id ?? null,
    ticketNumber: r.ticket_number ?? null, ticketKey: r.ticket_key ?? null, ticketTitle: r.ticket_title ?? null,
    longGoalID: r.long_goal_id ?? null, isStanding: bool(r.is_standing), daySortIndex: r.day_sort_index ?? null,
    meetingID: r.meeting_id ?? null,
  };
}

function entryFrom(r: Row): TimeEntry {
  return { id: r.id, taskID: r.task_id ?? null, start: toMs(r.start_at) ?? 0, end: toMs(r.end_at), note: r.note ?? "" };
}

function bookingFrom(r: Row): Booking {
  return {
    id: r.id, taskID: r.task_id, day: r.day, target: "manageEngine", minutes: r.minutes, description: r.description ?? "",
    ticketKey: r.ticket_key ?? null, status: r.status, reference: r.reference ?? null, lastError: r.last_error ?? null,
    attempts: r.attempts ?? 0, updatedAt: toMs(r.updated_at) ?? 0,
  };
}

function weeklyGoalFrom(r: Row): WeeklyGoal {
  return { id: r.id, weekStart: r.week_start, customerID: r.customer_id ?? null, title: r.title, isDone: bool(r.is_done), createdAt: toMs(r.created_at) ?? 0 };
}

function longGoalFrom(r: Row): LongGoal {
  return {
    id: r.id, title: r.title, customerID: r.customer_id ?? null, dueDate: r.due_date ?? null, targetMinutes: r.target_minutes ?? null,
    notes: r.notes ?? "", isDone: bool(r.is_done), completedAt: toMs(r.completed_at), createdAt: toMs(r.created_at) ?? 0,
  };
}

function absenceFrom(r: Row): Absence {
  return { id: r.id, day: r.day, kind: r.kind === "vacation" ? "vacation" : "sick", halfDay: bool(r.half_day), note: r.note ?? "", createdAt: toMs(r.created_at) ?? 0 };
}

function breakFrom(r: Row): WorkBreak {
  return { id: r.id, start: toMs(r.start_at) ?? 0, end: toMs(r.end_at), note: r.note ?? "", resumeTaskID: r.resume_task_id ?? null };
}

function meetingFrom(r: Row): Meeting {
  return {
    id: r.id, eventID: r.event_id ?? null, title: r.title ?? "", start: toMs(r.start_at) ?? 0, end: toMs(r.end_at) ?? 0,
    customerID: r.customer_id ?? null, transcriptPath: r.transcript_path ?? null, processedAt: toMs(r.processed_at),
    createdAt: toMs(r.created_at) ?? 0,
  };
}
