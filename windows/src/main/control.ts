// Steuerung von außen, z. B. vom Stream Deck (wie ControlServer auf dem Mac): nur 127.0.0.1, eigener Schlüssel.
// GET /tagwerk/<schlüssel>/status · /aufgaben · /<aktion> · /starten/<aufgaben-id>
import crypto from "node:crypto";
import http from "node:http";
import * as D from "../core/localDate";
import * as Plan from "../core/dayPlan";
import * as P from "../core/pomodoro";
import { isDone } from "../core/models";
import { trackedTask, trackedTaskOn, trackedOn } from "../core/timeMath";
import type { Model } from "./model";

export const ACTIONS = [
  "timer", "stopp", "pause", "musik", "weiter", "erfassen", "fokus", "erledigt", "naechste", "pomodoro",
  "pomodoro-weiter", "oeffnen", "planen", "abschluss", "nachtragen",
];

export const makeToken = () => crypto.randomBytes(24).toString("base64url");

export type ControlRoute = { kind: "status" } | { kind: "tasks" } | { kind: "action"; name: string; argument: string | null };

export function parseRoute(method: string, url: string, token: string): ControlRoute | null {
  if ((method !== "GET" && method !== "POST") || !token) return null;
  const path = url.split("?")[0];
  const parts = path.split("/").filter(Boolean);
  if ((parts.length !== 3 && parts.length !== 4) || parts[0] !== "tagwerk") return null;
  const given = Buffer.from(parts[1]);
  const expected = Buffer.from(token);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  const name = parts[2].toLowerCase();
  if (parts.length === 4) {
    const argument = decodeURIComponent(parts[3]).trim();
    return name === "starten" && argument && argument.length <= 64 ? { kind: "action", name, argument } : null;
  }
  if (name === "status") return { kind: "status" };
  if (name === "aufgaben") return { kind: "tasks" };
  return ACTIONS.includes(name) ? { kind: "action", name, argument: null } : null;
}

export interface ControlHooks {
  music(): { state: "spielt" | "pausiert" | "aus"; source: string; title: string | null; artist: string | null; canSkip: boolean };
  musicToggle(): void;
  musicNext(): void;
  showMain(route?: string): void;
  showCapture(): void;
  logTime(): void;
}

/** Stand für Tasten und Display (gleiche Felder wie auf dem Mac, damit dasselbe Plugin passt). */
export function status(model: Model, hooks: ControlHooks): Record<string, unknown> {
  const now = Date.now();
  const today = D.today(now);
  const running = model.runningEntry;
  const task = model.runningTask;
  const music = hooks.music();
  const result: Record<string, unknown> = {
    laeuft: !!running,
    heute_sekunden: Math.floor(trackedOn(today, model.data.entries, now) / 1000),
    heute_ziel_sekunden: model.settings.focusGoalMinutes * 60,
    offen_heute: model.todayTasks.filter((t) => !isDone(t) && !t.isStanding).length,
    erledigt_heute: model.data.tasks.filter((t) => isDone(t) && t.parentID === null && t.completedAt && D.dayOf(t.completedAt) === today).length,
    musik: music.state,
    musik_quelle: music.source,
    musik_weiter: music.canSkip,
    pomodoro_an: model.settings.pomodoroEnabled,
  };
  if (task && running) {
    const ids = [task.id, ...Plan.subtasksOf(task.id, model.data.tasks).map((s) => s.id)];
    result.aufgabe = task.title;
    result.aufgabe_id = task.id;
    result.sekunden = Math.floor(ids.reduce((s, id) => s + trackedTask(id, model.data.entries, now), 0) / 1000);
    result.aufgabe_heute_sekunden = Math.floor(trackedTaskOn(task.id, today, model.data.entries, now) / 1000);
    result.eintrag_sekunden = Math.floor((now - running.start) / 1000);
    if (task.estimateMinutes) result.geplant_sekunden = task.estimateMinutes * 60;
    const customer = model.data.customers.find((c) => c.id === model.resolvedTask(task).customerID);
    if (customer) result.kunde = customer.name;
  }
  const lunch = model.runningBreak;
  if (lunch) result.mittagspause_sekunden = Math.floor((now - lunch.start) / 1000);
  if (model.pomodoro) {
    const s = model.pomodoroSettings;
    const p = model.pomodoro;
    result.pomodoro = {
      phase: p.phase === "work" ? "arbeit" : p.phase === "ready" ? "bereit" : "pause",
      lang: p.phase === "longBreak",
      rest_sekunden: Math.floor(P.remaining(p, s, now) / 1000),
      runde: P.round(p, s),
      runden: s.roundsUntilLongBreak,
      ...(P.duration(p.phase, s) ? { dauer_sekunden: Math.floor(P.duration(p.phase, s)! / 1000) } : {}),
    };
  }
  const focus = model.focusTask;
  if (focus) {
    result.fokus = focus.title;
    result.fokus_id = focus.id;
  }
  if (music.title) result.titel = music.title;
  if (music.artist) result.kuenstler = music.artist;
  const next = model.events.filter((e) => !e.isAllDay && e.end > now && D.dayOf(e.start) === today).sort((a, b) => a.start - b.start)[0];
  if (next) {
    const time = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    result.termin = {
      titel: next.showsTitle ? next.title || "Termin" : "Termin", beginn: time(next.start), ende: time(next.end), laeuft: next.start <= now,
      in_minuten: Math.max(0, Math.floor((next.start - now) / 60_000)), rest_minuten: Math.max(0, Math.floor((next.end - now) / 60_000)),
      dauer_minuten: Math.max(1, Math.floor((next.end - next.start) / 60_000)),
    };
  }
  return result;
}

