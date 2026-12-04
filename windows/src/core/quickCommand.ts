// Befehlszeile (Strg+K) wie QuickCommand.swift: eine Zeile für alles, in normalem Deutsch.
// „vpn“ startet „VPN-Störung prüfen“, „45m Telefonat Müller“ trägt nach, „krank bis Freitag“, „seit 9:30 Angebot“,
// „morgen Angebot 30m“, „wechseln zu Angebot“, „stopp“, „Mittag“ …
import * as D from "./localDate";
import * as Plan from "./dayPlan";
import { minutesFrom, splitTitle } from "./durationParser";
import type { AbsenceKind, Customer, TaskItem, UUID } from "./models";
import { formatMinutes } from "./timeMath";

export type Destination = "start" | "plan" | "calendar" | "focus" | "customers" | "review" | "close" | "settings";
export const DESTINATIONS: Record<Destination, { label: string; route: string; words: string[] }> = {
  start: { label: "Start", route: "/", words: ["start", "heute", "startseite"] },
  plan: { label: "Woche planen", route: "/week", words: ["plan", "woche", "wochenplan", "planen"] },
  calendar: { label: "Kalender", route: "/calendar", words: ["kalender", "termine"] },
  focus: { label: "Fokus", route: "/focus", words: ["fokus", "konzentrieren"] },
  customers: { label: "Kunden", route: "/customers", words: ["kunden", "kunde"] },
  review: { label: "Rückblick", route: "/review", words: ["ruckblick", "auswertung", "statistik", "ziele"] },
  close: { label: "Tag abschließen", route: "/close", words: ["tag abschliessen", "abschluss", "feierabend", "worklogs", "tagesabschluss"] },
  settings: { label: "Einstellungen", route: "/settings", words: ["einstellungen", "optionen"] },
};

export type CommandAction =
  | { kind: "start"; id: UUID }
  | { kind: "startNew"; title: string; customerID: UUID | null }
  | { kind: "startSince"; taskID: UUID | null; title: string; customerID: UUID | null; since: number }
  | { kind: "log"; taskID: UUID | null; title: string; customerID: UUID | null; minutes: number }
  | { kind: "add"; title: string; customerID: UUID | null; day: string | null; estimateMinutes: number | null }
  | { kind: "stop" }
  | { kind: "complete"; id: UUID }
  | { kind: "focus"; id: UUID }
  | { kind: "switchRunning"; id: UUID }
  | { kind: "startLunch" }
  | { kind: "endLunch" }
  | { kind: "open"; destination: Destination }
  | { kind: "absent"; absence: AbsenceKind; from: string; through: string; halfDay: boolean };

export interface CommandSuggestion {
  id: string;
  title: string;
  detail: string;
  action: CommandAction;
}

export interface CommandContext {
  tasks: TaskItem[];
  customers: Customer[];
  today: string;
  now: number;
  runningTaskID: UUID | null;
  lunchRunning: boolean;
  absentToday: boolean;
  trackedTodayMs: number;
}

const MAX_LOG_MINUTES = 12 * 60;
const WEEKDAYS: Record<string, number> = { sonntag: 0, so: 0, montag: 1, mo: 1, dienstag: 2, di: 2, mittwoch: 3, mi: 3, donnerstag: 4, do: 4, freitag: 5, fr: 5, samstag: 6, sa: 6 };

