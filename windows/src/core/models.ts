// Datenmodell wie in der Mac-App (gleiche Felder, gleiche Datenbank). Zeitpunkte als Millisekunden seit 1970.
import type { LocalDate } from "./localDate";

export type UUID = string;
export type TaskSource = "local" | "ticket" | "mail" | "calendar";
export type TaskStatus = "open" | "done";

export const SOURCE_LABEL: Record<TaskSource, string> = {
  local: "Eigenes Todo",
  ticket: "Ticket",
  mail: "Mail",
  calendar: "Termin",
};

/** Neue ID wie Swifts UUID().uuidString (Großbuchstaben). */
export function newID(): UUID {
  return globalThis.crypto.randomUUID().toUpperCase();
}

export interface Customer {
  id: UUID;
  name: string;
  colorIndex: number;
  isArchived: boolean;
  createdAt: number;
  manageEngineAccount: string | null;
  folderPath: string | null;
}

export interface TaskItem {
  id: UUID;
  title: string;
  notes: string;
  customerID: UUID | null;
  source: TaskSource;
  externalID: string | null;
  externalURL: string | null;
  plannedDate: LocalDate | null;
  estimateMinutes: number | null;
  workDescription: string;
  status: TaskStatus;
  completedAt: number | null;
  sortIndex: number;
  createdAt: number;
  scheduledStart: number | null;
  calendarEventID: string | null;
  externalKey: string | null;
  goalID: UUID | null;
  worklogType: string | null;
  parentID: UUID | null;
  ticketNumber: string | null;
  ticketKey: string | null;
  ticketTitle: string | null;
  longGoalID: UUID | null;
  isStanding: boolean;
  daySortIndex: number | null;
  meetingID: UUID | null;
}

export function makeCustomer(fields: Partial<Customer> & { name: string }): Customer {
  return {
    id: newID(),
    colorIndex: 0,
    isArchived: false,
    createdAt: Date.now(),
    manageEngineAccount: null,
    folderPath: null,
    ...fields,
  };
}

export function makeTask(fields: Partial<TaskItem> & { title: string }): TaskItem {
  return {
    id: newID(),
    notes: "",
    customerID: null,
    source: "local",
    externalID: null,
    externalURL: null,
    plannedDate: null,
    estimateMinutes: null,
    workDescription: "",
    status: "open",
    completedAt: null,
    sortIndex: 0,
    createdAt: Date.now(),
    scheduledStart: null,
    calendarEventID: null,
    externalKey: null,
    goalID: null,
    worklogType: null,
    parentID: null,
    ticketNumber: null,
    ticketKey: null,
    ticketTitle: null,
    longGoalID: null,
    isStanding: false,
    daySortIndex: null,
    meetingID: null,
    ...fields,
  };
}

export const isDone = (task: TaskItem) => task.status === "done";
export const isSubtask = (task: TaskItem) => task.parentID !== null;
export const dayOrder = (task: TaskItem) => (isSubtask(task) ? task.daySortIndex ?? task.sortIndex : task.sortIndex);

export function linkedTicketNumber(task: TaskItem): string | null {
  return task.source === "ticket" ? task.externalID ?? task.ticketNumber : task.ticketNumber;
}

export function linkedTicketKey(task: TaskItem): string | null {
  return task.source === "ticket" ? task.externalKey ?? task.ticketKey : task.ticketKey;
}

export const hasTicket = (task: TaskItem) => linkedTicketNumber(task) !== null || linkedTicketKey(task) !== null;

/** Unteraufgabe erbt Kunde, Ticket, Work Log Type und Ziel von der Aufgabe darüber, wenn sie selbst keins hat. */
export function resolved(task: TaskItem, parent: TaskItem | null | undefined): TaskItem {
  if (!parent || task.parentID !== parent.id) return task;
  const copy = { ...task };
  if (copy.customerID === null) copy.customerID = parent.customerID;
  if (!hasTicket(copy) && hasTicket(parent)) {
    copy.ticketNumber = linkedTicketNumber(parent);
    copy.ticketKey = linkedTicketKey(parent);
    copy.ticketTitle = parent.source === "ticket" ? parent.title : parent.ticketTitle;
  }
  if (copy.worklogType === null) copy.worklogType = parent.worklogType;
  if (copy.longGoalID === null) copy.longGoalID = parent.longGoalID;
  return copy;
}

