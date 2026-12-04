// Aufgabenzeilen mit Haken, Timer, Unteraufgaben, Ziehen zum Sortieren und Rechtsklick-Menü.
import type { MeetingContext } from "../../core/meetings";
import { useState, type DragEvent } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import { hasTicket, isDone, linkedTicketNumber, resolved, type TaskItem, type UUID } from "../../core/models";
import { format, trackedTask } from "../../core/timeMath";
import { running } from "../../core/timerLogic";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { ContextMenu, CustomerDot, customerOf, Icon, type MenuItem } from "./common";

export interface TaskActions {
  open(id: UUID): void;
  assignTicket(id: UUID): void;
  logTime(id: UUID | null): void;
  openMeeting(context: MeetingContext): void;
}

export function taskMenu(state: AppState, task: TaskItem, actions: TaskActions, goFocus?: () => void): MenuItem[] {
  const today = D.today();
  const isRunning = running(state.data.entries)?.taskID === task.id;
  const items: MenuItem[] = [
    { label: isRunning ? "Timer stoppen" : "Timer starten", action: () => call("toggleTimer", task.id) },
    { label: "Öffnen …", action: () => actions.open(task.id) },
  ];
  if (goFocus) items.push({ label: "Im Fokus öffnen", action: () => { void call("focus", task.id); goFocus(); } });
  if (!task.isStanding) {
    items.push({ separator: true, label: "" });
    if (task.plannedDate !== today) items.push({ label: "Für heute planen", action: () => call("plan", task.id, today) });
    items.push({ label: "Für morgen planen", action: () => call("plan", task.id, D.addDays(today, 1)) });
    if (task.plannedDate !== null) items.push({ label: task.parentID ? "Wieder mit der Aufgabe planen" : "In den Eingang", action: () => call("plan", task.id, null) });
    if (!task.parentID) items.push({ label: "Unteraufgabe hinzufügen …", action: () => actions.open(task.id) });
  }
  items.push(
    { separator: true, label: "" },
    { label: "Ticket zuordnen …", action: () => actions.assignTicket(task.id) },
    { label: "Zeit nachtragen …", action: () => actions.logTime(task.id) },
  );
  if (!task.isStanding) {
    items.push({ separator: true, label: "" });
    items.push(isDone(task) ? { label: "Wieder öffnen", action: () => call("reopen", task.id) } : { label: "Erledigt", action: () => call("complete", task.id) });
    items.push({ label: "Löschen", danger: true, action: () => { if (confirm(`„${task.title}“ samt erfasster Zeit löschen?`)) void call("deleteTask", task.id); } });
  }
  return items;
}