export function tasks(model: Model): Record<string, unknown> {
  const seen = new Set<string>();
  const items: Record<string, unknown>[] = [];
  const add = (task: ReturnType<Model["task"]>, kind: string) => {
    if (!task || isDone(task) || seen.has(task.id)) return;
    seen.add(task.id);
    const parent = model.task(task.parentID);
    const customer = model.data.customers.find((c) => c.id === model.resolvedTask(task).customerID);
    items.push({
      id: task.id, titel: task.title, art: kind, laeuft: model.runningEntry?.taskID === task.id,
      heute_sekunden: Math.floor(trackedTaskOn(task.id, model.today, model.data.entries, Date.now()) / 1000),
      ...(parent ? { ueber: parent.title } : {}), ...(customer ? { kunde: customer.name } : {}),
    });
  };
  add(model.runningTask, "laeuft");
  for (const task of model.todayTasks.filter((t) => !t.isStanding)) add(task, "heute");
  for (const task of Plan.standing(model.data.tasks)) add(task, "standard");
  return { aufgaben: items, ...(model.focusTask ? { fokus_id: model.focusTask.id } : {}) };
}

export function perform(model: Model, hooks: ControlHooks, name: string, argument: string | null): string | null {
  switch (name) {
    case "starten": {
      const task = model.task(argument);
      if (!task) return null;
      if (model.runningEntry?.taskID === task.id) {
        model.stopTimer();
        return "Gestoppt";
      }
      if (isDone(task)) return "Schon erledigt";
      model.startTimer(task.id);
      return `Läuft: ${task.title}`;
    }
    case "timer": model.toggleTimerForFocus(); return model.runningTask ? `Läuft: ${model.runningTask.title}` : "Gestoppt";
    case "stopp": model.stopTimer(); return "Gestoppt";
    case "pause":
      if (model.runningBreak) { model.endBreak(true); return "Mittagspause beendet"; }
      model.startBreak();
      return "Mittagspause";
    case "musik": hooks.musicToggle(); return "Musik";
    case "weiter": hooks.musicNext(); return "Nächster Titel";
    case "erfassen": hooks.showCapture(); return "Schnell erfassen";
    case "fokus": hooks.showMain("/focus"); return model.focusTask?.title ?? "Fokus";
    case "erledigt": {
      const task = model.focusTask;
      if (!task) return "Nichts im Fokus";
      model.complete(task.id);
      return `Erledigt: ${task.title}`;
    }
    case "naechste": model.focusNext(); return model.focusTask?.title ?? "Keine weitere Aufgabe";
    case "pomodoro": model.updateSettings({ pomodoroEnabled: !model.settings.pomodoroEnabled }); return model.settings.pomodoroEnabled ? "Pomodoro an" : "Pomodoro aus";
    case "pomodoro-weiter": {
      const p = model.pomodoro;
      if (!p) return model.settings.pomodoroEnabled ? "Kein Pomodoro" : "Pomodoro aus";
      if (P.isBreak(p.phase)) { model.skipPomodoroBreak(); return "Pause übersprungen"; }
      if (p.phase === "ready") { model.continuePomodoro(); return "Weiter"; }
      return "Runde läuft";
    }
    case "nachtragen": hooks.showMain(); hooks.logTime(); return "Zeit nachtragen";
    case "oeffnen": hooks.showMain("/"); return "Tagwerk";
    case "planen": hooks.showMain("/planning"); return "Tag planen";
    case "abschluss": hooks.showMain("/close"); return "Tag abschließen";
    default: return null;
  }
}

export class ControlServer {
  private server: http.Server | null = null;
  status: string | null = null;

  constructor(private model: Model, private hooks: ControlHooks, private token: () => string, private log: (level: "info" | "warning", message: string) => void) {}

  get running() {
    return this.server !== null;
  }

  start(port: number) {
    this.stop();
    const server = http.createServer((request, response) => {
      const route = parseRoute(request.method ?? "GET", request.url ?? "/", this.token());
      const send = (code: number, body: unknown) => {
        response.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" });
        response.end(JSON.stringify(body));
      };
      if (!route) {
        response.writeHead(404, { "Content-Type": "text/plain" });
        response.end("Not Found");
        return;
      }
      try {
        if (route.kind === "status") send(200, status(this.model, this.hooks));
        else if (route.kind === "tasks") send(200, tasks(this.model));
        else {
          this.log("info", `Taste: ${route.name}`);
          const message = perform(this.model, this.hooks, route.name, route.argument);
          send(200, { ok: message !== null, meldung: message ?? "Unbekannt" });
        }
      } catch (error) {
        send(200, { ok: false, meldung: (error as Error).message });
      }
    });
    server.on("error", (error: NodeJS.ErrnoException) => {
      if (this.server !== server) return;
      this.status = error.code === "EADDRINUSE" ? `Port ${port} ist belegt (läuft Tagwerk zweimal?)` : `Nicht gestartet: ${error.message}`;
      this.server = null;
      this.log("warning", this.status);
    });
    server.listen(port, "127.0.0.1", () => {
      this.status = `Läuft auf 127.0.0.1:${port}`;
      this.log("info", this.status);
    });
    this.server = server;
  }

  stop() {
    this.server?.close();
    this.server = null;
    this.status = null;
  }
}
