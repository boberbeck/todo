import { describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import * as D from "../src/core/localDate";
import { makeEntry, makeTask, resolved } from "../src/core/models";
import { assignLanes, format, rounded, trackedOn, eventIsCovered } from "../src/core/timeMath";
import * as Timer from "../src/core/timerLogic";
import { minutesFrom, splitTitle } from "../src/core/durationParser";
import * as Plan from "../src/core/dayPlan";
import * as P from "../src/core/pomodoro";
import * as B from "../src/core/booking";
import { Store, inspectDatabase } from "../src/core/store";
import { decodeEntities } from "../src/core/htmlText";

const day = "2026-11-19";
const at = (h: number, m = 0) => D.at(day, h * 60 + m);

describe("LocalDate", () => {
  it("rechnet Tage und Wochen", () => {
    expect(D.addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(D.addDays("2026-03-29", 1)).toBe("2026-03-30"); // Zeitumstellung
    expect(D.startOfWeek("2026-12-06")).toBe("2026-11-30"); // Sonntag → Montag davor
    expect(D.weekdayShort("2026-12-04")).toBe("Fr");
    expect(D.parse("2026-13-01")).toBeNull();
    expect(D.dayOf(at(23, 59))).toBe(day);
    expect(D.interval(day).end - D.interval(day).start).toBe(86_400_000);
  });
});

describe("Zeit", () => {
  it("rundet und formatiert wie auf dem Mac", () => {
    expect(rounded(38 * 60_000, 15, "nearest")).toBe(45);
    expect(rounded(20 * 60_000, 15, "nearest")).toBe(15);
    expect(rounded(1000, 15, "nearest")).toBe(15);
    expect(rounded(16 * 60_000, 15, "up")).toBe(30);
    expect(format(3_909_000, true)).toBe("1:05:09");
    expect(format(3_909_000)).toBe("1:05");
  });

  it("zählt Überschneidungen am Tag nur einmal", () => {
    const entries = [
      makeEntry({ taskID: "A", start: at(9), end: at(10) }),
      makeEntry({ taskID: "B", start: at(9, 30), end: at(10, 30) }),
      makeEntry({ taskID: "C", start: at(23), end: at(23, 59) + 3_600_000 }),
    ];
    expect(trackedOn(day, entries, at(23, 59))).toBe(90 * 60_000 + 60 * 60_000);
  });

  it("legt überlappende Einträge nebeneinander", () => {
    const lanes = assignLanes([
      { id: "a", start: 0, end: 10 }, { id: "b", start: 5, end: 15 }, { id: "c", start: 20, end: 30 },
    ]);
    expect(lanes.get("a")).toEqual({ index: 0, count: 2 });
    expect(lanes.get("b")).toEqual({ index: 1, count: 2 });
    expect(lanes.get("c")).toEqual({ index: 0, count: 1 });
  });

  it("blendet Termine aus, die erfasste Zeit mit gleichem Titel abdeckt", () => {
    const event = { id: "e", title: "CoP: AI & Data Science", start: at(13), end: at(14), isAllDay: false, calendarID: "", calendarTitle: "", showsTitle: true };
    const entries = [makeEntry({ taskID: "T", start: at(13, 3), end: null })];
    expect(eventIsCovered(event, entries, () => "cop:  ai & data science", at(13, 50))).toBe(true);
    expect(eventIsCovered(event, entries, () => "Anderes", at(13, 50))).toBe(false);
  });
});

describe("Timer", () => {
  it("startet, stoppt und verwirft Kurzes", () => {
    const first = Timer.start("A", [], at(9));
    expect(first.started?.taskID).toBe("A");
    const entries = [first.started!];
    const second = Timer.start("B", entries, at(9, 30));
    expect(second.stopped[0].end).toBe(at(9, 30));
    expect(Timer.stop([makeEntry({ taskID: "A", start: at(9) })], at(9) + 2000).discarded).toHaveLength(1);
  });

  it("startet rückwirkend ohne Überschneidung", () => {
    const done = makeEntry({ taskID: "X", start: at(8), end: at(9, 10) });
    const change = Timer.startSince("A", [done], at(9), at(9, 30));
    expect(change.started?.start).toBe(at(9, 10));
  });

  it("hängt die laufende Zeit um", () => {
    const run = makeEntry({ taskID: "A", start: at(9) });
    expect(Timer.reassignRunning("B", [run])?.taskID).toBe("B");
    expect(Timer.reassignRunning("A", [run])).toBeNull();
  });
});

describe("Schätzung im Titel", () => {
  it("liest 1h30, 45m, 1:15", () => {
    expect(splitTitle("Angebot schreiben 1h30")).toEqual({ title: "Angebot schreiben", minutes: 90 });
    expect(splitTitle("Logs prüfen 45m")).toEqual({ title: "Logs prüfen", minutes: 45 });
    expect(minutesFrom("1:15")).toBe(75);
    expect(minutesFrom("1,5h")).toBe(90);
    expect(splitTitle("Version 2")).toEqual({ title: "Version 2", minutes: null });
  });
});

describe("Tagesplan", () => {
  it("zeigt einzeln geplante Unteraufgaben und rollt Offenes weiter", () => {
    const parent = makeTask({ title: "Migration", plannedDate: "2026-11-18", sortIndex: 1 });
    const sub = makeTask({ title: "Backup", parentID: parent.id, plannedDate: "2026-11-19", daySortIndex: 2 });
    const other = makeTask({ title: "Heute", plannedDate: day, sortIndex: 1 });
    expect(Plan.tasksFor(day, [parent, sub, other]).map((t) => t.title)).toEqual(["Heute", "Backup"]);
    const rolled = Plan.rollOver([parent, sub, other], day);
    expect(rolled.find((t) => t.id === parent.id)?.plannedDate).toBe(day);
    const standing = makeTask({ title: "Orga", isStanding: true });
    expect(Plan.inbox([standing, makeTask({ title: "Neu" })]).map((t) => t.title)).toEqual(["Neu"]);
  });

  it("vererbt Ticket und Kunde an Unteraufgaben", () => {
    const parent = makeTask({ title: "Ticket", source: "ticket", externalID: "1234", externalKey: "998877", customerID: "K" });
    const sub = makeTask({ title: "Teil", parentID: parent.id });
    const r = resolved(sub, parent);
    expect(r.customerID).toBe("K");
    expect(r.ticketKey).toBe("998877");
    expect(r.ticketTitle).toBe("Ticket");
  });
});

describe("Pomodoro", () => {
  it("wechselt Arbeit → Pause → bereit", () => {
    const s = P.DEFAULT_POMODORO;
    let state = P.startWork(null, "A", 0);
    expect(P.advance(state, s, 24 * 60_000)).toBeNull();
    state = P.advance(state, s, 25 * 60_000)!;
    expect(state.phase).toBe("shortBreak");
    state = P.advance(state, s, 30 * 60_000)!;
    expect(state.phase).toBe("ready");
    expect(P.clock(61_000)).toBe("1:01");
  });
});

describe("Tagesabschluss", () => {
  const rules = { roundingStep: 15, roundingMode: "nearest" as const };
  it("rundet, fasst Unteraufgaben am Ticket zusammen und findet offene Tage", () => {
    const ticket = makeTask({ title: "VPN-Störung", source: "ticket", externalID: "1234", externalKey: "998877", workDescription: "Logs geprüft" });
    const sub = makeTask({ title: "Firewall", parentID: ticket.id, workDescription: "Regel ergänzt" });
    const todo = makeTask({ title: "Angebot" });
    const entries = [
      makeEntry({ taskID: ticket.id, start: at(9), end: at(9, 20) }),
      makeEntry({ taskID: sub.id, start: at(10), end: at(10, 18) }),
      makeEntry({ taskID: todo.id, start: at(8), end: at(8, 50) }),
    ];
    const lines = B.lines(day, [ticket, sub, todo], entries, [], rules, at(18));
    expect(lines).toHaveLength(2);
    const combined = lines.find((l) => l.parts.length > 1)!;
    expect(combined.minutes).toBe(45);
    expect(B.worklogDescription(combined)).toBe("Logs geprüft\n• Firewall: Regel ergänzt");
    expect(B.worklogHTML("a < b\nzwei")).toBe("a &lt; b<br>zwei");
    const prepared = B.prepare(combined, undefined, at(18));
    expect(prepared[0].ticketKey).toBe("998877");
    const open = B.openDays("2026-11-20", [ticket, sub, todo], entries, [], rules, at(18));
    expect(open).toEqual([{ day, openLines: 1, minutes: 45 }]);
    const sent = B.confirmed(prepared[0], "WL-1", at(18));
    expect(B.openDays("2026-11-20", [ticket, sub, todo], entries, [sent], rules, at(18))).toEqual([]);
    expect(B.dayListText(lines, {}, () => null).split("\n")[0]).toBe("Datum\tAufgabe\tKunde\tTicket\tStunden\tBeschreibung");
  });

  it("wartet nach Fehlern immer länger", () => {
    expect(B.retryDelayMs(1)).toBe(30_000);
    expect(B.retryDelayMs(20)).toBe(3_600_000);
  });
});

describe("Datenbank", () => {
  it("legt die Mac-Tabellen an, speichert und lädt", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tagwerk-"));
    const file = path.join(dir, "tagwerk.sqlite");
    const store = new Store(file);
    expect(store.version).toBe(14);
    const task = makeTask({ title: "Test", plannedDate: day, estimateMinutes: 30, isStanding: false });
    store.saveTask(task);
    store.saveTask({ ...task, title: "Geändert" });
    store.saveEntry(makeEntry({ taskID: task.id, start: at(9), end: at(9, 30) }));
    const loaded = store.load();
    expect(loaded.tasks).toHaveLength(1);
    expect(loaded.tasks[0].title).toBe("Geändert");
    expect(loaded.tasks[0].createdAt).toBe(task.createdAt);
    expect(loaded.entries[0].end).toBe(at(9, 30));
    store.deleteTask(task.id);
    expect(store.load().entries).toHaveLength(0);
    store.close();
    expect(inspectDatabase(file)).toMatchObject({ ok: true, version: 14 });
  });

  it("entschlüsselt HTML-Zeichen", () => {
    expect(decodeEntities("Kunde &amp; Partner &#228;")).toBe("Kunde & Partner ä");
  });
});

import { handle } from "../src/mcp/protocol";
import { TagwerkTools } from "../src/mcp/tools";

describe("Claude (MCP)", () => {
  it("antwortet auf initialize, listet Werkzeuge und legt Aufgaben an", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tagwerk-mcp-"));
    const store = new Store(path.join(dir, "tagwerk.sqlite"));
    const tools = new TagwerkTools(store, () => at(10));
    const init = JSON.parse(handle(tools, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }), "test")!);
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect(handle(tools, JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), "test")).toBeNull();
    const list = JSON.parse(handle(tools, JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }), "test")!);
    expect(list.result.tools.map((t: { name: string }) => t.name)).toContain("aufgabe_anlegen");
    const created = JSON.parse(handle(tools, JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "aufgabe_anlegen", arguments: { titel: "Firewall prüfen 45m", datum: "heute", kunde: "ceSA" } } }), "test")!);
    expect(created.result.content[0].text).toContain("Firewall prüfen");
    const loaded = store.load();
    expect(loaded.tasks[0].estimateMinutes).toBe(45);
    expect(loaded.tasks[0].plannedDate).toBe(day);
    expect(loaded.customers[0].name).toBe("ceSA");
    const id = loaded.tasks[0].id.slice(0, 8);
    tools.call("timer_starten", { id });
    expect(store.load().entries[0].end).toBeNull();
    expect(tools.call("tagesuebersicht", {})).toContain("Timer läuft");
    const bad = JSON.parse(handle(tools, JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "timer_starten", arguments: { id: "XXXX" } } }), "test")!);
    expect(bad.result.isError).toBe(true);
    store.close();
  });
});

