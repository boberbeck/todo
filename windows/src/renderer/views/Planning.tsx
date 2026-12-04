// Tag planen: beim ersten Öffnen am Tag in vier Schritten zu einem machbaren Tag (wie auf dem Mac).
import { useState } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import { gaps, minutes } from "../../core/freeTime";
import { isDone } from "../../core/models";
import { formatMinutes } from "../../core/timeMath";
import type { AppState } from "../../shared/state";
import { call } from "../api";

function Step({ number, title, subtitle, children }: { number: number; title: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <div className="card" style={{ padding: 16, display: "flex", gap: 14 }}>
      <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--accent-soft)", color: "var(--accent)", display: "grid", placeItems: "center", fontWeight: 600, flex: "none" }}>{number}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{title}</div>
        <div className="muted small" style={{ marginBottom: children ? 10 : 0 }}>{subtitle}</div>
        {children}
      </div>
    </div>
  );
}

export function Planning({ state, now, go }: { state: AppState; now: number; go: (route: string) => void }) {
  const today = D.today(now);
  const { data, settings } = state;
  const [unplaced, setUnplaced] = useState<number | null>(null);
  const dayTasks = Plan.tasksFor(today, data.tasks).filter((t) => !t.isStanding);
  const rolled = dayTasks.filter((t) => !isDone(t) && t.createdAt < D.startMs(today) && t.parentID === null).slice(0, 12);
  const inbox = Plan.inbox(data.tasks).slice(0, 12);
  const open = dayTasks.filter((t) => !isDone(t));
  const unestimated = open.filter((t) => !t.estimateMinutes);
  const window = { start: D.at(today, settings.workdayStart), end: D.at(today, settings.workdayEnd) };
  const busy = state.events.filter((e) => !e.isAllDay && e.end > window.start && e.start < window.end).map((e) => ({ start: e.start, end: e.end }));
  const free = minutes(gaps(window, busy));
  const planned = Plan.plannedMinutes(open);
  const scheduled = open.filter((t) => t.scheduledStart).sort((a, b) => a.scheduledStart! - b.scheduledStart!);
  const row = { display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderBottom: "1px solid var(--border)" } as const;

  return (
    <div style={{ overflow: "auto", height: "100%", padding: "24px 30px" }}>
      <div style={{ maxWidth: 820, margin: "0 auto", display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>Tag planen</div>
          <div className="muted">{D.longLabel(today)} · in vier Schritten zu einem machbaren Tag</div>
        </div>
        <Step number={1} title="Von gestern übrig" subtitle={rolled.length ? "Behalten, auf später schieben oder erledigt?" : "Nichts liegen geblieben."}>
          {rolled.map((t) => (
            <div key={t.id} style={row}>
              <span style={{ flex: 1 }}>{t.title}</span>
              <button className="btn small ghost" onClick={() => call("plan", t.id, D.addDays(today, 1))}>Morgen</button>
              <button className="btn small ghost" onClick={() => call("plan", t.id, null)}>Später</button>
              <button className="btn small" onClick={() => call("complete", t.id)}>Erledigt</button>
            </div>
          ))}
        </Step>
        <Step number={2} title="Aus dem Eingang holen" subtitle={inbox.length ? "Was kommt heute dran?" : "Der Eingang ist leer."}>
          {inbox.map((t) => (
            <div key={t.id} style={row}>
              <span style={{ flex: 1 }}>{t.title}</span>
              <button className="btn small" onClick={() => call("plan", t.id, today)}>Heute</button>
            </div>
          ))}
        </Step>
        <Step number={3} title="Zeit schätzen" subtitle={unestimated.length ? "Wie lange dauert das ungefähr?" : "Alle Aufgaben für heute haben eine Schätzung."}>
          {unestimated.map((t) => (
            <div key={t.id} style={row}>
              <span style={{ flex: 1 }}>{t.title}</span>
              {[15, 30, 60, 90, 120].map((m) => <button key={m} className="btn small ghost" onClick={() => call("updateTask", t.id, { estimateMinutes: m })}>{formatMinutes(m)}</button>)}
            </div>
          ))}
        </Step>
        <Step number={4} title="In den Kalender legen" subtitle={`${formatMinutes(planned)} h geplant, ${formatMinutes(free)} h frei neben den Terminen${planned > free ? " – das wird knapp" : ""}`}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <button className="btn" onClick={async () => setUnplaced(await call("autoScheduleToday"))}>In freie Lücken legen</button>
            {unplaced !== null && unplaced > 0 && <span className="small" style={{ color: "var(--warning)" }}>{unplaced === 1 ? "1 Aufgabe passt nicht mehr hinein." : `${unplaced} Aufgaben passen nicht mehr hinein.`}</span>}
          </div>
          {scheduled.map((t) => (
            <div key={t.id} style={row}>
              <span className="mono muted" style={{ width: 50 }}>{new Date(t.scheduledStart!).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>
              <span style={{ flex: 1 }}>{t.title}</span>
              <span className="mono faint">{formatMinutes(Math.max(15, t.estimateMinutes ?? 30))} h</span>
              <button className="btn small ghost" onClick={() => call("schedule", t.id, null)}>Lösen</button>
            </div>
          ))}
        </Step>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn primary" onClick={async () => { await call("finishPlanning"); go("/"); }}>Los geht’s</button>
        </div>
      </div>
    </div>
  );
}
