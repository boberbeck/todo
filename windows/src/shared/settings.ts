// Einstellungen (wie UserDefaults auf dem Mac), als JSON im Datenordner. Geheimnisse liegen getrennt (secrets).
import type { AuthKind, WorklogVariant } from "../core/manageEngine";
import type { SoundscapeMode, YouTubeHistoryEntry } from "../core/focusSources";
import type { RoundingMode } from "../core/timeMath";

export interface Settings {
  workdayStart: number; // Minuten nach Mitternacht
  workdayEnd: number;
  focusGoalMinutes: number;
  roundingStep: number;
  roundingMode: RoundingMode;
  pomodoroEnabled: boolean;
  pomodoroWork: number;
  pomodoroShortBreak: number;
  pomodoroLongBreak: number;
  pomodoroRounds: number;
  pomodoroAutoContinue: boolean;
  pomodoroVolume: number;
  meBaseURL: string;
  meAuthKind: AuthKind;
  meTechnicianID: string;
  meAutoFetch: boolean;
  meWorklogVariant: WorklogVariant | null;
  defaultWorklogType: string;
  remindOpenWorklogs: boolean;
  ignoredOpenDays: string[];
  standingCreated: boolean;
  quickCaptureShortcut: string;
  idleMinutes: number;
  calendarWidth: number;
  closeToTray: boolean;
  lastBackupDay: string | null;
  reflections: Record<string, string>;
  musicSource: "none" | "spotify" | "radio" | "youtube" | "soundscape";
  spotifyLink: string;
  radioStation: string;
  youtubeLink: string;
  youtubeHistory: YouTubeHistoryEntry[];
  soundscapeMode: SoundscapeMode;
  soundscapeAdaptTime: boolean;
  soundscapeAdaptActivity: boolean;
  musicAutoPlay: boolean;
  musicPauseWithTimer: boolean;
  updateAuto: boolean;
  updateAutoInstall: boolean;
  outlookCalendar: boolean;
  outlookStartIfClosed: boolean;
  outlookFlaggedImport: boolean;
  importedMailIDs: string[];
  planningOnLaunch: boolean;
  lastPlannedDay: string | null;
  controlEnabled: boolean;
  controlPort: number;
  customerFoldersBase: string;
  meetingCustomers: Record<string, string | null>;
}

export const DEFAULT_SETTINGS: Settings = {
  workdayStart: 8 * 60,
  workdayEnd: 17 * 60,
  focusGoalMinutes: 6 * 60,
  roundingStep: 15,
  roundingMode: "nearest",
  pomodoroEnabled: false,
  pomodoroWork: 25,
  pomodoroShortBreak: 5,
  pomodoroLongBreak: 15,
  pomodoroRounds: 4,
  pomodoroAutoContinue: false,
  pomodoroVolume: 0.8,
  meBaseURL: "",
  meAuthKind: "authtoken",
  meTechnicianID: "",
  meAutoFetch: true,
  meWorklogVariant: null,
  defaultWorklogType: "Ticketbearbeitung",
  remindOpenWorklogs: true,
  ignoredOpenDays: [],
  standingCreated: false,
  quickCaptureShortcut: "Control+Alt+Space",
  idleMinutes: 10,
  calendarWidth: 340,
  closeToTray: true,
  lastBackupDay: null,
  reflections: {},
  musicSource: "none",
  spotifyLink: "",
  radioStation: "dronezone",
  youtubeLink: "",
  youtubeHistory: [],
  soundscapeMode: "focus",
  soundscapeAdaptTime: true,
  soundscapeAdaptActivity: true,
  musicAutoPlay: true,
  musicPauseWithTimer: true,
  updateAuto: true,
  updateAutoInstall: true,
  outlookCalendar: false,
  outlookStartIfClosed: false,
  outlookFlaggedImport: false,
  importedMailIDs: [],
  planningOnLaunch: true,
  lastPlannedDay: null,
  controlEnabled: false,
  controlPort: 8766,
  customerFoldersBase: "",
  meetingCustomers: {},
};

export const CUSTOMER_COLORS = ["#7a95c8", "#c9a55a", "#7faf8a", "#9a8cc4", "#c58a9b", "#6aafb0", "#b9836b", "#9da66a"];
export const customerColor = (index: number) => CUSTOMER_COLORS[((index % CUSTOMER_COLORS.length) + CUSTOMER_COLORS.length) % CUSTOMER_COLORS.length];