export function TaskRow({
  state, task, now, actions, draggable, onDragStart, onDropOn, goFocus, showDay,
}: {
  state: AppState; task: TaskItem; now: number; actions: TaskActions; draggable?: boolean;
  onDragStart?: (e: DragEvent, id: UUID) => void; onDropOn?: (e: DragEvent, id: UUID) => void; goFocus?: () => void; showDay?: boolean;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const [showSubs, setShowSubs] = useState(false);
  const { data } = state;
  const parent = task.parentID ? data.tasks.find((t) => t.id === task.parentID) : undefined;
  const effective = resolved(task, parent);
  const customer = customerOf(data.customers, effective.customerID);
  const run = running(data.entries);
  const isRunning = run?.taskID === task.id;
  const subtasks = Plan.subtasksOf(task.id, data.tasks);
  const ids = [task.id, ...subtasks.map((s) => s.id)];
  const tracked = ids.reduce((sum, id) => sum + trackedTask(id, data.entries, now), 0);
  const openSubs = subtasks.filter((s) => !isDone(s));
  const ticket = hasTicket(effective) ? linkedTicketNumber(effective) : null;

  return (
    <>
      <div
        className={`task ${isRunning ? "running" : ""} ${isDone(task) ? "done" : ""} ${over ? "drag-over" : ""}`}
        draggable={draggable}
        onDragStart={(e) => onDragStart?.(e, task.id)}
        onDragOver={(e) => { if (onDropOn) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { setOver(false); onDropOn?.(e, task.id); }}
        onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}
        onDoubleClick={() => { void call("focus", task.id); goFocus?.(); }}
      >
        {!task.isStanding && (
          <button className="check" title={isDone(task) ? "Wieder öffnen" : "Erledigt"}
            onClick={() => call(isDone(task) ? "reopen" : "complete", task.id)}>
            {isDone(task) && <Icon name="check" size={12} />}
          </button>
        )}
        <div className="tmain">
          <div className="ttitle" title={task.title}>{parent ? <span className="faint">{parent.title} › </span> : null}{task.title}</div>
          <div className="tmeta">
            {customer && <span className="cust"><CustomerDot customer={customer} />{customer.name}</span>}
            {ticket && <span title={effective.ticketTitle ?? undefined}>#{ticket}</span>}
            {task.source === "mail" && <span>Mail</span>}
            {showDay && task.plannedDate && <span>{D.shortLabel(task.plannedDate)}</span>}
            {task.scheduledStart && !isDone(task) && <span>{new Date(task.scheduledStart).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>}
            {subtasks.length > 0 && (
              <span style={{ cursor: "pointer" }} onClick={() => setShowSubs(!showSubs)}>
                {openSubs.length}/{subtasks.length} Unteraufgaben {showSubs ? "▾" : "▸"}
              </span>
            )}
          </div>
        </div>
        <span className="ttime">{tracked > 0 || task.estimateMinutes ? `${format(tracked)}${task.estimateMinutes ? ` / ${format(task.estimateMinutes * 60_000)}` : ""}` : ""}</span>
        <div className="tactions">
          <button className="icon-btn" title="Öffnen" onClick={() => actions.open(task.id)}><Icon name="info" /></button>
          {!isDone(task) && (
            <button className={`icon-btn ${isRunning ? "accent" : ""}`} title={isRunning ? "Stoppen" : "Starten"} onClick={() => call("toggleTimer", task.id)}>
              <Icon name={isRunning ? "stop" : "play"} />
            </button>
          )}
        </div>
      </div>
      {showSubs && subtasks.length > 0 && (
        <div className="subtasks">
          {subtasks.map((sub) => {
            const subRunning = run?.taskID === sub.id;
            return (
              <div key={sub.id} className={`subtask ${subRunning ? "running" : ""}`}
                onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}>
                <button className="check" style={{ width: 15, height: 15, borderRadius: "50%", border: "1.5px solid var(--tertiary)", background: isDone(sub) ? "var(--done)" : "transparent", cursor: "pointer", padding: 0 }}
                  onClick={() => call(isDone(sub) ? "reopen" : "complete", sub.id)} title="Erledigt" />
                <span style={{ flex: 1, textDecoration: isDone(sub) ? "line-through" : undefined }}>{sub.title}</span>
                {sub.plannedDate && <span className="faint small">{D.shortLabel(sub.plannedDate)}</span>}
                <span className="faint small mono">{format(trackedTask(sub.id, data.entries, now))}</span>
                {!isDone(sub) && <button className="icon-btn" onClick={() => call("toggleTimer", sub.id)}><Icon name={subRunning ? "stop" : "play"} size={14} /></button>}
              </div>
            );
          })}
        </div>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={taskMenu(state, task, actions, goFocus)} onClose={() => setMenu(null)} />}
    </>
  );
}

/** Liste eines Tages mit Ziehen zum Sortieren. */
export function DayTaskList({ state, day, now, actions, goFocus }: { state: AppState; day: string; now: number; actions: TaskActions; goFocus?: () => void }) {
  const tasks = Plan.tasksFor(day, state.data.tasks).filter((t) => !isDone(t));
  const [dragID, setDragID] = useState<UUID | null>(null);
  const dropOn = (_e: DragEvent, targetID: UUID) => {
    if (!dragID || dragID === targetID) return;
    const ids = tasks.map((t) => t.id).filter((id) => id !== dragID);
    const index = ids.indexOf(targetID);
    ids.splice(index, 0, dragID);
    void call("reorderDay", day, ids);
    setDragID(null);
  };
  return (
    <div className="tasklist">
      {tasks.map((task) => (
        <TaskRow key={task.id} state={state} task={task} now={now} actions={actions} draggable goFocus={goFocus}
          onDragStart={(e, id) => { setDragID(id); e.dataTransfer.setData("text/plain", id); }} onDropOn={dropOn} />
      ))}
      {tasks.length === 0 && <div className="faint" style={{ padding: "10px 4px" }}>Für heute ist nichts offen.</div>}
    </div>
  );
}

export function AddTaskField({ placeholder, onAdd }: { placeholder: string; onAdd: (title: string) => void }) {
  const [text, setText] = useState("");
  return (
    <div className="addrow">
      <input className="field" value={text} placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && text.trim()) {
            onAdd(text.trim());
            setText("");
          }
        }} />
    </div>
  );
}
