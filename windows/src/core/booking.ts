// Tagesabschluss: aus erfasster Zeit werden Worklogs für ManageEngine (wie Booking.swift).
import { addDays, interval as dayInterval, parts as dayParts, startMs, type LocalDate } from "./localDate";
import {
  hasTicket, linkedTicketKey, linkedTicketNumber, newID, resolved, statusIsDone,
  type Booking, type BookingStatus, type BookingTarget, type TaskItem, type TimeEntry, type UUID,
} from "./models";
import { overlap, rounded, trackedTaskOn, type RoundingMode } from "./timeMath";

export type BookingIssue = "missingDescription" | "missingTicketKey";
export const ISSUE_MESSAGE: Record<BookingIssue, string> = {
  missingDescription: "Beschreibung der Bearbeitung fehlt",
  missingTicketKey: "Ticket in ManageEngine nicht gefunden (Nummer prüfen oder neu zuordnen)",
};

export interface BookingRules {
  roundingStep: number;
  roundingMode: RoundingMode;
}
export const DEFAULT_RULES: BookingRules = { roundingStep: 15, roundingMode: "nearest" };

export interface BookingPart {
  task: TaskItem;
  trackedMs: number;
}

export interface BookingLine {
  id: UUID;
  task: TaskItem;
  day: LocalDate;
  trackedMs: number;
  minutes: number;
  targets: BookingTarget[];
  issues: BookingIssue[];
  bookings: Partial<Record<BookingTarget, Booking>>;
  parentTitle: string | null;
  parts: BookingPart[];
  groupTitle: string | null;
}

export const isCombined = (line: BookingLine) => line.parts.length > 1;
export const lineStatus = (line: BookingLine, target: BookingTarget): BookingStatus | null => line.bookings[target]?.status ?? null;
export const lineIsDone = (line: BookingLine) => line.targets.every((t) => (line.bookings[t] ? statusIsDone(line.bookings[t]!.status) : false));
export const changedAfterBooking = (line: BookingLine) =>
  Object.values(line.bookings).some((b) => b && b.status === "confirmed" && b.minutes !== line.minutes);
export const openIssues = (line: BookingLine) =>
  line.issues.filter(() => !(line.bookings.manageEngine && statusIsDone(line.bookings.manageEngine.status)));

export function displayTitle(line: BookingLine): string {
  if (line.groupTitle) return line.groupTitle;
  if (!line.parentTitle) return line.task.title;
  return `${line.parentTitle}: ${line.task.title}`;
}

function combinedDescription(line: BookingLine, separator: string, bullet: string): string {
  return line.parts
    .map((part) => {
      const text = part.task.workDescription.trim();
      if (part.task.parentID === null) return text || null;
      return bullet + (text ? `${part.task.title}: ${text}` : part.task.title);
    })
    .filter((s): s is string => s !== null)
    .join(separator);
}

export function worklogDescription(line: BookingLine): string {
  if (isCombined(line)) return combinedDescription(line, "\n", "• ");
  return line.task.workDescription || displayTitle(line);
}

export function listDescription(line: BookingLine): string {
  return isCombined(line) ? combinedDescription(line, "; ", "") : line.task.workDescription;
}

/** HTML für den Worklog: ManageEngine zeigt die Beschreibung als HTML, Zeilenumbrüche werden zu <br>. */
export function worklogHTML(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim());
  if (lines.length < 2) return text;
  return lines.map((l) => l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")).join("<br>");
}

