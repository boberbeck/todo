// Termine fürs Anzeigen: ganztägige weg, und Termine, für die schon Zeit erfasst ist (übernommen oder gleicher Titel).
import * as D from "../../core/localDate";
import type { CalendarEvent } from "../../core/models";
import { eventIsCovered } from "../../core/timeMath";
import type { AppState } from "../../shared/state";

export function isLogged(state: AppState, event: CalendarEvent): boolean {
  return state.data.tasks.some((t) => t.source === "calendar" && t.externalID === event.id);
}

export function visibleEvents(state: AppState, day: string, now: number): CalendarEvent[] {
  const span = D.interval(day);
  return state.events.filter((e) => {
    if (e.isAllDay || e.end <= span.start || e.start >= span.end) return false;
    const logged = state.data.tasks.find((t) => t.source === "calendar" && t.externalID === e.id);
    if (logged && state.data.entries.some((x) => x.taskID === logged.id)) return false;
    return !eventIsCovered(e, state.data.entries, (id) => state.data.tasks.find((t) => t.id === id)?.title, now);
  });
}

/** Belegte Minuten durch Termine in der Arbeitszeit (für freie Zeit im Wochenplan). */
export function busyMinutes(state: AppState, day: string): number {
  const start = D.at(day, state.settings.workdayStart);
  const end = D.at(day, state.settings.workdayEnd);
  const spans = state.events
    .filter((e) => !e.isAllDay && e.end > start && e.start < end)
    .map((e) => ({ s: Math.max(e.start, start), e: Math.min(e.end, end) }))
    .sort((a, b) => a.s - b.s);
  let total = 0;
  let current: { s: number; e: number } | null = null;
  for (const span of spans) {
    if (current && span.s <= current.e) current.e = Math.max(current.e, span.e);
    else {
      if (current) total += current.e - current.s;
      current = { ...span };
    }
  }
  if (current) total += current.e - current.s;
  return Math.round(total / 60_000);
}