export const blockMinutes = (task: TaskItem) => Math.max(15, task.estimateMinutes ?? 30);

export function scheduledInterval(task: TaskItem): { start: number; end: number } | null {
  if (task.scheduledStart === null) return null;
  return { start: task.scheduledStart, end: task.scheduledStart + blockMinutes(task) * 60_000 };
}

export interface TimeEntry {
  id: UUID;
  taskID: UUID | null;
  start: number;
  /** null = Timer läuft */
  end: number | null;
  note: string;
}

export function makeEntry(fields: Partial<TimeEntry> & { taskID: UUID | null; start: number }): TimeEntry {
  return { id: newID(), end: null, note: "", ...fields };
}

export const isRunning = (entry: TimeEntry) => entry.end === null;
export const durationMs = (entry: TimeEntry, now: number = Date.now()) => Math.max(0, (entry.end ?? now) - entry.start);

export type BookingTarget = "manageEngine";
export type BookingStatus = "pending" | "failed" | "confirmed" | "skipped";

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "vorbereitet",
  failed: "fehlgeschlagen",
  confirmed: "gebucht",
  skipped: "ohne Worklog",
};

export const statusIsDone = (status: BookingStatus) => status === "confirmed" || status === "skipped";

export interface Booking {
  id: UUID;
  taskID: UUID;
  day: LocalDate;
  target: BookingTarget;
  minutes: number;
  description: string;
  ticketKey: string | null;
  status: BookingStatus;
  reference: string | null;
  lastError: string | null;
  attempts: number;
  updatedAt: number;
}

export interface WeeklyGoal {
  id: UUID;
  weekStart: LocalDate;
  customerID: UUID | null;
  title: string;
  isDone: boolean;
  createdAt: number;
}

export interface LongGoal {
  id: UUID;
  title: string;
  customerID: UUID | null;
  dueDate: LocalDate | null;
  targetMinutes: number | null;
  notes: string;
  isDone: boolean;
  completedAt: number | null;
  createdAt: number;
}

export type AbsenceKind = "sick" | "vacation";

export interface Absence {
  id: UUID;
  day: LocalDate;
  kind: AbsenceKind;
  halfDay: boolean;
  note: string;
  createdAt: number;
}

export function absenceLabel(absence: Absence): string {
  const base = absence.kind === "sick" ? "Krank" : "Urlaub";
  return absence.halfDay ? `${base} (halber Tag)` : base;
}

export interface WorkBreak {
  id: UUID;
  start: number;
  end: number | null;
  note: string;
  resumeTaskID: UUID | null;
}

export interface Meeting {
  id: UUID;
  eventID: string | null;
  title: string;
  start: number;
  end: number;
  customerID: UUID | null;
  transcriptPath: string | null;
  processedAt: number | null;
  createdAt: number;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: number;
  end: number;
  isAllDay: boolean;
  calendarID: string;
  calendarTitle: string;
  showsTitle: boolean;
}

export const eventDisplayTitle = (event: CalendarEvent) => (event.showsTitle ? event.title || "Termin" : "belegt");
export const eventMinutes = (event: CalendarEvent) => Math.floor((event.end - event.start) / 60_000);

export interface Snapshot {
  customers: Customer[];
  tasks: TaskItem[];
  entries: TimeEntry[];
  bookings: Booking[];
  goals: WeeklyGoal[];
  longGoals: LongGoal[];
  absences: Absence[];
  breaks: WorkBreak[];
  meetings: Meeting[];
}

export const emptySnapshot = (): Snapshot => ({
  customers: [],
  tasks: [],
  entries: [],
  bookings: [],
  goals: [],
  longGoals: [],
  absences: [],
  breaks: [],
  meetings: [],
});
