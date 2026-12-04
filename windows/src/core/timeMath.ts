import { interval as dayInterval, type LocalDate } from "./localDate";
import type { CalendarEvent, TimeEntry, UUID } from "./models";
import { durationMs } from "./models";

export type RoundingMode = "nearest" | "up";

export function overlap(entry: TimeEntry, span: { start: number; end: number }, now: number): number {
  const end = entry.end ?? now;
  if (end <= entry.start) return 0;
  return Math.max(0, Math.min(end, span.end) - Math.max(entry.start, span.start));
}

/** Gesamte Zeit einer Aufgabe (Millisekunden). */
export function trackedTask(taskID: UUID, entries: TimeEntry[], now: number): number {
  let total = 0;
  for (const entry of entries) if (entry.taskID === taskID) total += durationMs(entry, now);
  return total;
}

/** Zeit an einem Tag; Überschneidungen zählen nur einmal (Vereinigung der Zeitspannen). */
export function trackedOn(day: LocalDate, entries: TimeEntry[], now: number): number {
  const span = dayInterval(day);
  const spans = entries
    .map((e) => ({ start: Math.max(e.start, span.start), end: Math.min(e.end ?? now, span.end) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  let total = 0;
  let current: { start: number; end: number } | null = null;
  for (const s of spans) {
    if (current && s.start <= current.end) {
      current.end = Math.max(current.end, s.end);
    } else {
      if (current) total += current.end - current.start;
      current = { ...s };
    }
  }
  if (current) total += current.end - current.start;
  return total;
}

export function trackedTaskOn(taskID: UUID, day: LocalDate, entries: TimeEntry[], now: number): number {
  return trackedOn(day, entries.filter((e) => e.taskID === taskID), now);
}

const two = (n: number) => String(n).padStart(2, "0");

/** „1:05“ bzw. mit Sekunden „1:05:09“ (Millisekunden). */
export function format(ms: number, showSeconds = false): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return showSeconds ? `${h}:${two(m)}:${two(s)}` : `${h}:${two(m)}`;
}

export function formatMinutes(minutes: number): string {
  const v = Math.max(0, Math.round(minutes));
  return `${Math.floor(v / 60)}:${two(v % 60)}`;
}

/** Auf Minutenschritte runden, mindestens ein Schritt (Millisekunden → Minuten). */
export function rounded(ms: number, step: number, mode: RoundingMode): number {
  if (ms <= 0 || step <= 0) return 0;
  const units = ms / (step * 60_000);
  const whole = Math.max(1, mode === "up" ? Math.ceil(units) : Math.round(units));
  return whole * step;
}

export interface Lane {
  index: number;
  count: number;
}

/** Überlappende Einträge nebeneinander statt übereinander. */
export function assignLanes<T extends string>(items: { id: T; start: number; end: number }[]): Map<T, Lane> {
  const sorted = [...items].sort((a, b) => (a.start !== b.start ? a.start - b.start : b.end - a.end));
  const result = new Map<T, Lane>();
  let group: { id: T; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -Infinity;
  const close = () => {
    for (const m of group) result.set(m.id, { index: m.lane, count: Math.max(1, laneEnds.length) });
    group = [];
    laneEnds = [];
  };
  for (const item of sorted) {
    const end = Math.max(item.end, item.start);
    if (group.length > 0 && item.start >= groupEnd) close();
    const free = laneEnds.findIndex((e) => e <= item.start);
    if (free >= 0) {
      laneEnds[free] = end;
      group.push({ id: item.id, lane: free });
    } else {
      laneEnds.push(end);
      group.push({ id: item.id, lane: laneEnds.length - 1 });
    }
    groupEnd = group.length === 1 ? end : Math.max(groupEnd, end);
  }
  close();
  return result;
}

export const normalizedTitle = (title: string) => title.toLowerCase().split(/\s+/).filter(Boolean).join(" ");

/** Deckt erfasste Zeit einer Aufgabe mit gleichem Titel den Termin größtenteils ab? */
export function eventIsCovered(
  event: CalendarEvent,
  entries: TimeEntry[],
  taskTitle: (id: UUID) => string | undefined,
  now: number,
): boolean {
  if (!event.showsTitle || event.isAllDay || event.end <= event.start) return false;
  const key = normalizedTitle(event.title);
  if (!key) return false;
  return entries.some((entry) => {
    const end = entry.end ?? now;
    if (!(entry.start < event.end && end > event.start) || !entry.taskID) return false;
    const covered = overlap(entry, event, now);
    const shorter = Math.min(event.end - event.start, end - entry.start);
    if (shorter <= 0 || covered < shorter * 0.5) return false;
    const title = taskTitle(entry.taskID);
    return title !== undefined && normalizedTitle(title) === key;
  });
}
