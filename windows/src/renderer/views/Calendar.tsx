// Kalender: die Woche mit erfasster Zeit in Kundenfarben (überlappend nebeneinander), Zeitblöcken und Mittagspausen,
// Stunden je Tag und gegen das Wochenziel. Doppelklick in eine freie Stelle trägt Zeit nach.
import { useEffect, useRef, useState } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import { absenceOn, weeklyGoalMinutes } from "../../core/absence";
import { absenceLabel, isDone, scheduledInterval, type UUID } from "../../core/models";
import { assignLanes, format, formatMinutes, trackedOn } from "../../core/timeMath";
import { customerColor } from "../../shared/settings";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { ContextMenu } from "../components/common";
import { visibleEvents } from "../components/events";
import { WeekSwitcher } from "./Week";
import { contextFromEvent, type MeetingContext } from "../../core/meetings";

const HOUR = 48;

export function Calendar({ state, now, onOpen, onLogTime, onMeeting }: { state: AppState; now: number; onOpen: (id: UUID) => void; onLogTime: (start: number, end: number) => void; onMeeting: (c: MeetingContext) => void }) {
  const [monday, setMonday] = useState(D.startOfWeek(D.today(now)));
  const [menu, setMenu] = useState<{ x: number; y: number; day: string } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const days = Array.from({ length: 7 }, (_, i) => D.addDays(monday, i));
  const today = D.today(now);
  const { data, settings } = state;
  const goal = weeklyGoalMinutes(settings.focusGoalMinutes, monday, data.absences) * 60_000;
  const weekTotal = days.reduce((s, d) => s + trackedOn(d, data.entries, now), 0);
  useEffect(() => {
    scroller.current?.scrollTo({ top: Math.max(0, (settings.workdayStart / 60 - 1) * HOUR) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (settings.outlookCalendar) void call("loadCalendar", monday, D.addDays(monday, 6));
  }, [monday, settings.outlookCalendar]);

  const colorOf = (taskID: UUID | null) => {
    const task = data.tasks.find((t) => t.id === taskID);
    const parent = task?.parentID ? data.tasks.find((t) => t.id === task.parentID) : undefined;
    const customer = data.customers.find((c) => c.id === (task?.customerID ?? parent?.customerID));
    return customer ? customerColor(customer.colorIndex) : "#8a847a";
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, padding: "22px 30px 10px" }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>Kalender</div>
          <div className="muted">{format(weekTotal)} h erfasst von {formatMinutes(goal / 60_000)} h Wochenziel</div>
        </div>
        <WeekSwitcher monday={monday} setMonday={setMonday} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `52px repeat(7, 1fr)`, padding: "0 20px 6px 30px" }}>
        <span />
        {days.map((day) => {
          const absence = absenceOn(day, data.absences);
          return (
            <div key={day} style={{ padding: "4px 6px", cursor: "context-menu" }} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, day }); }}>
              <div style={{ fontWeight: 600, color: day === today ? "var(--accent)" : undefined }}>{D.shortLabel(day)}</div>
              <div className="small muted mono">{format(trackedOn(day, data.entries, now))} h{absence ? ` · ${absenceLabel(absence)}` : ""}</div>
            </div>
          );
        })}
      </div>
      <div ref={scroller} style={{ flex: 1, overflow: "auto", padding: "0 20px 20px 30px" }}>
        <div style={{ display: "grid", gridTemplateColumns: `52px repeat(7, 1fr)`, position: "relative", height: 24 * HOUR }}>
          <div style={{ position: "relative" }}>
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="faint small mono" style={{ position: "absolute", top: h * HOUR - 7, right: 8 }}>{h}:00</div>
            ))}
          </div>
          {days.map((day) => {
            const start = D.startMs(day);
            const span = D.interval(day);
            const y = (ms: number) => ((ms - start) / 3_600_000) * HOUR;
            const entries = data.entries.filter((e) => e.start < span.end && (e.end ?? now) > span.start);
            const lanes = assignLanes(entries.map((e) => ({ id: e.id, start: e.start, end: e.end ?? now })));
            const scheduled = Plan.tasksFor(day, data.tasks).filter((t) => t.scheduledStart && !isDone(t));
            const breaks = data.breaks.filter((b) => b.start < span.end && (b.end ?? now) > span.start);
            const work = { start: D.at(day, settings.workdayStart), end: D.at(day, settings.workdayEnd) };
            const events = visibleEvents(state, day, now);
            return (
              <div key={day} style={{ position: "relative", borderLeft: "1px solid var(--border)", background: day === today ? "var(--today-tint)" : undefined }}
                onDoubleClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                  const minutes = Math.floor(((e.clientY - rect.top) / HOUR) * 4) * 15;
                  const at = D.at(day, minutes);
                  onLogTime(at, at + 30 * 60_000);
                }}>
                {Array.from({ length: 24 }, (_, h) => <div key={h} style={{ position: "absolute", top: h * HOUR, left: 0, right: 0, borderTop: "1px solid var(--border)", pointerEvents: "none" }} />)}
                <div style={{ position: "absolute", top: y(work.start), height: y(work.end) - y(work.start), left: 0, right: 0, background: "rgba(239,233,222,0.025)", pointerEvents: "none" }} />
                {breaks.map((b) => (
                  <div key={b.id} className="daycal" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                    <div className="block break" style={{ top: y(Math.max(b.start, span.start)), height: Math.max(12, y(Math.min(b.end ?? now, span.end)) - y(Math.max(b.start, span.start))), left: 3, right: 3 }}>Mittagspause</div>
                  </div>
                ))}
                {events.map((e) => (
                  <div key={e.id} title={`${e.showsTitle ? e.title : "belegt"} · Klick: Meeting mit Transkript, als Zeit erfassen`}
                    onClick={() => onMeeting(contextFromEvent(e))}
                    style={{ position: "absolute", top: y(Math.max(e.start, span.start)), height: Math.max(16, y(Math.min(e.end, span.end)) - y(Math.max(e.start, span.start))),
                      left: 3, right: 3, borderRadius: 6, background: "rgba(239,233,222,0.06)", border: "1px solid var(--border-strong)", color: "var(--secondary)",
                      padding: "2px 6px", fontSize: 12, overflow: "hidden", cursor: "pointer" }}>
                    {e.showsTitle ? e.title || "Termin" : "belegt"}
                  </div>
                ))}
                {scheduled.map((t) => {
                  const iv = scheduledInterval(t)!;
                  return (
                    <div key={t.id} className="daycal" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                      <div className="block scheduled" style={{ top: y(iv.start), height: Math.max(16, y(iv.end) - y(iv.start)), left: 3, right: 3, pointerEvents: "auto", cursor: "pointer" }}
                        onDoubleClick={() => onOpen(t.id)} title="Zeitblock · Doppelklick öffnet">{t.title}</div>
                    </div>
                  );
                })}
                {entries.map((e) => {
                  const lane = lanes.get(e.id) ?? { index: 0, count: 1 };
                  const task = data.tasks.find((t) => t.id === e.taskID);
                  const top = y(Math.max(e.start, span.start));
                  const height = Math.max(4, y(Math.min(e.end ?? now, span.end)) - top);
                  const color = colorOf(e.taskID);
                  const width = 100 / lane.count;
                  return (
                    <div key={e.id} title={`${task?.title ?? "ohne Aufgabe"} · ${format((e.end ?? now) - e.start)}`}
                      onDoubleClick={() => task && onOpen(task.id)}
                      style={{ position: "absolute", top, height, left: `calc(${lane.index * width}% + 3px)`, width: `calc(${width}% - 6px)`, borderRadius: 6,
                        background: `${color}2e`, border: `1px solid ${color}66`, borderLeft: `3px solid ${color}`, padding: "2px 6px", fontSize: 12, overflow: "hidden", cursor: "pointer" }}>
                      {height > 15 ? task?.title ?? "ohne Aufgabe" : ""}
                    </div>
                  );
                })}
                {day === today && <div style={{ position: "absolute", top: y(now), left: 0, right: 0, height: 1.5, background: "var(--accent)", pointerEvents: "none" }} />}
              </div>
            );
          })}
        </div>
      </div>
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={absenceOn(menu.day, data.absences) ? [
          { label: "Abwesenheit austragen", action: () => call("removeAbsence", menu.day) },
        ] : [
          { label: "Krank", action: () => call("addAbsence", "sick", menu.day, menu.day, false, "") },
          { label: "Krank (halber Tag)", action: () => call("addAbsence", "sick", menu.day, menu.day, true, "") },
          { label: "Urlaub", action: () => call("addAbsence", "vacation", menu.day, menu.day, false, "") },
          { label: "Urlaub (halber Tag)", action: () => call("addAbsence", "vacation", menu.day, menu.day, true, "") },
        ]} />
      )}
    </div>
  );
}