export function normalize(text: string): string {
  return text.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const clock = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

export function leadingDuration(text: string): { minutes: number; rest: string } | null {
  const tokens = words(text);
  if (!tokens.length) return null;
  const first = tokens[0];
  if (first.includes(":")) {
    const minutes = minutesFrom(first);
    return minutes && minutes > 0 && minutes < 240 ? { minutes, rest: tokens.slice(1).join(" ") } : null;
  }
  const direct = minutesFrom(first);
  if (direct && direct > 0) return { minutes: direct, rest: tokens.slice(1).join(" ") };
  const number = Number(first.replace(",", "."));
  if (tokens.length < 2 || !(number > 0)) return null;
  const unit = normalize(tokens[1]);
  const factor = ["m", "min", "min.", "minute", "minuten"].includes(unit) ? 1 : ["h", "std", "std.", "stunde", "stunden"].includes(unit) ? 60 : 0;
  if (!factor) return null;
  return { minutes: Math.round(number * factor), rest: tokens.slice(2).join(" ") };
}

function clockMinutes(token: string, explicit: boolean): number | null {
  const m = token.match(/^(\d{1,2})(?::(\d{2}))?$/);
  if (!m || (!explicit && !m[2])) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function sinceTime(text: string, day: string): { time: number; rest: string } | null {
  const tokens = words(text);
  if (!tokens.length) return null;
  let explicit = false;
  if (["seit", "ab", "since"].includes(normalize(tokens[0]))) {
    explicit = true;
    tokens.shift();
  }
  if (!tokens.length) return null;
  const minutes = clockMinutes(tokens[0], explicit);
  if (minutes === null) return null;
  tokens.shift();
  if (tokens[0] && normalize(tokens[0]) === "uhr") tokens.shift();
  return { time: D.at(day, minutes), rest: tokens.join(" ") };
}

function weekdayDistance(today: string, target: number): number {
  const current = D.weekday(today);
  const distance = (target - current + 7) % 7;
  return distance === 0 ? 7 : distance;
}

export function planned(text: string, today: string): { day: string | null; rest: string } | null {
  let trimmed = text.trim();
  if (trimmed.startsWith("+")) return { day: today, rest: trimmed.slice(1).trim() };
  const tokens = words(trimmed);
  if (tokens.length < 2) return null;
  const first = normalize(tokens[0]);
  let day: string | null;
  if (["heute", "neu", "neue"].includes(first)) day = today;
  else if (first === "morgen") day = D.addDays(today, 1);
  else if (first === "ubermorgen") day = D.addDays(today, 2);
  else if (["spater", "eingang", "irgendwann"].includes(first)) day = null;
  else if (WEEKDAYS[first] !== undefined && first.length > 2) day = D.addDays(today, weekdayDistance(today, WEEKDAYS[first]));
  else return null;
  tokens.shift();
  if (first === "neue" && tokens[0] && normalize(tokens[0]) === "aufgabe") tokens.shift();
  trimmed = tokens.join(" ");
  return { day, rest: trimmed };
}

function absenceDay(token: string, today: string, reference: string): string | null {
  if (token === "heute") return today;
  if (token === "morgen") return D.addDays(today, 1);
  if (token === "ubermorgen") return D.addDays(today, 2);
  if (WEEKDAYS[token] !== undefined) {
    const distance = (WEEKDAYS[token] - D.weekday(reference) + 7) % 7;
    return D.addDays(reference, distance);
  }
  const m = token.match(/^(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?$/);
  if (m) {
    const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : D.parts(today).year;
    return D.fromParts(year, Number(m[2]), Number(m[1]));
  }
  return D.parse(token);
}

export function absence(text: string, today: string): { kind: AbsenceKind; from: string; through: string; halfDay: boolean } | null {
  const tokens = normalize(text).split(/[ ,]+/).filter(Boolean);
  let kind: AbsenceKind;
  if (tokens.some((t) => t.startsWith("krank"))) kind = "sick";
  else if (tokens.some((t) => t.startsWith("urlaub"))) kind = "vacation";
  else return null;
  const half = tokens.some((t) => t.startsWith("halb") || t === "½");
  let from: string | null = null;
  let through: string | null = null;
  let count: number | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === "bis" && i + 1 < tokens.length) {
      through = absenceDay(tokens[i + 1], today, from ?? today);
      i++;
      continue;
    }
    if (/^\d+$/.test(token) && tokens[i + 1]?.startsWith("tag")) {
      count = Number(token);
      i++;
      continue;
    }
    if (!from) from = absenceDay(token, today, today);
  }
  const start = from ?? today;
  let end = through ?? start;
  if (count && count > 1) end = D.addDays(start, count - 1);
  if (end < start) end = start;
  return { kind, from: start, through: end, halfDay: half && start === end };
}

export function matchScore(title: string, query: string): number | null {
  const t = normalize(title);
  const q = normalize(query);
  if (!q) return null;
  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  if (t.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) return 70;
  if (t.includes(q)) return 50;
  const parts = q.split(/\s+/).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => t.includes(p))) return 45;
  return null;
}

