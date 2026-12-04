// Freie Zeit und automatisches Einplanen in Lücken (wie FreeTime.swift).
export interface Span {
  start: number;
  end: number;
}

export function merge(spans: Span[]): Span[] {
  const sorted = [...spans].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  const result: Span[] = [];
  for (const span of sorted) {
    const last = result[result.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else result.push({ ...span });
  }
  return result;
}

export function gaps(window: Span, busy: Span[]): Span[] {
  const result: Span[] = [];
  let cursor = window.start;
  for (const block of merge(busy)) {
    if (block.start > cursor) result.push({ start: cursor, end: Math.min(block.start, window.end) });
    cursor = Math.max(cursor, block.end);
    if (cursor >= window.end) break;
  }
  if (cursor < window.end) result.push({ start: cursor, end: window.end });
  return result.filter((g) => g.end > g.start);
}

export const minutes = (spans: Span[]) => Math.floor(spans.reduce((s, x) => s + (x.end - x.start), 0) / 60_000);

const snapUp = (ms: number, step: number) => Math.ceil(ms / (step * 60_000)) * step * 60_000;

/** Legt Aufgaben der Reihe nach in die erste passende Lücke (ab `notBefore`, auf 15 Minuten). */
export function autoSchedule(items: { id: string; minutes: number }[], free: Span[], notBefore: number, step = 15): Map<string, number> {
  const slots = free
    .map((g) => ({ start: snapUp(Math.max(g.start, notBefore), step), end: g.end }))
    .filter((g) => g.start < g.end);
  const result = new Map<string, number>();
  for (const item of items) {
    const needed = Math.max(item.minutes, step) * 60_000;
    const index = slots.findIndex((s) => s.end - s.start >= needed);
    if (index < 0) continue;
    const slot = slots[index];
    result.set(item.id, slot.start);
    const next = snapUp(slot.start + needed, step);
    if (next < slot.end) slots[index] = { start: next, end: slot.end };
    else slots.splice(index, 1);
  }
  return result;
}