import * as A from "../src/core/absence";
import * as G from "../src/core/goals";

describe("Krank, Urlaub und Ziele", () => {
  it("zählt nur Arbeitstage und verkleinert das Wochenziel", () => {
    const sick = A.make("sick", "2026-11-19", "2026-11-23"); // Do bis Mo
    expect(sick.map((a) => a.day)).toEqual(["2026-11-19", "2026-11-20", "2026-11-23"]);
    expect(A.weeklyGoalMinutes(360, "2026-11-16", sick)).toBe(360 * 3);
    expect(A.nextWorkingDay("2026-11-19", sick)).toBe("2026-11-24");
    expect(A.summary(sick)).toBe("3 Tage krank");
  });

  it("rechnet den Fortschritt eines langen Ziels", () => {
    const goal = { id: "G", title: "AZ-305", customerID: null, dueDate: "2026-12-19", targetMinutes: 600, notes: "", isDone: false, completedAt: null, createdAt: D.startMs("2026-11-01") };
    const task = makeTask({ title: "Lernen", longGoalID: "G" });
    const sub = makeTask({ title: "Modul 1", parentID: task.id });
    const entries = [makeEntry({ taskID: sub.id, start: at(9), end: at(11) })];
    const p = G.progress(goal, [task, sub], entries, day, at(18));
    expect(p.trackedMs).toBe(2 * 3_600_000);
    expect(p.fraction).toBeCloseTo(0.2);
    expect(p.minutesPerWeekNeeded).toBeGreaterThan(0);
    expect(p.openTasks).toBe(1);
  });
});

