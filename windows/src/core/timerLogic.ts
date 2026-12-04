import { makeEntry, type TimeEntry, type UUID } from "./models";

/** Kürzere Einträge verwirft der Timer (versehentlich gestartet). */
export const MINIMUM_MS = 5_000;

export const running = (entries: TimeEntry[]) => entries.find((e) => e.end === null) ?? null;

export interface TimerChange {
  stopped: TimeEntry[];
  discarded: TimeEntry[];
  started: TimeEntry | null;
  restarted: TimeEntry | null;
}

const emptyChange = (): TimerChange => ({ stopped: [], discarded: [], started: null, restarted: null });

export function stop(entries: TimeEntry[], now: number): TimerChange {
  const change = emptyChange();
  for (const entry of entries) {
    if (entry.end !== null) continue;
    const ended = { ...entry, end: Math.max(now, entry.start) };
    if (ended.end - ended.start < MINIMUM_MS) change.discarded.push(ended);
    else change.stopped.push(ended);
  }
  return change;
}

export function start(taskID: UUID, entries: TimeEntry[], now: number): TimerChange {
  const current = running(entries);
  if (current && current.taskID === taskID) return emptyChange();
  const change = stop(entries, now);
  change.started = makeEntry({ taskID, start: now });
  return change;
}

/** Rückwirkend starten („läuft schon seit …“), ohne sich mit erfasster Zeit zu überschneiden. */
export function startSince(taskID: UUID, entries: TimeEntry[], since: number, now: number): TimerChange {
  const current = running(entries);
  let begin = Math.min(since, now);
  let latestEnd = -Infinity;
  for (const e of entries) {
    if (current && e.id === current.id) continue;
    if (e.end !== null && e.end <= now) latestEnd = Math.max(latestEnd, e.end);
  }
  if (begin < latestEnd) begin = latestEnd;
  if (current && current.taskID === taskID) {
    const change = emptyChange();
    if (begin < current.start) change.restarted = { ...current, start: begin };
    return change;
  }
  if (current) begin = Math.max(begin, current.start);
  return start(taskID, entries, begin);
}

/** Falsche Aufgabe gestartet: der laufende Eintrag wandert samt Zeit zu einer anderen Aufgabe. */
export function reassignRunning(taskID: UUID, entries: TimeEntry[]): TimeEntry | null {
  const current = running(entries);
  if (!current || current.taskID === taskID) return null;
  return { ...current, taskID };
}
