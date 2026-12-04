// Rückblick und Ziele: Stunden gegen das Wochenziel, je Tag und Kunde, Verlauf der letzten Wochen, Wochenziele,
// lange Ziele mit Tempo, Export als CSV.
import { useState } from "react";
import * as D from "../../core/localDate";
import { summary, weeklyGoalMinutes } from "../../core/absence";
import * as G from "../../core/goals";
import { resolved } from "../../core/models";
import { format, formatMinutes, overlap, trackedOn } from "../../core/timeMath";
import { customerColor } from "../../shared/settings";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Icon } from "../components/common";
import { WeekSwitcher } from "./Week";

export function Review({ state, now }: { state: AppState; now: number }) {
  const [monday, setMonday] = useState(D.startOfWeek(D.today(now)));
  const [newGoal, setNewGoal] = useState("");
  const { data, settings } = state;
  const days = G.weekDays(monday);
  const perDay = days.map((d) => trackedOn(d, data.entries, now));
  const total = perDay.reduce((s, v) => s + v, 0);
  const goal = weeklyGoalMinutes(settings.focusGoalMinutes, monday, data.absences) * 60_000;
  const worked = perDay.filter((v) => v > 0).length;
  const week = { start: D.startMs(monday), end: D.startMs(D.addDays(monday, 7)) };
  const byCustomer = new Map<string | null, number>();
  for (const e of data.entries) {
    const ms = overlap(e, week, now);
    if (ms <= 0) continue;
    const task = data.tasks.find((t) => t.id === e.taskID);
    const customerID = task ? resolved(task, data.tasks.find((p) => p.id === task.parentID)).customerID : null;
    byCustomer.set(customerID, (byCustomer.get(customerID) ?? 0) + ms);
  }
  const customerTotal = [...byCustomer].filter(([id]) => id).reduce((s, [, v]) => s + v, 0);
  const max = Math.max(...perDay, 1);
  const weeks = Array.from({ length: 8 }, (_, i) => D.addDays(monday, -7 * (7 - i)));
  const weekTotals = weeks.map((m) => G.weekDays(m).reduce((s, d) => s + trackedOn(d, data.entries, now), 0));
  const weekMax = Math.max(...weekTotals, 1);
  const weeklyGoals = data.goals.filter((g) => g.weekStart === monday);
  const absences = data.absences.filter((a) => a.day >= monday && a.day <= D.addDays(monday, 6));

  const exportCSV = async () => {
    const rows = [["Datum", "Start", "Ende", "Minuten", "Aufgabe", "Kunde", "Ticket"]];
    for (const e of data.entries.filter((x) => overlap(x, week, now) > 0).sort((a, b) => a.start - b.start)) {
      const task = data.tasks.find((t) => t.id === e.taskID);
      const eff = task ? resolved(task, data.tasks.find((p) => p.id === task.parentID)) : undefined;
      const customer = data.customers.find((c) => c.id === eff?.customerID)?.name ?? "";
      const time = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      rows.push([D.dayOf(e.start), time(e.start), e.end ? time(e.end) : "", String(Math.round(((e.end ?? now) - e.start) / 60_000)), task?.title ?? "", customer, eff?.ticketNumber ?? eff?.externalID ?? ""]);
    }
    const csv = rows.map((r) => r.map((f) => `"${f.replace(/"/g, '""')}"`).join(";")).join("\r\n");
    await call("saveFile", `Tagwerk-${monday}.csv`, "﻿" + csv);
  };

  return (
    <div style={{ padding: "22px 30px", overflow: "auto", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, marginBottom: 16 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>Rückblick</div>
          <div className="muted">Woche ab {D.shortLabel(monday)}{summary(absences) ? ` · ${summary(absences)}` : ""}</div>
        </div>
        <button className="btn" onClick={exportCSV}>Als CSV exportieren</button>
        <WeekSwitcher monday={monday} setMonday={setMonday} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
        {[
          ["Erfasst", `${format(total)} h`, `von ${formatMinutes(goal / 60_000)} h Ziel`],
          ["Tagesdurchschnitt", `${format(worked ? total / worked : 0)} h`, `${worked} Arbeitstage mit Zeit`],
          ["Kundenarbeit", `${total ? Math.round((customerTotal / total) * 100) : 0} %`, `${format(customerTotal)} h bei Kunden`],
          ["Zum Ziel", total >= goal ? "erreicht" : `${format(goal - total)} h`, total >= goal ? "Gut gemacht" : "fehlen noch"],
        ].map(([label, value, sub]) => (
          <div key={label} className="card" style={{ padding: 14 }}>
            <div className="muted small">{label}</div>
            <div style={{ fontSize: 24, fontWeight: 600, margin: "4px 0" }} className="mono">{value}</div>
            <div className="faint small">{sub}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <div className="muted small" style={{ marginBottom: 10 }}>Stunden je Tag</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 140 }}>
            {days.map((d, i) => (
              <div key={d} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <span className="faint small mono">{perDay[i] ? format(perDay[i]) : ""}</span>
                <div style={{ width: "100%", height: `${(perDay[i] / max) * 100}px`, minHeight: perDay[i] ? 3 : 0, background: "var(--accent)", borderRadius: 4, opacity: 0.85 }} />
                <span className="muted small">{D.weekdayShort(d)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="muted small" style={{ marginBottom: 10 }}>Je Kunde</div>
          {[...byCustomer].sort((a, b) => b[1] - a[1]).map(([id, ms]) => {
            const customer = data.customers.find((c) => c.id === id);
            return (
              <div key={id ?? "none"} style={{ display: "flex", alignItems: "center", gap: 8, margin: "6px 0" }}>
                <span className="dot" style={{ background: customer ? customerColor(customer.colorIndex) : "#8a847a" }} />
                <span style={{ width: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{customer?.name ?? "ohne Kunde"}</span>
                <div className="progress" style={{ flex: 1 }}><div style={{ width: `${(ms / Math.max(total, 1)) * 100}%`, background: customer ? customerColor(customer.colorIndex) : "#8a847a" }} /></div>
                <span className="mono small muted" style={{ width: 50, textAlign: "right" }}>{format(ms)}</span>
              </div>
            );
          })}
          {byCustomer.size === 0 && <div className="faint small">Keine Zeit in dieser Woche.</div>}
        </div>
      </div>
      <div className="card" style={{ padding: 14, marginTop: 12 }}>
        <div className="muted small" style={{ marginBottom: 10 }}>Verlauf der letzten Wochen</div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, height: 110 }}>
          {weeks.map((m, i) => (
            <div key={m} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <span className="faint small mono">{weekTotals[i] ? format(weekTotals[i]) : ""}</span>
              <div style={{ width: "100%", height: `${(weekTotals[i] / weekMax) * 70}px`, minHeight: weekTotals[i] ? 3 : 0, background: m === monday ? "var(--accent)" : "rgba(239,233,222,0.25)", borderRadius: 4 }} />
              <span className="muted small">{D.shortLabel(m).slice(4)}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <div className="muted small" style={{ marginBottom: 8 }}>Wochenziele</div>
          {weeklyGoals.map((g) => (
            <div key={g.id} className="subtask" style={{ paddingLeft: 0 }}>
              <input type="checkbox" checked={g.isDone} onChange={() => call("toggleWeeklyGoal", g.id)} />
              <span style={{ flex: 1, textDecoration: g.isDone ? "line-through" : undefined }}>{g.title}</span>
              <button className="icon-btn" onClick={() => call("deleteWeeklyGoal", g.id)}><Icon name="x" size={13} /></button>
            </div>
          ))}
          <input className="field" style={{ marginTop: 6 }} placeholder="Neues Wochenziel ↵" value={newGoal} onChange={(e) => setNewGoal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && newGoal.trim()) { void call("addWeeklyGoal", monday, newGoal.trim(), null); setNewGoal(""); } }} />
        </div>
        <LongGoals state={state} now={now} />
      </div>
    </div>
  );
}

function LongGoals({ state, now }: { state: AppState; now: number }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [hours, setHours] = useState("");
  const today = D.today(now);
  const goals = G.sorted(state.data.longGoals);
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className="muted small" style={{ marginBottom: 8 }}>Lange Ziele</div>
      {goals.map((goal) => {
        const p = G.progress(goal, state.data.tasks, state.data.entries, today, now);
        return (
          <div key={goal.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={goal.isDone} onChange={() => call("updateLongGoal", goal.id, { isDone: !goal.isDone })} />
              <span style={{ flex: 1, fontWeight: 500 }}>{goal.title}</span>
              {goal.dueDate && <span className="faint small">bis {D.shortLabel(goal.dueDate)}</span>}
              <button className="icon-btn" onClick={() => { if (confirm(`Ziel „${goal.title}“ löschen? Die Aufgaben bleiben.`)) void call("deleteLongGoal", goal.id); }}><Icon name="x" size={13} /></button>
            </div>
            <div className={`progress ${p.isBehind ? "" : "done"}`} style={{ margin: "6px 0" }}><div style={{ width: `${(p.fraction ?? 0) * 100}%`, background: p.isBehind ? "var(--warning)" : undefined }} /></div>
            <div className="faint small">
              {format(p.trackedMs)} h{p.targetMinutes ? ` von ${formatMinutes(p.targetMinutes)} h` : ""} · diese Woche {format(p.trackedThisWeekMs)} h
              {p.minutesPerWeekNeeded ? ` · ≈ ${formatMinutes(p.minutesPerWeekNeeded)} h pro Woche nötig` : ""} · {p.openTasks} offen
              {p.isBehind ? " · im Verzug" : ""}
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <input className="field" placeholder="Neues Ziel, z. B. AZ-305 bestehen" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="field" type="date" style={{ maxWidth: 150 }} value={due} onChange={(e) => setDue(e.target.value)} />
        <input className="field" type="number" min={0} placeholder="h" style={{ maxWidth: 70 }} value={hours} onChange={(e) => setHours(e.target.value)} />
        <button className="btn" disabled={!title.trim()} onClick={() => { void call("addLongGoal", title.trim(), due || null, hours ? Math.round(Number(hours) * 60) : null, null); setTitle(""); setDue(""); setHours(""); }}>Anlegen</button>
      </div>
      <div className="faint small" style={{ marginTop: 6 }}>Aufgaben ordnest du in „Aufgabe öffnen“ einem Ziel zu; ihre Zeit (auch die der Unteraufgaben) zählt mit.</div>
    </div>
  );
}