import * as Q from "../src/core/quickCommand";

describe("Befehlszeile", () => {
  const ctxFor = (tasks: ReturnType<typeof makeTask>[], running: string | null = null) => ({
    tasks, customers: [{ id: "K", name: "Müller Logistik", colorIndex: 0, isArchived: false, createdAt: 0, manageEngineAccount: null, folderPath: null }],
    today: day, now: at(11), runningTaskID: running, lunchRunning: false, absentToday: false, trackedTodayMs: 0,
  });
  it("versteht Starten, Nachtragen, seit, morgen, krank und wechseln", () => {
    const vpn = makeTask({ title: "VPN-Störung prüfen", plannedDate: day });
    const angebot = makeTask({ title: "Angebot schreiben", plannedDate: day });
    const ctx = ctxFor([vpn, angebot]);
    expect(Q.suggestions("vpn", ctx)[0].action).toEqual({ kind: "start", id: vpn.id });
    const log = Q.suggestions("45m Telefonat Müller", ctx).find((s) => s.id === "log-new")!;
    expect(log.action).toMatchObject({ kind: "log", minutes: 45, customerID: "K", title: "Telefonat Müller" });
    const since = Q.suggestions("seit 9:30 Angebot", ctx)[0];
    expect(since.action).toMatchObject({ kind: "startSince", taskID: angebot.id, since: at(9, 30) });
    expect(Q.suggestions("morgen Bericht 30m", ctx)[0].action).toMatchObject({ kind: "add", day: "2026-11-20", estimateMinutes: 30, title: "Bericht" });
    expect(Q.absence("krank bis freitag", "2026-11-17")).toEqual({ kind: "sick", from: "2026-11-17", through: "2026-11-20", halfDay: false });
    const running = ctxFor([vpn, angebot], vpn.id);
    expect(Q.suggestions("wechseln zu angebot", running)[0].action).toEqual({ kind: "switchRunning", id: angebot.id });
    expect(Q.suggestions("", running).some((s) => s.action.kind === "stop")).toBe(true);
  });
});