export function switchRest(query: string): string | null {
  const tokens = words(query);
  if (!tokens.length || !["wechseln", "wechsel", "wechsle", "umhangen", "umbuchen", "eigentlich", "falsch"].includes(normalize(tokens[0]))) return null;
  tokens.shift();
  if (tokens[0] && ["zu", "auf", "nach"].includes(normalize(tokens[0]))) tokens.shift();
  return tokens.length ? tokens.join(" ") : null;
}

function rankedTasks(query: string, ctx: CommandContext): TaskItem[] {
  const candidates = ctx.tasks.filter((t) => t.status !== "done");
  return candidates
    .map((task) => {
      const score = matchScore(task.title, query);
      if (score === null) return null;
      const bonus = (task.plannedDate === ctx.today ? 8 : 0) + (task.isStanding ? 4 : 0) + (task.id === ctx.runningTaskID ? 2 : 0);
      return { task, score: score + bonus };
    })
    .filter((x): x is { task: TaskItem; score: number } => x !== null)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.task);
}

function bestTask(query: string, ctx: CommandContext, minimum: number): TaskItem | null {
  const ranked = ctx.tasks
    .filter((t) => t.status !== "done")
    .map((t) => ({ t, s: matchScore(t.title, query) ?? 0 }))
    .filter((x) => x.s >= minimum)
    .sort((a, b) => b.s - a.s);
  return ranked[0]?.t ?? null;
}

function customerIn(query: string, customers: Customer[]): Customer | null {
  const q = ` ${normalize(query)} `;
  return customers.filter((c) => !c.isArchived).find((c) => {
    const name = normalize(c.name);
    return q.includes(` ${name} `) || name.split(/\s+/).some((w) => w.length >= 4 && q.includes(` ${w} `));
  }) ?? null;
}

