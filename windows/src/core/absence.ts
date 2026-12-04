// Krank und Urlaub (wie Absence.swift): nur Arbeitstage, Wochenziel wird kleiner, offene Aufgaben rücken weiter.
import { addDays, isWeekend, type LocalDate } from "./localDate";
import { newID, type Absence, type AbsenceKind } from "./models";

export const isWorkday = (day: LocalDate) => !isWeekend(day);
export const fraction = (a: Absence) => (a.halfDay ? 0.5 : 1);

export function workdays(from: LocalDate, through: LocalDate): LocalDate[] {
  const days: LocalDate[] = [];
  for (let day = from; day <= through && days.length < 400; day = addDays(day, 1)) if (isWorkday(day)) days.push(day);
  return days;
}

export const absenceOn = (day: LocalDate, absences: Absence[]) => absences.find((a) => a.day === day);

export function weeklyGoalMinutes(dailyMinutes: number, weekStart: LocalDate, absences: Absence[]): number {
  const days = workdays(weekStart, addDays(weekStart, 6));
  const missing = days.reduce((sum, day) => sum + (absenceOn(day, absences) ? fraction(absenceOn(day, absences)!) : 0), 0);
  return Math.round(dailyMinutes * Math.max(0, days.length - missing));
}

export function make(kind: AbsenceKind, from: LocalDate, through: LocalDate, halfDay = false, note = "", now = Date.now()): Absence[] {
  const days = workdays(from, through < from ? from : through);
  const half = halfDay && days.length === 1;
  return days.map((day) => ({ id: newID(), day, kind, halfDay: half, note, createdAt: now }));
}

export function nextWorkingDay(after: LocalDate, absences: Absence[]): LocalDate {
  let candidate = addDays(after, 1);
  for (let i = 0; i < 60; i++) {
    const away = absenceOn(candidate, absences);
    if (isWorkday(candidate) && (!away || away.halfDay)) return candidate;
    candidate = addDays(candidate, 1);
  }
  return candidate;
}

export function summary(absences: Absence[]): string | null {
  const parts = (["sick", "vacation"] as AbsenceKind[]).map((kind) => {
    const days = absences.filter((a) => a.kind === kind).reduce((s, a) => s + fraction(a), 0);
    if (days <= 0) return null;
    const number = Number.isInteger(days) ? String(days) : days.toFixed(1).replace(".", ",");
    const unit = days === 1 ? "Tag" : "Tage";
    return kind === "sick" ? `${number} ${unit} krank` : `${number} ${unit} Urlaub`;
  }).filter((p): p is string => p !== null);
  return parts.length ? parts.join(", ") : null;
}