describe("Claude-Werkzeuge für Abwesenheit, Ziele und Pause", () => {
  it("trägt krank ein, legt Ziele an und schneidet Pausen heraus", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tagwerk-mcp2-"));
    const store = new Store(path.join(dir, "tagwerk.sqlite"));
    const tools = new TagwerkTools(store, () => at(13));
    const task = makeTask({ title: "Offen", plannedDate: day });
    store.saveTask(task);
    store.saveEntry(makeEntry({ taskID: task.id, start: at(11), end: at(13) }));
    expect(tools.call("pause_eintragen", { von: "12:00", bis: "12:30" })).toContain("eingetragen");
    const entries = store.load().entries.sort((a, b) => a.start - b.start);
    expect(entries.map((e) => [e.start, e.end])).toEqual([[at(11), at(12)], [at(12, 30), at(13)]]);
    expect(tools.call("abwesenheit_eintragen", { art: "krank" })).toContain("verschoben");
    expect(store.load().tasks.find((t) => t.id === task.id)?.plannedDate).toBe("2026-11-20");
    expect(tools.call("ziel_anlegen", { titel: "AZ-305", stunden: 20, zieldatum: "2026-12-19" })).toContain("AZ-305");
    expect(tools.call("ziele", {})).toContain("von 20:00 h");
    store.close();
  });
});

import * as F from "../src/core/freeTime";

describe("Freie Zeit", () => {
  it("findet Lücken zwischen Terminen und legt Aufgaben hinein", () => {
    const window = { start: at(8), end: at(12) };
    const free = F.gaps(window, [{ start: at(9), end: at(10) }, { start: at(9, 30), end: at(10, 30) }]);
    expect(free).toEqual([{ start: at(8), end: at(9) }, { start: at(10, 30), end: at(12) }]);
    expect(F.minutes(free)).toBe(150);
    const placed = F.autoSchedule([{ id: "a", minutes: 45 }, { id: "b", minutes: 60 }, { id: "c", minutes: 120 }], free, at(8, 5));
    expect(placed.get("a")).toBe(at(8, 15));
    expect(placed.get("b")).toBe(at(10, 30));
    expect(placed.has("c")).toBe(false);
  });
});
