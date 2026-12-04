// Kalendertag ohne Uhrzeit als „JJJJ-MM-TT“ (wie LocalDate in der Mac-App). Strings sortieren richtig.
export type LocalDate = string;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

export function fromParts(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Tag eines Zeitpunkts (Millisekunden) in der lokalen Zeitzone. */
export function dayOf(ms: number): LocalDate {
  const d = new Date(ms);
  return fromParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function today(now: number = Date.now()): LocalDate {
  return dayOf(now);
}

export function parse(value: string | null | undefined): LocalDate | null {
  if (!value) return null;
  const parts = value.split("-").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return null;
  const [y, m, d] = parts;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return fromParts(y, m, d);
}

export function parts(day: LocalDate): { year: number; month: number; day: number } {
  const [year, month, d] = day.split("-").map((p) => Number.parseInt(p, 10));
  return { year, month, day: d };
}

/** Beginn des Tages (lokal, Millisekunden). */
export function startMs(day: LocalDate): number {
  const p = parts(day);
  return new Date(p.year, p.month - 1, p.day, 0, 0, 0, 0).getTime();
}

export interface Interval {
  start: number;
  end: number;
}

export function interval(day: LocalDate): Interval {
  return { start: startMs(day), end: startMs(addDays(day, 1)) };
}

export function addDays(day: LocalDate, days: number): LocalDate {
  const p = parts(day);
  return dayOf(new Date(p.year, p.month - 1, p.day + days, 12, 0, 0, 0).getTime());
}

/** 0 = Sonntag … 6 = Samstag */
export function weekday(day: LocalDate): number {
  const p = parts(day);
  return new Date(p.year, p.month - 1, p.day, 12).getDay();
}

/** Montag der Woche */
export function startOfWeek(day: LocalDate): LocalDate {
  const offset = (weekday(day) + 6) % 7;
  return addDays(day, -offset);
}

export function isWeekend(day: LocalDate): boolean {
  const w = weekday(day);
  return w === 0 || w === 6;
}

/** Zeitpunkt an einem Tag, `minutes` nach Mitternacht. */
export function at(day: LocalDate, minutes: number): number {
  const p = parts(day);
  return new Date(p.year, p.month - 1, p.day, 0, minutes, 0, 0).getTime();
}

export function minutesSinceMidnight(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((startMs(to) - startMs(from)) / 86_400_000);
}

const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const WEEKDAYS_LONG = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

export function shortLabel(day: LocalDate): string {
  const p = parts(day);
  return `${WEEKDAYS[weekday(day)]}, ${pad(p.day)}.${pad(p.month)}.`;
}

export function longLabel(day: LocalDate): string {
  const p = parts(day);
  return `${WEEKDAYS_LONG[weekday(day)]}, ${p.day}. ${MONTHS[p.month - 1]}`;
}

export function weekdayShort(day: LocalDate): string {
  return WEEKDAYS[weekday(day)];
}

export function monthName(month: number): string {
  return MONTHS[month - 1];
}
