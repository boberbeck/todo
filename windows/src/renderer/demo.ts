// Beispieldaten für die Vorschau im Browser (ohne Electron), z. B. für Bildschirmfotos im Build.
import * as D from "../core/localDate";
import { emptySnapshot, makeCustomer, makeEntry, makeTask } from "../core/models";
import { DEFAULT_SETTINGS } from "../shared/settings";
import type { AppState } from "../shared/state";
import type { Bridge } from "./api";

export function demoState(): AppState {
  const today = D.today();
  const at = (h: number, m = 0) => D.at(today, h * 60 + m);
  const data = emptySnapshot();
  const cesa = makeCustomer({ name: "ceSA", colorIndex: 0 });
  const nord = makeCustomer({ name: "Stadtwerke Nord", colorIndex: 2, manageEngineAccount: "Stadtwerke Nord" });
  data.customers.push(cesa, nord);
  const ingress = makeTask({ title: "Ingress-Zertifikate erneuern", plannedDate: today, sortIndex: 1, customerID: cesa.id, estimateMinutes: 90, ticketNumber: "48211", ticketKey: "998877", ticketTitle: "Zertifikate laufen ab" });
  const vpn = makeTask({ title: "VPN-Störung prüfen", plannedDate: today, sortIndex: 2, customerID: nord.id, source: "ticket", externalID: "48190", externalKey: "998800", estimateMinutes: 45 });
  const php = makeTask({ title: "PHP-Update vorbereiten", plannedDate: today, sortIndex: 3, customerID: nord.id, estimateMinutes: 120 });
  const sub1 = makeTask({ title: "Kompatibilität prüfen", parentID: php.id, sortIndex: 1 });
  const sub2 = makeTask({ title: "Backup testen", parentID: php.id, sortIndex: 2, status: "done", completedAt: at(9) });
  const report = makeTask({ title: "Wochenbericht schreiben", plannedDate: today, sortIndex: 4, estimateMinutes: 30 });
  const done = makeTask({ title: "Monitoring-Alarm quittieren", plannedDate: today, sortIndex: 0, status: "done", completedAt: at(8, 40) });
  const inbox1 = makeTask({ title: "Angebot Firewall-Wartung", customerID: cesa.id, createdAt: at(7) });
  const inbox2 = makeTask({ title: "Mail: Rückfrage zum Change", source: "mail", createdAt: at(7, 30) });
  const orga = makeTask({ title: "Organisatorisches", isStanding: true, sortIndex: 1 });
  const meet = makeTask({ title: "Interne Besprechung", isStanding: true, sortIndex: 2 });
  const learn = makeTask({ title: "Weiterbildung", isStanding: true, sortIndex: 3 });
  data.tasks.push(ingress, vpn, php, sub1, sub2, report, done, inbox1, inbox2, orga, meet, learn);
  data.entries.push(
    makeEntry({ taskID: done.id, start: at(8, 10), end: at(8, 40) }),
    makeEntry({ taskID: orga.id, start: at(8, 40), end: at(9, 5) }),
    makeEntry({ taskID: vpn.id, start: at(9, 5), end: at(10, 20) }),
    makeEntry({ taskID: ingress.id, start: Date.now() - 47 * 60_000 }),
  );
  data.breaks.push({ id: "B1", start: at(12), end: at(12, 30), note: "", resumeTaskID: null });
  return {
    data,
    settings: { ...DEFAULT_SETTINGS, pomodoroEnabled: true, meBaseURL: "https://helpdesk.example", meTechnicianID: "1234", lastPlannedDay: today, outlookCalendar: true },
    pomodoro: { phase: "work", phaseStart: Date.now() - 13 * 60_000, completedInSet: 1, taskID: ingress.id },
    pomodorosToday: 1,
    focusedTaskID: ingress.id,
    openCloseDays: [{ day: D.addDays(today, -1), openLines: 2, minutes: 105 }],
    hasMEToken: true,
    meReady: true,
    ticketSyncMessage: "Keine neuen Tickets.",
    ticketSyncDetail: null,
    isSyncingTickets: false,
    isSendingBookings: false,
    toast: null,
    dataFile: "C:\\Users\\Beispiel\\AppData\\Roaming\\Tagwerk\\tagwerk.sqlite",
    version: "0.1.0",
    claudeConfigured: false,
    idlePrompt: null,
    update: { current: "demo", available: null, status: "Tagwerk ist aktuell.", checking: false, installing: false, lastCheck: null },
    hasGitHubToken: false,
    events: [
      { id: "e1", title: "CIS Weekly", start: at(10, 30), end: at(11, 30), isAllDay: false, calendarID: "outlook", calendarTitle: "Outlook", showsTitle: true },
      { id: "e2", title: "Interview – Technical Lead IT Operations", start: at(14), end: at(15), isAllDay: false, calendarID: "outlook", calendarTitle: "Outlook", showsTitle: true },
    ],
    calendarStatus: null,
    outlookMailStatus: null,
    control: { enabled: true, status: "Läuft auf 127.0.0.1:8766", port: 8766, pluginInstalled: false, pluginBundled: true },
  };
}

export function demoBridge(): Bridge {
  const state = demoState();
  return {
    state: async () => state,
    call: async () => null,
    onState: () => () => undefined,
    onNavigate: () => () => undefined,
    onChime: () => () => undefined,
    onMusic: () => () => undefined,
    platform: "demo",
  };
}