export function lines(
  day: LocalDate,
  tasks: TaskItem[],
  entries: TimeEntry[],
  bookings: Booking[],
  rules: BookingRules,
  now: number,
): BookingLine[] {
  const span = dayInterval(day);
  const dayEntries = entries.filter((e) => overlap(e, span, now) > 0);
  const firstStart = new Map<UUID, number>();
  for (const e of dayEntries) {
    if (!e.taskID) continue;
    firstStart.set(e.taskID, Math.min(firstStart.get(e.taskID) ?? Infinity, e.start));
  }
  const byID = new Map(tasks.map((t) => [t.id, t]));
  const single: BookingLine[] = [];
  for (const stored of tasks) {
    const ms = trackedTaskOn(stored.id, day, dayEntries, now);
    if (ms <= 0) continue;
    const parent = stored.parentID ? byID.get(stored.parentID) : undefined;
    const task = resolved(stored, parent);
    const targets: BookingTarget[] = hasTicket(task) ? ["manageEngine"] : [];
    const issues: BookingIssue[] = [];
    if (targets.length) {
      if (!task.workDescription.trim()) issues.push("missingDescription");
      if (linkedTicketKey(task) === null) issues.push("missingTicketKey");
    }
    const own: Partial<Record<BookingTarget, Booking>> = {};
    for (const b of bookings) if (b.taskID === task.id && b.day === day) own[b.target] = b;
    single.push({
      id: task.id,
      task,
      day,
      trackedMs: ms,
      minutes: rounded(ms, rules.roundingStep, rules.roundingMode),
      targets,
      issues,
      bookings: own,
      parentTitle: parent?.title ?? null,
      parts: [{ task, trackedMs: ms }],
      groupTitle: null,
    });
  }
  const earliest = (line: BookingLine) => Math.min(...line.parts.map((p) => firstStart.get(p.task.id) ?? Infinity));
  return combiningSubtasks(single, byID, firstStart, rules).sort((a, b) => earliest(a) - earliest(b));
}