const cleanTitle = (text: string) => text.trim().replace(/^[„"']+|[“"']+$/g, "").trim();

function taskDetail(task: TaskItem, ctx: CommandContext): string {
  const parts: string[] = [];
  if (task.isStanding) parts.push("Standardaufgabe");
  else if (task.plannedDate === ctx.today) parts.push("Heute");
  else if (task.plannedDate) parts.push(D.shortLabel(task.plannedDate));
  else parts.push("Eingang");
  const customer = ctx.customers.find((c) => c.id === task.customerID);
  if (customer) parts.push(customer.name);
  parts.push("Timer starten");
  return parts.join(" · ");
}

function dayLabel(day: string | null, today: string): string {
  if (day === null) return "Eingang";
  if (day === today) return "heute";
  if (day === D.addDays(today, 1)) return "morgen";
  return D.shortLabel(day);
}

function absenceSuggestion(a: { kind: AbsenceKind; from: string; through: string; halfDay: boolean }, today: string): CommandSuggestion {
  const what = a.kind === "sick" ? "Krank" : "Urlaub";
  const when = a.from === a.through ? dayLabel(a.from, today) : `${D.shortLabel(a.from)} bis ${D.shortLabel(a.through)}`;
  return {
    id: `absent-${a.kind}-${a.from}-${a.through}`,
    title: `${what}${a.halfDay ? " (halber Tag)" : ""}: ${when}`,
    detail: "Wochenziel wird kleiner, offene Aufgaben rücken auf den nächsten Arbeitstag",
    action: { kind: "absent", absence: a.kind, from: a.from, through: a.through, halfDay: a.halfDay },
  };
}

function idle(ctx: CommandContext, limit: number): CommandSuggestion[] {
  const result: CommandSuggestion[] = [];
  if (ctx.lunchRunning) result.push({ id: "lunch-end", title: "Mittagspause beenden", detail: "Weiter mit der Aufgabe von vorher", action: { kind: "endLunch" } });
  const running = ctx.tasks.find((t) => t.id === ctx.runningTaskID);
  if (running) {
    if (!running.isStanding) result.push({ id: `complete-${running.id}`, title: `„${running.title}“ erledigt`, detail: "Timer stoppt, die nächste Aufgabe kommt in den Fokus", action: { kind: "complete", id: running.id } });
    result.push({ id: "stop", title: "Timer stoppen", detail: `„${running.title}“ anhalten`, action: { kind: "stop" } });
    result.push({ id: "lunch-start", title: "Mittagspause", detail: "Timer hält an, danach mit einem Klick weiter", action: { kind: "startLunch" } });
  }
  for (const task of Plan.tasksFor(ctx.today, ctx.tasks).filter((t) => t.status !== "done" && t.id !== ctx.runningTaskID).slice(0, 3)) {
    result.push({ id: `start-${task.id}`, title: task.title, detail: taskDetail(task, ctx), action: { kind: "start", id: task.id } });
  }
  for (const task of Plan.standing(ctx.tasks).filter((t) => t.id !== ctx.runningTaskID).slice(0, 2)) {
    result.push({ id: `start-${task.id}`, title: task.title, detail: "Standardaufgabe · Timer starten", action: { kind: "start", id: task.id } });
  }
  if (!ctx.absentToday && !ctx.runningTaskID && !ctx.lunchRunning && ctx.trackedTodayMs < 60_000) {
    result.push(absenceSuggestion({ kind: "sick", from: ctx.today, through: ctx.today, halfDay: false }, ctx.today));
  }
  result.push({ id: "open-close", title: "Tag abschließen", detail: "Zeiten prüfen, Worklogs senden", action: { kind: "open", destination: "close" } });
  return result.slice(0, limit);
}

export function suggestions(raw: string, ctx: CommandContext, limit = 8): CommandSuggestion[] {
  const query = raw.trim();
  if (!query) return idle(ctx, limit);
  const key = normalize(query);
  const customer = customerIn(query, ctx.customers);
  const customerID = customer?.id ?? null;
  const customerSuffix = customer ? ` · ${customer.name}` : "";
  const result: CommandSuggestion[] = [];

  // Feste Wörter
  if (["stopp", "stop", "anhalten"].includes(key) && ctx.runningTaskID) result.push({ id: "stop", title: "Timer stoppen", detail: "Anhalten", action: { kind: "stop" } });
  if (["fertig", "erledigt", "done"].includes(key) && ctx.runningTaskID) result.push({ id: `complete-${ctx.runningTaskID}`, title: "Laufende Aufgabe erledigt", detail: "Timer stoppt", action: { kind: "complete", id: ctx.runningTaskID } });
  if (["mittag", "mittagspause", "pause", "essen"].includes(key)) {
    result.push(ctx.lunchRunning
      ? { id: "lunch-end", title: "Mittagspause beenden", detail: "Weiter mit der Aufgabe von vorher", action: { kind: "endLunch" } }
      : { id: "lunch-start", title: "Mittagspause", detail: "Timer hält an", action: { kind: "startLunch" } });
  }
  if (["weiter", "zuruck"].includes(key) && ctx.lunchRunning) result.push({ id: "lunch-end", title: "Mittagspause beenden", detail: "Weiter", action: { kind: "endLunch" } });

  // Falsche Aufgabe gestartet
  const rest = ctx.runningTaskID ? switchRest(query) : null;
  if (rest) {
    for (const task of rankedTasks(rest, ctx).slice(0, 4)) {
      if (task.id !== ctx.runningTaskID) result.push({ id: `switch-${task.id}`, title: `Laufende Zeit auf „${task.title}“ umhängen`, detail: "Die Zeit seit dem Start zählt dann hierfür, der Timer läuft weiter", action: { kind: "switchRunning", id: task.id } });
    }
  }

  // Krank, Urlaub
  const away = absence(query, ctx.today);
  if (away) result.push(absenceSuggestion(away, ctx.today));

  // „45m Telefonat“
  const duration = leadingDuration(query);
  if (duration && duration.rest && duration.minutes <= MAX_LOG_MINUTES) {
    const start = ctx.now - duration.minutes * 60_000;
    const range = `${clock(start)}–${clock(ctx.now)}`;
    const match = bestTask(duration.rest, ctx, 60);
    if (match) result.push({ id: `log-${match.id}`, title: `${formatMinutes(duration.minutes)} h auf „${match.title}“ nachtragen`, detail: `${range}, endet jetzt`, action: { kind: "log", taskID: match.id, title: match.title, customerID: null, minutes: duration.minutes } });
    const title = cleanTitle(duration.rest);
    result.push({ id: "log-new", title: `„${title}“ nachtragen · ${formatMinutes(duration.minutes)} h`, detail: `${range} als erledigte Aufgabe von heute${customerSuffix}`, action: { kind: "log", taskID: null, title, customerID, minutes: duration.minutes } });
  }

  // „seit 9:30 Angebot“
  const since = sinceTime(query, ctx.today);
  if (since && since.rest && since.time < ctx.now) {
    const match = bestTask(since.rest, ctx, 60);
    if (match) result.push({ id: `since-${match.id}`, title: `„${match.title}“ läuft seit ${clock(since.time)}`, detail: "Timer rückwirkend starten", action: { kind: "startSince", taskID: match.id, title: match.title, customerID: null, since: since.time } });
    const title = cleanTitle(since.rest);
    result.push({ id: "since-new", title: `„${title}“ läuft seit ${clock(since.time)}`, detail: `Neue Aufgabe für heute, Timer rückwirkend${customerSuffix}`, action: { kind: "startSince", taskID: null, title, customerID, since: since.time } });
  }

  // „morgen Angebot 30m“
  const plan = away ? null : planned(query, ctx.today);
  if (plan) {
    const split = splitTitle(plan.rest);
    const title = cleanTitle(split.title);
    if (title) {
      result.push({
        id: `add-${plan.day ?? "inbox"}`,
        title: `„${title}“ ${plan.day === null ? "in den Eingang" : `für ${dayLabel(plan.day, ctx.today)} anlegen`}`,
        detail: [split.minutes ? `geschätzt ${formatMinutes(split.minutes)} h` : null, customer?.name ?? null].filter(Boolean).join(" · ") || "Neue Aufgabe",
        action: { kind: "add", title, customerID, day: plan.day, estimateMinutes: split.minutes },
      });
    }
  }

  // Bestehende Aufgaben
  let offersSwitch = !!ctx.runningTaskID;
  for (const task of rankedTasks(query, ctx).slice(0, 4)) {
    if (task.id === ctx.runningTaskID) {
      result.push({ id: `focus-${task.id}`, title: task.title, detail: "Läuft gerade · im Fokus öffnen", action: { kind: "focus", id: task.id } });
    } else {
      result.push({ id: `start-${task.id}`, title: task.title, detail: taskDetail(task, ctx), action: { kind: "start", id: task.id } });
      if (offersSwitch) {
        offersSwitch = false;
        result.push({ id: `switch-${task.id}`, title: `Laufende Zeit auf „${task.title}“ umhängen`, detail: "Falsche Aufgabe gestartet? Die Zeit seit dem Start zählt dann hierfür", action: { kind: "switchRunning", id: task.id } });
      }
    }
  }

  // Seiten
  for (const [dest, info] of Object.entries(DESTINATIONS) as [Destination, (typeof DESTINATIONS)[Destination]][]) {
    if (info.words.some((w) => w.startsWith(key) || key === w) && key.length >= 3) {
      result.push({ id: `open-${dest}`, title: info.label, detail: "Öffnen", action: { kind: "open", destination: dest } });
    }
  }

  // Freier Text
  const commandLike = !!(away || duration || since || plan || rest);
  if (!commandLike) {
    const split = splitTitle(query);
    const title = cleanTitle(split.title);
    if (title.length >= 2) {
      result.push({ id: "new-start", title: `„${title}“ jetzt starten`, detail: `Neue Aufgabe für heute, Timer läuft${customerSuffix}`, action: { kind: "startNew", title, customerID } });
      result.push({ id: "new-today", title: `„${title}“ für heute anlegen`, detail: split.minutes ? `geschätzt ${formatMinutes(split.minutes)} h` : "Neue Aufgabe", action: { kind: "add", title, customerID, day: ctx.today, estimateMinutes: split.minutes } });
    }
  }
  const seen = new Set<string>();
  return result.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true))).slice(0, limit);
}
