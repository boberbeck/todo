// Was das Fenster vom Hauptprozess bekommt (Daten, Einstellungen, laufender Zustand).
import type { OpenDay } from "../core/booking";
import type { CalendarEvent, Snapshot, UUID } from "../core/models";
import type { PomodoroState } from "../core/pomodoro";
import type { UpdateState } from "../main/updater";
import type { Settings } from "./settings";

export interface AppState {
  data: Snapshot;
  settings: Settings;
  pomodoro: PomodoroState | null;
  pomodorosToday: number;
  focusedTaskID: UUID | null;
  openCloseDays: OpenDay[];
  hasMEToken: boolean;
  meReady: boolean;
  ticketSyncMessage: string | null;
  ticketSyncDetail: string | null;
  isSyncingTickets: boolean;
  isSendingBookings: boolean;
  toast: { id: number; text: string } | null;
  dataFile: string;
  version: string;
  claudeConfigured: boolean;
  idlePrompt: { since: number; minutes: number } | null;
  update: UpdateState | null;
  hasGitHubToken: boolean;
  events: CalendarEvent[];
  calendarStatus: string | null;
  outlookMailStatus: string | null;
  control: ControlInfo | null;
}

/** Steuerung über Stream Deck und Links. */
export interface ControlInfo {
  enabled: boolean;
  status: string | null;
  port: number;
  pluginInstalled: boolean;
  pluginBundled: boolean;
}

/** Befehle, die das Fenster an den Hauptprozess schickt (Name → Argumente). */
export type Command = { name: string; args: unknown[] };
