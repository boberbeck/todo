// Lange Ziele über Wochen (wie Goals.swift): Fortschritt, nötiges Tempo, im Verzug?
import { dayOf, daysBetween, interval, startOfWeek, addDays, startMs, type LocalDate } from "./localDate";
import { durationMs, type LongGoal, type TaskItem, type TimeEntry, type UUID } from "./models";
import { overlap } from "./timeMath";

export interface GoalProgress {
  trackedMs: number;
  trackedThisWeekMs: number;
  openTasks: number;
  doneTasks: number;
  targetMinutes: number | null;
  daysLeft: number | null;
  fraction: number | null;
  minutesPerWeekNeeded: number | null;
  isBehind: boolean;
}

export function belongs(task: TaskItem, goalID: UUID, byID: Map<UUID, TaskItem>): boolean {
  if (task.longGoalID === goalID) return true;
  if (task.longGoalID !== null || !task.parentID) return false;
  return byID.get(task.parentID)?.longGoalID === goalID;
}

export function tasksOf(goal: LongGoal, tasks: TaskItem[]): TaskItem[] {
  const byID = new Map(tasks.map((t) => [t.id, t]));
  return tasks.filter((t) => belongs(t, goal.id, byID));
}

export function progress(goal: LongGoal, tasks: TaskItem[], entries: TimeEntry[], today: LocalDate, now: number): GoalProgress {
  const linked = tasksOf(goal, tasks);
  const ids = new Set(linked.map((t) => t.id));
  const goalEntries = entries.filter((e) => e.taskID && ids.has(e.taskID));
  const tracked = goalEntries.reduce((s, e) => s + durationMs(e, now), 0);
  const monday = startOfWeek(today);
  const week = { start: startMs(monday), end: startMs(addDays(monday, 7)) };
  const thisWeek = goalEntries.reduce((s, e) => s + overlap(e, week, now), 0);
  const topLevel = linked.filter((t) => !t.parentID || !ids.has(t.parentID));
  const done = topLevel.filter((t) => t.status === "done").length;
  const daysLeft = goal.dueDate ? daysBetween(today, goal.dueDate) : null;
  let fraction: number | null = null;
  let perWeek: number | null = null;
  let behind = false;
  if (goal.targetMinutes && goal.targetMinutes > 0) {
    fraction = Math.min(1, tracked / (goal.targetMinutes * 60_000));
    const remaining = Math.max(0, goal.targetMinutes - Math.floor(tracked / 60_000));
    if (daysLeft !== null && goal.dueDate) {
      const weeks = Math.max((Math.max(daysLeft, 0) + 1) / 7, 1 / 7);
      perWeek = remaining === 0 ? 0 : Math.ceil(remaining / weeks);
      const start = dayOf(goal.createdAt);
      const total = Math.max(1, daysBetween(start, goal.dueDate));
      const elapsed = Math.min(total, Math.max(0, daysBetween(start, today)));
      behind = !goal.isDone && remaining > 0 && (daysLeft < 0 || fraction + 0.1 < elapsed / total);
    }
  } else if (topLevel.length) {
    fraction = done / topLevel.length;
    if (daysLeft !== null) behind = !goal.isDone && daysLeft < 0 && done < topLevel.length;
  }
  return {
    trackedMs: tracked, trackedThisWeekMs: thisWeek, openTasks: topLevel.length - done, doneTasks: done,
    targetMinutes: goal.targetMinutes, daysLeft, fraction: goal.isDone ? 1 : fraction,
    minutesPerWeekNeeded: goal.isDone ? null : perWeek, isBehind: behind,
  };
}

export function sorted(goals: LongGoal[]): LongGoal[] {
  return [...goals].sort((a, b) => {
    if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return a.createdAt - b.createdAt;
  });
}

/** Erfasste Zeit in einer Woche je Tag (Montag zuerst). */
export function weekDays(monday: LocalDate): LocalDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export { interval };
