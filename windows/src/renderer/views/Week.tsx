// Woche planen: links der Eingang, daneben eine Spalte je Tag mit geplanter und freier Zeit. Aufgaben zieht man
// zwischen Eingang und Tagen hin und her.
import { useEffect, useRef, useState, type DragEvent } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import { absenceOn, isWorkday } from "../../core/absence";
import { absenceLabel, isDone, type UUID } from "../../core/models";
import { formatMinutes } from "../../core/timeMath";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Icon } from "../components/common";
import { busyMinutes } from "../components/events";
import { AddTaskField, TaskRow, type TaskActions } from "../components/tasks";

export function WeekSwitcher({ monday, setMonday }: { monday: string; setMonday: (d: string) => void }) {
  const current = D.startOfWeek(D.today());
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <button className="icon-btn" title="Vorige Woche" onClick={() => setMonday(D.addDays(monday, -7))}><Icon name="chevL" /></button>
      <button className="btn small" disabled={monday === current} onClick={() => setMonday(current)}>Diese Woche</button>
      <button className="icon-btn" title="Nächste Woche" onClick={() => setMonday(D.addDays(monday, 7))}><Icon name="chevR" /></button>
    </div>
  );
}

export function Week({ state, now, actions }: { state: AppState; now: number; actions: TaskActions }) {
  const [monday, setMonday] = useState(D.startOfWeek(D.today(now)));
  const [dragID, setDragID] = useState<UUID | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  const days = Array.from({ length: 7 }, (_, i) => D.addDays(monday, i));
  const today = D.today(now);
  const inbox = Plan.inbox(state.data.tasks);
  const workMinutes = state.settings.workdayEnd - state.settings.workdayStart;
  const open = days.reduce((s, d) => s + Plan.tasksFor(d, state.data.tasks).filter((t) => !isDone(t)).length, 0);
  const planned = days.reduce((s, d) => s + Plan.plannedMinutes(Plan.tasksFor(d, state.data.tasks).filter((t) => !isDone(t))), 0);

  // Diese Woche: gleich bei gestern bzw. heute anfangen
  useEffect(() => {
    const index = days.indexOf(today);
    if (index > 0 && columns.current) columns.current.scrollLeft = Math.max(0, index - 1) * 262;
  }, [monday]); // eslint-disable-line react-hooks/exhaustive-deps

  const drop = (target: string | null) => (e: DragEvent) => {
    e.preventDefault();
    setOverDay(null);
    const id = dragID ?? e.dataTransfer.getData("text/plain");
    if (id) void call("plan", id, target);
    setDragID(null);
  };
  const dragProps = (id: UUID) => ({ draggable: true, onDragStart: (e: DragEvent) => { setDragID(id); e.dataTransfer.setData("text/plain", id); } });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, padding: "22px 30px 14px" }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>Woche planen</div>
          <div className="muted">{open} offene Aufgaben · {formatMinutes(planned)} h geschätzt · Eingang: {inbox.length}</div>
        </div>
        <span className="muted">{D.monthName(D.parts(monday).month)} {D.parts(monday).year}</span>
        <WeekSwitcher monday={monday} setMonday={setMonday} />
      </div>
      <div style={{ flex: 1, display: "flex", gap: 14, padding: "0 20px 20px 30px", minHeight: 0 }}>
        <div className="card" style={{ width: 300, flex: "none", padding: 12, overflow: "auto", outline: overDay === "inbox" ? "1px solid var(--accent)" : undefined }}
          onDragOver={(e) => { e.preventDefault(); setOverDay("inbox"); }} onDragLeave={() => setOverDay(null)} onDrop={drop(null)}>
          <div className="section-title" style={{ marginTop: 0 }}>Eingang ({inbox.length})</div>
          <AddTaskField placeholder="In den Eingang ↵" onAdd={(title) => call("addTask", title, {})} />
          <div className="tasklist">
            {inbox.map((t) => <div key={t.id} {...dragProps(t.id)}><TaskRow state={state} task={t} now={now} actions={actions} /></div>)}
          </div>
        </div>
        <div ref={columns} style={{ flex: 1, display: "flex", gap: 12, overflowX: "auto", minWidth: 0 }}>
          {days.map((day) => {
            const tasks = Plan.tasksFor(day, state.data.tasks);
            const openTasks = tasks.filter((t) => !isDone(t));
            const plannedMinutes = Plan.plannedMinutes(openTasks);
            const absence = absenceOn(day, state.data.absences);
            const meetings = busyMinutes(state, day);
            const available = Math.max(0, (isWorkday(day) ? (absence ? (absence.halfDay ? workMinutes / 2 : 0) : workMinutes) : 0) - meetings);
            const free = available - plannedMinutes;
            return (
              <div key={day} className="card" style={{ width: 250, flex: "none", padding: 12, display: "flex", flexDirection: "column", gap: 8, overflow: "auto",
                background: day === today ? "linear-gradient(var(--today-tint), var(--today-tint)), var(--surface)" : undefined,
                outline: overDay === day ? "1px solid var(--accent)" : undefined, opacity: isWorkday(day) ? 1 : 0.75 }}
                onDragOver={(e) => { e.preventDefault(); setOverDay(day); }} onDragLeave={() => setOverDay(null)} onDrop={drop(day)}>
                <div>
                  <div style={{ fontWeight: 600, color: day === today ? "var(--accent)" : undefined }}>{D.shortLabel(day)}</div>
                  <div className="small muted">
                    {formatMinutes(plannedMinutes)} h geplant{available > 0 ? ` · ${free >= 0 ? `${formatMinutes(free)} h frei` : `${formatMinutes(-free)} h zu viel`}` : ""}
                  </div>
                  {absence && <div className="small" style={{ color: "var(--info)" }}>{absenceLabel(absence)}</div>}
                  {meetings > 0 && <div className="faint small">{formatMinutes(meetings)} h Termine</div>}
                </div>
                <AddTaskField placeholder="Aufgabe ↵" onAdd={(title) => call("addTask", title, { plannedDate: day })} />
                <div className="tasklist">
                  {openTasks.map((t) => <div key={t.id} {...dragProps(t.id)}><TaskRow state={state} task={t} now={now} actions={actions} /></div>)}
                </div>
                {tasks.length > openTasks.length && <div className="faint small">{tasks.length - openTasks.length} erledigt</div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