/** Unteraufgaben am selben Ticket wie ihre Aufgabe: ein Worklog, Zeit zusammengezählt und einmal gerundet. */
function combiningSubtasks(
  input: BookingLine[],
  byID: Map<UUID, TaskItem>,
  firstStart: Map<UUID, number>,
  rules: BookingRules,
): BookingLine[] {
  const result: BookingLine[] = [];
  const groups = new Map<string, BookingLine[]>();
  for (const line of input) {
    const ticket = linkedTicketNumber(line.task) ?? linkedTicketKey(line.task);
    if (!line.targets.includes("manageEngine") || !ticket) {
      result.push(line);
      continue;
    }
    const key = `${line.task.parentID ?? line.task.id}|${ticket}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  for (const members of groups.values()) {
    const booked = members.filter((m) => Object.keys(m.bookings).length > 0);
    if (members.length < 2 || booked.length > 1) {
      result.push(...members);
      continue;
    }
    const sorted = [...members].sort((a, b) => {
      const aSub = a.task.parentID !== null;
      const bSub = b.task.parentID !== null;
      if (aSub !== bSub) return aSub ? 1 : -1;
      return (firstStart.get(a.task.id) ?? Infinity) - (firstStart.get(b.task.id) ?? Infinity);
    });
    const base = booked[0] ?? sorted[0];
    const line: BookingLine = { ...base, task: { ...base.task } };
    line.parts = sorted.map((m) => ({ task: m.task, trackedMs: m.trackedMs }));
    line.trackedMs = sorted.reduce((s, m) => s + m.trackedMs, 0);
    line.minutes = rounded(line.trackedMs, rules.roundingStep, rules.roundingMode);
    const rootID = line.task.parentID ?? line.task.id;
    line.groupTitle = byID.get(rootID)?.title ?? line.task.title;
    line.parentTitle = null;
    if (linkedTicketKey(line.task) === null) {
      const key = sorted.map((m) => linkedTicketKey(m.task)).find((k) => k !== null);
      if (key) line.task.ticketKey = key;
    }
    const issues: BookingIssue[] = [];
    if (line.parts.every((p) => !p.task.workDescription.trim())) issues.push("missingDescription");
    if (linkedTicketKey(line.task) === null) issues.push("missingTicketKey");
    line.issues = issues;
    result.push(line);
  }
  return result;
}

/** Vollständige Zeilen als Buchungen vorbereiten; `minutes` überschreibt die gerundete Zeit. */
export function prepare(line: BookingLine, minutes: number | undefined, now: number): Booking[] {
  const effective = minutes ?? line.minutes;
  const out: Booking[] = [];
  for (const target of line.targets) {
    if (line.issues.length) continue;
    const existing = line.bookings[target];
    if (existing && statusIsDone(existing.status)) continue;
    const booking: Booking = existing
      ? { ...existing }
      : { id: newID(), taskID: line.task.id, day: line.day, target, minutes: effective, description: "", ticketKey: null,
          status: "pending", reference: null, lastError: null, attempts: 0, updatedAt: now };
    booking.minutes = effective;
    booking.description = worklogDescription(line);
    booking.ticketKey = linkedTicketKey(line.task);
    if (booking.status !== "failed") booking.status = "pending";
    booking.updatedAt = now;
    out.push(booking);
  }
  return out;
}

export function skipped(line: BookingLine, target: BookingTarget, minutes: number, now: number): Booking {
  const base: Booking = line.bookings[target] ?? {
    id: newID(), taskID: line.task.id, day: line.day, target, minutes, description: worklogDescription(line),
    ticketKey: linkedTicketKey(line.task), status: "pending", reference: null, lastError: null, attempts: 0, updatedAt: now,
  };
  return { ...base, status: "skipped", minutes, lastError: null, updatedAt: now };
}

export const retryDelayMs = (attempts: number) => (attempts <= 0 ? 0 : Math.min(3600, 30 * 2 ** (attempts - 1)) * 1000);

export function due(bookings: Booking[], target: BookingTarget, now: number): Booking[] {
  return bookings.filter((b) => {
    if (b.target !== target) return false;
    if (b.status === "pending") return true;
    if (b.status === "failed") return now >= b.updatedAt + retryDelayMs(b.attempts);
    return false;
  });
}

export const confirmed = (b: Booking, reference: string | null, now: number): Booking =>
  ({ ...b, status: "confirmed", reference, lastError: null, updatedAt: now });
export const failed = (b: Booking, error: string, now: number): Booking =>
  ({ ...b, status: "failed", lastError: error, attempts: b.attempts + 1, updatedAt: now });

export interface OpenDay {
  day: LocalDate;
  openLines: number;
  minutes: number;
}

/** Tage vor heute mit Zeit auf Tickets, deren Worklog weder gesendet noch bewusst ausgelassen ist. Neueste zuerst. */
export function openDays(today: LocalDate, tasks: TaskItem[], entries: TimeEntry[], bookings: Booking[], rules: BookingRules, now: number, lookback = 14): OpenDay[] {
  const first = addDays(today, -lookback);
  const window = { start: startMs(first), end: startMs(today) };
  const recent = entries.filter((e) => overlap(e, window, now) > 0);
  if (!recent.length) return [];
  const relevant = bookings.filter((b) => b.day >= first && b.day < today);
  const result: OpenDay[] = [];
  for (let offset = 1; offset <= lookback; offset++) {
    const day = addDays(today, -offset);
    const open = lines(day, tasks, recent, relevant, rules, now).filter((l) => l.targets.length > 0 && !lineIsDone(l));
    if (open.length) result.push({ day, openLines: open.length, minutes: open.reduce((s, l) => s + l.minutes, 0) });
  }
  return result;
}

export function hoursText(minutes: number): string {
  return (minutes / 60).toFixed(2).replace(".", ",");
}

/** Tabelle des Tages zum Einfügen in Excel (Tabulatoren). */
export function dayListText(lineList: BookingLine[], minutes: Record<UUID, number>, customerName: (id: UUID | null) => string | null): string {
  const clean = (field: string) => field.replace(/\t/g, " ").split(/\r?\n/).filter(Boolean).join(" ");
  const rows = [["Datum", "Aufgabe", "Kunde", "Ticket", "Stunden", "Beschreibung"]];
  for (const line of lineList) {
    const p = dayParts(line.day);
    const date = `${String(p.day).padStart(2, "0")}.${String(p.month).padStart(2, "0")}.${p.year}`;
    const ticket = linkedTicketNumber(line.task);
    rows.push([date, displayTitle(line), customerName(line.task.customerID) ?? "", ticket ? `#${ticket}` : "", hoursText(minutes[line.id] ?? line.minutes), listDescription(line)]);
  }
  return rows.map((r) => r.map(clean).join("\t")).join("\n") + "\n";
}
