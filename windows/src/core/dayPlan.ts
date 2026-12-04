import type { LocalDate } from "./localDate";
import { dayOrder, isDone, isSubtask, type TaskItem, type UUID } from "./models";

const byDayOrder = (a: TaskItem, b: TaskItem) => dayOrder(a) - dayOrder(b) || a.createdAt - b.createdAt;
const bySortIndex = (a: TaskItem, b: TaskItem) => a.sortIndex - b.sortIndex || a.createdAt - b.createdAt;

function parentDays(tasks: TaskItem[]): Map<UUID, LocalDate> {
  const map = new Map<UUID, LocalDate>();
  for (const t of tasks) if (!isSubtask(t) && t.plannedDate && !map.has(t.id)) map.set(t.id, t.plannedDate);
  return map;
}

/** Aufgaben eines Tages: Aufgaben und Unteraufgaben, die einzeln (an einem anderen Tag als ihre Aufgabe) geplant sind. */
export function tasksFor(day: LocalDate, tasks: TaskItem[]): TaskItem[] {
  const parentDay = parentDays(tasks);
  return tasks
    .filter((t) => t.plannedDate === day && (t.parentID === null || parentDay.get(t.parentID) !== day))
    .sort(byDayOrder);
}

export function isPlannedOnItsOwn(task: TaskItem, tasks: TaskItem[]): boolean {
  if (!task.parentID || !task.plannedDate) return false;
  return tasks.find((t) => t.id === task.parentID)?.plannedDate !== task.plannedDate;
}

export function nextDayIndex(dayTasks: TaskItem[]): number {
  return Math.max(0, ...dayTasks.map(dayOrder)) + 1;
}

export function inbox(tasks: TaskItem[]): TaskItem[] {
  return tasks
    .filter((t) => t.plannedDate === null && !isDone(t) && t.parentID === null && !t.isStanding)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function standing(tasks: TaskItem[]): TaskItem[] {
  return tasks.filter((t) => t.isStanding && t.parentID === null).sort(bySortIndex);
}

export const DEFAULT_STANDING_TITLES = ["Organisatorisches", "Interne Besprechung", "Weiterbildung"];

export function plannedMinutes(tasks: TaskItem[]): number {
  return tasks.reduce((sum, t) => sum + Math.max(0, t.estimateMinutes ?? 0), 0);
}

/** Offene Aufgaben früherer Tage rutschen auf heute; Unteraufgaben folgen ihrer Aufgabe. */
export function rollOver(tasks: TaskItem[], today: LocalDate): TaskItem[] {
  let next = nextDayIndex(tasksFor(today, tasks));
  const changed: TaskItem[] = [];
  const isStale = (t: TaskItem) => !isDone(t) && !t.isStanding && t.plannedDate !== null && t.plannedDate < today;
  const stale = tasks
    .filter((t) => !isSubtask(t) && isStale(t))
    .sort((a, b) => (a.plannedDate! < b.plannedDate! ? -1 : a.plannedDate! > b.plannedDate! ? 1 : a.sortIndex - b.sortIndex));
  for (const t of stale) changed.push({ ...t, plannedDate: today, sortIndex: next++ });
  const rolled = new Set(stale.map((t) => t.id));
  const parentDay = parentDays(tasks);
  const staleSubtasks = tasks
    .filter((t) => isSubtask(t) && isStale(t))
    .sort((a, b) => (a.plannedDate! < b.plannedDate! ? -1 : a.plannedDate! > b.plannedDate! ? 1 : dayOrder(a) - dayOrder(b)));
  for (const sub of staleSubtasks) {
    const parentToday = rolled.has(sub.parentID!) || parentDay.get(sub.parentID!) === today;
    changed.push(parentToday ? { ...sub, plannedDate: null, daySortIndex: null } : { ...sub, plannedDate: today, daySortIndex: next++ });
  }
  return changed;
}

export function nextOpenTask(currentID: UUID | null, dayTasks: TaskItem[]): TaskItem | null {
  const open = dayTasks.filter((t) => !isDone(t) && t.id !== currentID);
  const position = currentID ? dayTasks.findIndex((t) => t.id === currentID) : -1;
  if (position < 0) return open[0] ?? null;
  return dayTasks.slice(position + 1).find((t) => !isDone(t)) ?? open[0] ?? null;
}

export function subtasksOf(parentID: UUID, tasks: TaskItem[]): TaskItem[] {
  return tasks.filter((t) => t.parentID === parentID).sort(bySortIndex);
}

export function nextSortIndex(tasks: TaskItem[]): number {
  return Math.max(0, ...tasks.map((t) => t.sortIndex)) + 1;
}

/** Neue Reihenfolge nach dem Ziehen: `ids` in der gewünschten Reihenfolge. */
export function reorder(dayTasks: TaskItem[], ids: UUID[]): TaskItem[] {
  const byID = new Map(dayTasks.map((t) => [t.id, t]));
  return ids
    .map((id) => byID.get(id))
    .filter((t): t is TaskItem => t !== undefined)
    .map((t, index) => (isSubtask(t) ? { ...t, daySortIndex: index + 1 } : { ...t, sortIndex: index + 1 }));
}
