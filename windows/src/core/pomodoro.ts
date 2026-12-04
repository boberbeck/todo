import type { UUID } from "./models";

export interface PomodoroSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  roundsUntilLongBreak: number;
}

export const DEFAULT_POMODORO: PomodoroSettings = { workMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, roundsUntilLongBreak: 4 };

export function pomodoroSettings(raw: Partial<PomodoroSettings>): PomodoroSettings {
  const pick = (v: number | undefined, d: number) => Math.max(1, v && v > 0 ? v : d);
  return {
    workMinutes: pick(raw.workMinutes, 25),
    shortBreakMinutes: pick(raw.shortBreakMinutes, 5),
    longBreakMinutes: pick(raw.longBreakMinutes, 15),
    roundsUntilLongBreak: pick(raw.roundsUntilLongBreak, 4),
  };
}

export type PomodoroPhase = "work" | "shortBreak" | "longBreak" | "ready";
export const isBreak = (phase: PomodoroPhase) => phase === "shortBreak" || phase === "longBreak";

export interface PomodoroState {
  phase: PomodoroPhase;
  phaseStart: number;
  completedInSet: number;
  taskID: UUID | null;
}

export function round(state: PomodoroState, settings: PomodoroSettings): number {
  const current = state.phase === "work" ? state.completedInSet + 1 : state.completedInSet;
  return Math.min(Math.max(current, 1), settings.roundsUntilLongBreak);
}

/** Dauer einer Phase in Millisekunden; „bereit“ hat keine. */
export function duration(phase: PomodoroPhase, s: PomodoroSettings): number | null {
  switch (phase) {
    case "work": return s.workMinutes * 60_000;
    case "shortBreak": return s.shortBreakMinutes * 60_000;
    case "longBreak": return s.longBreakMinutes * 60_000;
    default: return null;
  }
}

export function remaining(state: PomodoroState, s: PomodoroSettings, now: number): number {
  const d = duration(state.phase, s);
  return d === null ? 0 : Math.max(0, d - (now - state.phaseStart));
}

export function progress(state: PomodoroState, s: PomodoroSettings, now: number): number {
  const d = duration(state.phase, s);
  if (!d) return 1;
  return Math.min(1, Math.max(0, (now - state.phaseStart) / d));
}

export function startWork(previous: PomodoroState | null, taskID: UUID | null, now: number): PomodoroState {
  return { phase: "work", phaseStart: now, completedInSet: previous?.completedInSet ?? 0, taskID: taskID ?? previous?.taskID ?? null };
}

/** Ist die Phase um? Dann die nächste (Arbeit → Pause → bereit). */
export function advance(state: PomodoroState, s: PomodoroSettings, now: number): PomodoroState | null {
  const d = duration(state.phase, s);
  if (d === null) return null;
  const end = state.phaseStart + d;
  if (now < end) return null;
  switch (state.phase) {
    case "work": {
      const completed = state.completedInSet + 1;
      const long = completed >= s.roundsUntilLongBreak;
      return { phase: long ? "longBreak" : "shortBreak", phaseStart: end, completedInSet: completed, taskID: state.taskID };
    }
    case "shortBreak":
      return { phase: "ready", phaseStart: end, completedInSet: state.completedInSet, taskID: state.taskID };
    case "longBreak":
      return { phase: "ready", phaseStart: end, completedInSet: 0, taskID: state.taskID };
    default:
      return null;
  }
}

export function skipBreak(state: PomodoroState, now: number): PomodoroState {
  if (!isBreak(state.phase)) return state;
  return { phase: "ready", phaseStart: now, completedInSet: state.phase === "longBreak" ? 0 : state.completedInSet, taskID: state.taskID };
}

const two = (n: number) => String(n).padStart(2, "0");
export function clock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${two(total % 60)}`;
}
