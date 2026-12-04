// Start: der heutige Tag. Links Aufgaben, Erledigtes und Eingang, rechts der Tageskalender.
import { useState } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import { absenceLabel, isDone, scheduledInterval, type UUID } from "../../core/models";
import { format, formatMinutes, trackedOn, trackedTaskOn } from "../../core/timeMath";
import { running } from "../../core/timerLogic";
import { customerColor } from "../../shared/settings";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Icon } from "../components/common";
import { AbsenceDialog } from "../components/dialogs";
import { visibleEvents } from "../components/events";
import { contextFromEvent, type MeetingContext } from "../../core/meetings";
import { AddTaskField, DayTaskList, TaskRow, type TaskActions } from "../components/tasks";

export function Start({ state, now, actions, go }: { state: AppState; now: number; actions: TaskActions; go: (route: string) => void }) {
  const today = D.today(now);
  const { data, settings } = state;
  const tracked = trackedOn(today, data.entries, now);
  const monday = D.startOfWeek(today);
  let week = 0;
  for (let i = 0; i < 7; i++) week += trackedOn(D.addDays(monday, i), data.entries, now);
  const goal = Math.max(1, settings.focusGoalMinutes) * 60_000;
  const dayTasks = Plan.tasksFor(today, data.tasks);
  const doneToday = data.tasks.filter((t) => isDone(t) && t.parentID === null && t.completedAt && D.dayOf(t.completedAt) === today);
  const inbox = Plan.inbox(data.tasks);
  const standing = Plan.standing(data.tasks);
  const run = running(data.entries);
  const planned = Plan.plannedMinutes(dayTasks.filter((t) => !isDone(t)));
  const [showInbox, setShowInbox] = useState(true);
  const [absence, setAbsence] = useState(false);
  const todayAbsence = data.absences.find((a) => a.day === today);
  const goFocus = () => go("/focus");

  return (
    <div className="start">
      <div className="start-head">
        <div style={{ display: "flex", alignItems: "flex-end", gap: 24 }}>
          <div>
            <div className="muted">{D.longLabel(today).split(",")[0]}</div>
            <div className="date-big">{D.longLabel(today).split(", ")[1]}</div>
          </div>
          <div className="stats">
            <span>Heute <b>{format(tracked)} h</b> von {formatMinutes(settings.focusGoalMinutes)}</span>
            <span>Woche <b>{format(week)} h</b></span>
            <span>Geplant <b>{formatMinutes(planned)} h</b></span>
          </div>
          <span className="spacer" />
          <button className="btn" onClick={() => setAbsence(true)}>Krank / Urlaub</button>
          <button className="btn" onClick={() => actions.logTime(null)}>Zeit nachtragen</button>
          {state.data.breaks.some((b) => b.end === null)
            ? <button className="btn" onClick={() => call("endBreak", true)}><Icon name="cup" size={15} /> Pause beenden</button>
            : <button className="btn" onClick={() => call("startBreak")}><Icon name="cup" size={15} /> Mittagspause</button>}
          <button className="btn" onClick={() => go("/planning")}>Tag planen</button>
          <button className="btn" onClick={() => go("/close")}>Tag abschließen</button>
        </div>
        <div className={`progress ${tracked >= goal ? "done" : ""}`}><div style={{ width: `${Math.min(100, (tracked / goal) * 100)}%` }} /></div>
        {todayAbsence && (
          <div className="banner">
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 500 }}>Heute: {absenceLabel(todayAbsence)}</div>
              <div className="small muted">{todayAbsence.note || (todayAbsence.kind === "sick" ? "Gute Besserung. Das Wochenziel ist angepasst." : "Schönen freien Tag. Das Wochenziel ist angepasst.")}</div>
            </div>
            {!todayAbsence.halfDay && dayTasks.some((t) => !isDone(t) && !t.isStanding) && <button className="btn small" onClick={() => call("moveOpenTasks", today)}>Offene verschieben</button>}
            <button className="btn small ghost" onClick={() => call("removeAbsence", today)}>Austragen</button>
          </div>
        )}
        {state.openCloseDays.length > 0 && (
          <div className="banner">
            <Icon name="ticket" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 500 }}>
                {state.openCloseDays.length === 1
                  ? `Worklogs von ${dayLabel(state.openCloseDays[0].day, today)} noch nicht gesendet`
                  : `Worklogs von ${state.openCloseDays.length} Tagen noch nicht gesendet`}
              </div>
              <div className="small muted">
                {state.openCloseDays.reduce((s, d) => s + d.openLines, 0)} Aufgaben mit Ticket · {formatMinutes(state.openCloseDays.reduce((s, d) => s + d.minutes, 0))} h
              </div>
            </div>
            <button className="btn small ghost" onClick={() => call("ignoreOpenDays", state.openCloseDays.map((d) => d.day))}>Ignorieren</button>
            <button className="btn small primary" onClick={() => go(`/close/${state.openCloseDays[0].day}`)}>Nachholen</button>
          </div>
        )}
        {standing.length > 0 && (
          <div className="standing">
            {standing.map((t) => {
              const isRunning = run?.taskID === t.id;
              const ms = trackedTaskOn(t.id, today, data.entries, now);
              return (
                <button key={t.id} className={`chip ${isRunning ? "running" : ""}`} onClick={() => call("toggleTimer", t.id)}
                  onContextMenu={(e) => { e.preventDefault(); actions.open(t.id); }} title="Klick startet oder stoppt, Rechtsklick öffnet">
                  <Icon name={isRunning ? "stop" : "play"} size={12} />
                  {t.title}
                  {ms > 0 && <span className="time">{format(ms)}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {absence && <AbsenceDialog onClose={() => setAbsence(false)} />}
      <div className="start-body">
        <div className="taskcol">
          <div className="section-title">Heute</div>
          <AddTaskField placeholder="Neue Aufgabe für heute, z. B. „Logs prüfen 45m“ ↵" onAdd={(title) => call("addTask", title, { plannedDate: today })} />
          <DayTaskList state={state} day={today} now={now} actions={actions} goFocus={goFocus} />
          {doneToday.length > 0 && (
            <>
              <div className="section-title">Erledigt ({doneToday.length})</div>
              <div className="tasklist">
                {doneToday.map((t) => <TaskRow key={t.id} state={state} task={t} now={now} actions={actions} />)}
              </div>
            </>
          )}
          <div className="section-title" style={{ cursor: "pointer" }} onClick={() => setShowInbox(!showInbox)}>
            Eingang ({inbox.length}) {showInbox ? "▾" : "▸"}
          </div>
          {showInbox && (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ flex: 1 }}><AddTaskField placeholder="In den Eingang ↵" onAdd={(title) => call("addTask", title, {})} /></div>
                <button className="btn small" title="Die in Outlook ausgewählte Mail als Aufgabe übernehmen (klassisches Outlook)" onClick={() => call("importSelectedMails", false)}>Mail aus Outlook</button>
              </div>
              <div className="tasklist">
                {inbox.map((t) => <TaskRow key={t.id} state={state} task={t} now={now} actions={actions} goFocus={goFocus} />)}
              </div>
              {state.ticketSyncMessage && <div className="faint small" style={{ marginTop: 8 }}>{state.ticketSyncMessage}</div>}
            </>
          )}
        </div>
        <div className="calcol card" style={{ overflow: "auto" }}>
          <DayCalendar state={state} day={today} now={now} onOpen={actions.open} onMeeting={actions.openMeeting} />
        </div>
      </div>
    </div>
  );
}

export function dayLabel(day: string, today: string): string {
  if (day === D.addDays(today, -1)) return "gestern";
  if (day === D.addDays(today, -2)) return "vorgestern";
  return D.shortLabel(day);
}

/** Tageskalender: erfasste Zeit in Kundenfarben, Zeitblöcke, Mittagspause, Jetzt-Linie. */
export function DayCalendar({ state, day, now, onOpen, onMeeting }: { state: AppState; day: string; now: number; onOpen: (id: UUID) => void; onMeeting: (c: MeetingContext) => void }) {
  const { data, settings } = state;
  const first = Math.max(0, Math.floor(settings.workdayStart / 60) - 1);
  const last = Math.min(24, Math.ceil(settings.workdayEnd / 60) + 1);
  const hourHeight = 52;
  const dayStart = D.startMs(day);
  const y = (ms: number) => ((ms - dayStart) / 3_600_000 - first) * hourHeight;
  const span = D.interval(day);
  const entries = data.entries.filter((e) => e.start < span.end && (e.end ?? now) > span.start);
  const scheduled = Plan.tasksFor(day, data.tasks).filter((t) => t.scheduledStart && !isDone(t));
  const breaks = data.breaks.filter((b) => b.start < span.end && (b.end ?? now) > span.start);
  const events = visibleEvents(state, day, now);
  const height = (last - first) * hourHeight;
  const colorOf = (taskID: UUID | null) => {
    const task = data.tasks.find((t) => t.id === taskID);
    const parent = task?.parentID ? data.tasks.find((t) => t.id === task.parentID) : undefined;
    const customer = data.customers.find((c) => c.id === (task?.customerID ?? parent?.customerID));
    return customer ? customerColor(customer.colorIndex) : "#8a847a";
  };
  return (
    <div className="daycal" style={{ height: height + 20, margin: "12px 8px 8px 0" }}>
      {Array.from({ length: last - first + 1 }, (_, i) => (
        <div key={i} className="hour" style={{ top: i * hourHeight }}><span>{first + i}:00</span></div>
      ))}
      {breaks.map((b) => (
        <div key={b.id} className="block break" style={{ top: y(b.start), height: Math.max(14, y(b.end ?? now) - y(b.start)), left: 46, right: 6 }}>Mittagspause</div>
      ))}
      {events.map((e) => (
        <div key={e.id} className="block event" title={`${e.showsTitle ? e.title : "belegt"} · Klick: Meeting mit Transkript, als Zeit erfassen`}
          style={{ top: y(Math.max(e.start, span.start)), height: Math.max(16, y(Math.min(e.end, span.end)) - y(Math.max(e.start, span.start))), left: 46, right: 6 }}
          onClick={() => onMeeting(contextFromEvent(e))}>
          {e.showsTitle ? e.title || "Termin" : "belegt"}
          <div className="faint" style={{ fontSize: 11 }}>{new Date(e.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}–{new Date(e.end).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</div>
        </div>
      ))}
      {scheduled.map((t) => {
        const interval = scheduledInterval(t)!;
        return (
          <div key={t.id} className="block scheduled" style={{ top: y(interval.start), height: Math.max(18, y(interval.end) - y(interval.start)), left: 46, right: 6 }} onDoubleClick={() => onOpen(t.id)}>{t.title}</div>
        );
      })}
      {entries.map((e) => {
        const task = data.tasks.find((t) => t.id === e.taskID);
        const top = y(Math.max(e.start, span.start));
        const h = Math.max(4, y(Math.min(e.end ?? now, span.end)) - top);
        const color = colorOf(e.taskID);
        return (
          <div key={e.id} className="block entry" title={`${task?.title ?? "ohne Aufgabe"} · ${format((e.end ?? now) - e.start)}`}
            style={{ top, height: h, left: 46, right: 6, background: `${color}2e`, borderColor: `${color}66`, borderLeft: `3px solid ${color}` }}
            onDoubleClick={() => task && onOpen(task.id)}>
            {h > 16 ? task?.title ?? "ohne Aufgabe" : ""}
          </div>
        );
      })}
      {D.dayOf(now) === day && y(now) >= 0 && y(now) <= height && <div className="now" style={{ top: y(now) }} />}
    </div>
  );
}
