// Dialoge: Aufgabe öffnen, Ticket zuordnen, Zeit nachtragen, Eintrag bearbeiten.
import { useEffect, useState } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import { KNOWN_WORKLOG_TYPES, type Ticket } from "../../core/manageEngine";
import { isDone, linkedTicketNumber, resolved, type TimeEntry, type UUID } from "../../core/models";
import { format } from "../../core/timeMath";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Dialog, Icon } from "./common";
import type { MeetingContext } from "../../core/meetings";

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const toInputDate = (ms: number) => D.dayOf(ms);
const toInputTime = (ms: number) => timeOf(ms);
function fromInputs(day: string, time: string): number {
  const [h, m] = time.split(":").map((v) => Number.parseInt(v, 10));
  return D.at(day, (h || 0) * 60 + (m || 0));
}

export function TaskDetail({ state, id, onClose, onTicket, onLogTime, onMeeting }: { state: AppState; id: UUID; onClose: () => void; onTicket: (id: UUID) => void; onLogTime: (id: UUID) => void; onMeeting: (context: MeetingContext) => void }) {
  const task = state.data.tasks.find((t) => t.id === id);
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [work, setWork] = useState(task?.workDescription ?? "");
  const [newSub, setNewSub] = useState("");
  const [editing, setEditing] = useState<TimeEntry | null>(null);
  useEffect(() => {
    setTitle(task?.title ?? "");
    setNotes(task?.notes ?? "");
    setWork(task?.workDescription ?? "");
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!task) return null;
  const parent = task.parentID ? state.data.tasks.find((t) => t.id === task.parentID) : undefined;
  const effective = resolved(task, parent);
  const subtasks = Plan.subtasksOf(task.id, state.data.tasks);
  const entries = state.data.entries.filter((e) => e.taskID === task.id).sort((a, b) => b.start - a.start);
  const save = (patch: Record<string, unknown>) => call("updateTask", task.id, patch);
  const ticket = linkedTicketNumber(effective);
  const meeting = task.meetingID ? state.data.meetings.find((m) => m.id === task.meetingID) : undefined;

  return (
    <Dialog title={parent ? `Unteraufgabe von „${parent.title}“` : "Aufgabe"} onClose={() => { void save({ title, notes, workDescription: work }); onClose(); }} width={720}>
      <div className="grid2">
        <span className="lbl">Titel</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => save({ title })} />
        {!task.isStanding && (
          <>
            <span className="lbl">Geplant</span>
            <div style={{ display: "flex", gap: 8 }}>
              <input className="field" type="date" value={task.plannedDate ?? ""} onChange={(e) => call("plan", task.id, e.target.value || null)} style={{ maxWidth: 180 }} />
              <button className="btn small" onClick={() => call("plan", task.id, D.today())}>Heute</button>
              <button className="btn small" onClick={() => call("plan", task.id, D.addDays(D.today(), 1))}>Morgen</button>
              <button className="btn small ghost" onClick={() => call("plan", task.id, null)}>{task.parentID ? "Mit der Aufgabe" : "Eingang"}</button>
            </div>
          </>
        )}
        <span className="lbl">Schätzung</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="field" type="number" min={0} step={15} style={{ maxWidth: 100 }} value={task.estimateMinutes ?? ""}
            onChange={(e) => save({ estimateMinutes: e.target.value ? Number(e.target.value) : null })} />
          <span className="muted">Minuten</span>
        </div>
        <span className="lbl">Kunde</span>
        <select className="field" style={{ maxWidth: 320 }} value={task.customerID ?? ""} onChange={(e) => save({ customerID: e.target.value || null })}>
          <option value="">{parent && effective.customerID ? "wie die Aufgabe darüber" : "Kein Kunde"}</option>
          {state.data.customers.filter((c) => !c.isArchived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {state.data.longGoals.some((g) => !g.isDone) && (
          <>
            <span className="lbl">Ziel</span>
            <select className="field" style={{ maxWidth: 320 }} value={task.longGoalID ?? ""} onChange={(e) => save({ longGoalID: e.target.value || null })}>
              <option value="">{parent && effective.longGoalID ? "wie die Aufgabe darüber" : "Kein Ziel"}</option>
              {state.data.longGoals.filter((g) => !g.isDone || g.id === task.longGoalID).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </>
        )}
        <span className="lbl">Ticket</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span>{ticket ? `#${ticket}${effective.ticketTitle ? ` · ${effective.ticketTitle}` : ""}` : <span className="faint">keins</span>}</span>
          {task.source !== "ticket" && <button className="btn small" onClick={() => onTicket(task.id)}><Icon name="ticket" size={14} /> {ticket ? "Ändern" : "Zuordnen"}</button>}
          {task.externalURL && <button className="btn small ghost" onClick={() => call("openExternal", task.externalURL)}>In ManageEngine öffnen</button>}
          {task.source === "mail" && task.externalID && /^[0-9A-F]+$/i.test(task.externalID) && <button className="btn small ghost" onClick={() => call("openMail", task.externalID)}>Mail in Outlook öffnen</button>}
        </div>
        {ticket && (
          <>
            <span className="lbl">Work Log Type</span>
            <select className="field" style={{ maxWidth: 320 }} value={task.worklogType ?? ""} onChange={(e) => save({ worklogType: e.target.value || null })}>
              <option value="">Standard ({state.settings.defaultWorklogType})</option>
              {KNOWN_WORKLOG_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <span className="lbl">Bearbeitung</span>
            <textarea className="field" value={work} placeholder="Was wurde gemacht? Geht als Text in den Worklog." onChange={(e) => setWork(e.target.value)} onBlur={() => save({ workDescription: work })} />
          </>
        )}
        {(meeting || (task.source === "calendar" && task.externalID)) && (
          <>
            <span className="lbl">Meeting</span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span>{meeting ? `${meeting.title} · ${D.shortLabel(D.dayOf(meeting.start))}` : "Termin aus dem Kalender"}</span>
              <button className="btn small" onClick={async () => {
                void save({ title, notes, workDescription: work });
                const context = await call("meetingContextForTask", task.id);
                if (context) onMeeting(context);
              }}><Icon name="people" size={14} /> {meeting?.transcriptPath ? "Meeting öffnen" : "Transkript ablegen"}</button>
            </div>
          </>
        )}
        <span className="lbl" style={{ alignSelf: "start", paddingTop: 8 }}>Notizen</span>
        <textarea className="field" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => save({ notes })} style={{ minHeight: 90 }} />
      </div>

      {!task.parentID && !task.isStanding && (
        <>
          <div className="section-title">Unteraufgaben</div>
          {subtasks.map((sub) => (
            <div key={sub.id} className="subtask" style={{ paddingLeft: 0 }}>
              <input type="checkbox" checked={isDone(sub)} onChange={() => call(isDone(sub) ? "reopen" : "complete", sub.id)} />
              <input className="field" style={{ padding: "4px 8px" }} defaultValue={sub.title} onBlur={(e) => e.target.value !== sub.title && call("updateTask", sub.id, { title: e.target.value })} />
              <button className="icon-btn" title="Timer" onClick={() => call("toggleTimer", sub.id)}><Icon name="play" size={14} /></button>
              <button className="icon-btn" title="Löschen" onClick={() => call("deleteTask", sub.id)}><Icon name="x" size={14} /></button>
            </div>
          ))}
          <input className="field" value={newSub} placeholder="Neue Unteraufgabe, ↵" onChange={(e) => setNewSub(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && newSub.trim()) { void call("addTask", newSub.trim(), { parentID: task.id }); setNewSub(""); } }} />
        </>
      )}

      <div className="section-title" style={{ display: "flex", alignItems: "center" }}>
        <span style={{ flex: 1 }}>Zeiteinträge ({format(entries.reduce((s, e) => s + ((e.end ?? Date.now()) - e.start), 0))} h)</span>
        <button className="btn small" onClick={() => onLogTime(task.id)}>Zeit nachtragen …</button>
      </div>
      {entries.slice(0, 30).map((e) => (
        <div key={e.id} style={{ display: "flex", gap: 10, padding: "5px 0", borderBottom: "1px solid var(--border)", alignItems: "center" }}>
          <span className="mono" style={{ width: 110 }}>{D.shortLabel(D.dayOf(e.start))}</span>
          <span className="mono" style={{ flex: 1 }}>{timeOf(e.start)}–{e.end ? timeOf(e.end) : "läuft"}</span>
          <span className="mono muted">{format((e.end ?? Date.now()) - e.start)}</span>
          {e.end && <button className="btn small ghost" onClick={() => setEditing(e)}>Bearbeiten</button>}
        </div>
      ))}
      {entries.length === 0 && <div className="faint small">Noch keine Zeit erfasst.</div>}

      <div className="dialog-actions">
        {!task.isStanding && <button className="btn danger ghost" onClick={() => { if (confirm("Aufgabe samt erfasster Zeit löschen?")) { void call("deleteTask", task.id); onClose(); } }}>Löschen</button>}
        <span className="spacer" />
        <button className="btn primary" onClick={() => { void save({ title, notes, workDescription: work }); onClose(); }}>Fertig</button>
      </div>
      {editing && <EntryEditor entry={editing} onClose={() => setEditing(null)} />}
    </Dialog>
  );
}

export function EntryEditor({ entry, onClose }: { entry: TimeEntry; onClose: () => void }) {
  const [day, setDay] = useState(toInputDate(entry.start));
  const [start, setStart] = useState(toInputTime(entry.start));
  const [end, setEnd] = useState(entry.end ? toInputTime(entry.end) : "");
  const startMs = fromInputs(day, start);
  let endMs = end ? fromInputs(day, end) : null;
  if (endMs !== null && endMs <= startMs) endMs += 86_400_000;
  return (
    <Dialog title="Zeit bearbeiten" onClose={onClose} width={460}>
      <div className="grid2">
        <span className="lbl">Tag</span>
        <input className="field" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <span className="lbl">Von – bis</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <input className="field" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <div className="dialog-actions">
        <button className="btn danger ghost" onClick={() => { void call("deleteEntry", entry.id); onClose(); }}>Löschen</button>
        <span className="spacer" />
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn primary" onClick={() => { void call("updateEntry", entry.id, { start: startMs, end: endMs }); onClose(); }}>Sichern</button>
      </div>
    </Dialog>
  );
}

/** „Zeit nachtragen“: für eine Aufgabe oder als neue erledigte Aufgabe; oder Timer rückwirkend starten. */
export function LogTimeDialog({ state, taskID, onClose, initialStart, initialEnd }: { state: AppState; taskID: UUID | null; onClose: () => void; initialStart?: number; initialEnd?: number }) {
  const now = Date.now();
  const lastEnd = state.data.entries.filter((e) => e.end && D.dayOf(e.end) === D.today() && e.end <= now).map((e) => e.end!).sort((a, b) => b - a)[0];
  const suggestedStart = initialStart ?? (lastEnd && now - lastEnd <= 4 * 3600_000 && now - lastEnd >= 5 * 60_000 ? lastEnd : now - 30 * 60_000);
  const [day, setDay] = useState(D.dayOf(suggestedStart));
  const [start, setStart] = useState(toInputTime(suggestedStart));
  const [end, setEnd] = useState(toInputTime(initialEnd ?? now));
  const [target, setTarget] = useState<string>(taskID ?? "");
  const [title, setTitle] = useState("");
  const [customer, setCustomer] = useState("");
  const startMs = fromInputs(day, start);
  const endMs = fromInputs(day, end);
  const candidates = [...Plan.tasksFor(D.today(), state.data.tasks).filter((t) => !isDone(t)), ...Plan.standing(state.data.tasks)];
  if (taskID && !candidates.some((t) => t.id === taskID)) {
    const t = state.data.tasks.find((x) => x.id === taskID);
    if (t) candidates.unshift(t);
  }
  const valid = endMs > startMs && (target || title.trim());
  return (
    <Dialog title="Zeit nachtragen" onClose={onClose} width={560}>
      <div className="grid2">
        <span className="lbl">Aufgabe</span>
        <select className="field" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Neue Aufgabe …</option>
          {candidates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        {!target && (
          <>
            <span className="lbl">Titel</span>
            <input className="field" value={title} placeholder="z. B. Telefonat Müller" onChange={(e) => setTitle(e.target.value)} />
            <span className="lbl">Kunde</span>
            <select className="field" value={customer} onChange={(e) => setCustomer(e.target.value)}>
              <option value="">Kein Kunde</option>
              {state.data.customers.filter((c) => !c.isArchived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </>
        )}
        <span className="lbl">Tag</span>
        <input className="field" type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ maxWidth: 180 }} />
        <span className="lbl">Von – bis</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="field" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <input className="field" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          <span className="muted mono">{endMs > startMs ? format(endMs - startMs) : "–"}</span>
        </div>
      </div>
      <p className="faint small">Vergessen zu starten? „Läuft seit …“ startet den Timer rückwirkend ab der Von-Zeit, ohne sich mit erfasster Zeit zu überschneiden.</p>
      <div className="dialog-actions">
        {target && day === D.today() && (
          <button className="btn" onClick={() => { void call("startTimerSince", target, startMs); onClose(); }}>Läuft seit {start}</button>
        )}
        <span className="spacer" />
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn primary" disabled={!valid} onClick={() => {
          if (target) void call("addEntry", target, startMs, endMs, "");
          else void call("addEntryWithNewTask", title.trim(), startMs, endMs, customer || null);
          onClose();
        }}>Eintragen</button>
      </div>
    </Dialog>
  );
}

/** Ticket zuordnen: Nummer eintippen oder in ManageEngine suchen. */
export function TicketDialog({ state, taskID, onClose }: { state: AppState; taskID: UUID; onClose: () => void }) {
  const task = state.data.tasks.find((t) => t.id === taskID);
  const [query, setQuery] = useState(task?.ticketNumber ?? "");
  const [results, setResults] = useState<Ticket[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const known = state.data.tasks.filter((t) => t.source === "ticket" && !isDone(t)).slice(0, 30);
  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    const result = await call("findTickets", query.trim());
    setBusy(false);
    setResults(result?.tickets ?? []);
    setMessage(result?.tickets?.length ? null : `Nichts gefunden. ${(result?.attempts ?? []).join(" · ")}`);
  };
  if (!task) return null;
  return (
    <Dialog title={`Ticket für „${task.title}“`} onClose={onClose} width={620}>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="field" autoFocus value={query} placeholder="Ticketnummer oder Betreff" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
        <button className="btn" disabled={!state.meReady || busy} onClick={search}>{busy ? "Sucht …" : "In ManageEngine suchen"}</button>
        <button className="btn primary" disabled={!/^#?\d+$/.test(query.trim())} onClick={() => { void call("assignTicket", taskID, { number: query.trim(), key: null, subject: null }); onClose(); }}>Nummer übernehmen</button>
      </div>
      {message && <p className="faint small">{message}</p>}
      {results.map((t) => (
        <div key={t.key} className="subtask" style={{ cursor: "pointer" }} onClick={() => { void call("assignTicket", taskID, { number: t.number, key: t.key, subject: t.subject }); onClose(); }}>
          <span className="mono">#{t.number}</span><span style={{ flex: 1 }}>{t.subject}</span><span className="faint small">{t.statusName}</span>
        </div>
      ))}
      {!results.length && known.length > 0 && (
        <>
          <div className="section-title">Deine Tickets</div>
          {known.map((t) => (
            <div key={t.id} className="subtask" style={{ cursor: "pointer" }} onClick={() => { void call("assignTicket", taskID, { number: t.externalID ?? "", key: t.externalKey, subject: t.title }); onClose(); }}>
              <span className="mono">#{t.externalID}</span><span style={{ flex: 1 }}>{t.title}</span>
            </div>
          ))}
        </>
      )}
      <div className="dialog-actions">
        {task.ticketNumber && <button className="btn ghost" onClick={() => { void call("assignTicket", taskID, null); onClose(); }}>Zuordnung lösen</button>}
        <span className="spacer" />
        <button className="btn" onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}

/** Krank oder Urlaub eintragen, auch mehrere Tage (nur Arbeitstage). */
export function AbsenceDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<"sick" | "vacation">("sick");
  const [from, setFrom] = useState(D.today());
  const [through, setThrough] = useState(D.today());
  const [half, setHalf] = useState(false);
  const [note, setNote] = useState("");
  return (
    <Dialog title="Krank / Urlaub" onClose={onClose} width={480}>
      <div className="grid2">
        <span className="lbl">Art</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button className={`btn small ${kind === "sick" ? "primary" : ""}`} onClick={() => setKind("sick")}>Krank</button>
          <button className={`btn small ${kind === "vacation" ? "primary" : ""}`} onClick={() => setKind("vacation")}>Urlaub</button>
        </div>
        <span className="lbl">Von – bis</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field" type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > through) setThrough(e.target.value); }} />
          <input className="field" type="date" value={through} onChange={(e) => setThrough(e.target.value)} />
        </div>
        {from === through && (
          <>
            <span className="lbl">Halber Tag</span>
            <input type="checkbox" checked={half} onChange={(e) => setHalf(e.target.checked)} style={{ justifySelf: "start" }} />
          </>
        )}
        <span className="lbl">Notiz</span>
        <input className="field" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p className="faint small">Nur Arbeitstage zählen. Offene Aufgaben dieser Tage rücken auf den nächsten Arbeitstag, das Wochenziel wird kleiner.</p>
      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn primary" onClick={() => { void call("addAbsence", kind, from, through, half, note); onClose(); }}>Eintragen</button>
      </div>
    </Dialog>
  );
}
