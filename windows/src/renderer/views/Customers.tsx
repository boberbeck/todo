// Kunden: je Karte Stunden dieser Woche und im Monat, offene Aufgaben, Kundenordner mit Claude Code und Meetings; neue Kunden anlegen.
import { useEffect, useState } from "react";
import * as D from "../../core/localDate";
import { isDone, resolved } from "../../core/models";
import { format, overlap } from "../../core/timeMath";
import { customerColor } from "../../shared/settings";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { contextFromMeeting, type MeetingContext } from "../../core/meetings";

export function Customers({ state, now, onMeeting }: { state: AppState; now: number; onMeeting: (context: MeetingContext) => void }) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const tell = (promise: Promise<unknown>, text?: (r: any) => string) =>
    promise.then((r) => text && setMessage(text(r))).catch((e) => setMessage(String((e as Error).message).replace(/^Error invoking remote method '[^']+': (Error: )?/, "")));
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(id);
  }, [message]);
  const { data } = state;
  const today = D.today(now);
  const week = { start: D.startMs(D.startOfWeek(today)), end: D.startMs(D.addDays(D.startOfWeek(today), 7)) };
  const p = D.parts(today);
  const month = { start: new Date(p.year, p.month - 1, 1).getTime(), end: new Date(p.year, p.month, 1).getTime() };
  const customerOfEntry = new Map<string, string | null>();
  for (const t of data.tasks) customerOfEntry.set(t.id, resolved(t, data.tasks.find((x) => x.id === t.parentID)).customerID);
  const sum = (customerID: string, span: { start: number; end: number }) =>
    data.entries.reduce((s, e) => (e.taskID && customerOfEntry.get(e.taskID) === customerID ? s + overlap(e, span, now) : s), 0);
  return (
    <div className="customers">
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 600, flex: 1 }}>Kunden</div>
        <input className="field" style={{ maxWidth: 260 }} placeholder="Neuer Kunde ↵" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) { void call("addCustomer", name.trim()); setName(""); } }} />
      </div>
      <div className="cgrid">
        {data.customers.filter((c) => !c.isArchived).map((c) => {
          const open = data.tasks.filter((t) => t.customerID === c.id && !isDone(t)).length;
          const meetings = data.meetings.filter((m) => m.customerID === c.id && m.transcriptPath).sort((a, b) => b.start - a.start);
          const openMeetings = meetings.filter((m) => !m.processedAt);
          return (
            <div key={c.id} className="card ccard">
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="dot" style={{ width: 10, height: 10, background: customerColor(c.colorIndex) }} />
                <input className="field" style={{ padding: "3px 6px", background: "transparent", border: "1px solid transparent", fontWeight: 600 }} defaultValue={c.name}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && call("updateCustomer", c.id, { name: e.target.value.trim() })} />
              </div>
              <div className="muted small">Woche <b className="mono">{format(sum(c.id, week))} h</b> · Monat <b className="mono">{format(sum(c.id, month))} h</b> · {open} offen</div>
              {c.manageEngineAccount && <div className="faint small">ManageEngine: {c.manageEngineAccount}</div>}
              <div className="small" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                {c.folderPath ? (
                  <>
                    <span className="faint" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }} title={c.folderPath}>Ordner: {c.folderPath}</span>
                    <button className="btn small ghost" onClick={() => call("showInFolder", c.folderPath)}>Im Explorer</button>
                  </>
                ) : (
                  <button className="btn small ghost" onClick={() => tell(call("customerEnsureFolder", c.id), (p) => `Ordner angelegt: ${p}`)}>Ordner anlegen</button>
                )}
                <button className="btn small ghost" title="Anderen Ordner für diesen Kunden wählen" onClick={() => tell(call("customerChooseFolder", c.id))}>Ordner wählen …</button>
                <button className="btn small ghost" title="Claude Code im Kundenordner öffnen (legt ihn bei Bedarf an)" onClick={() => tell(call("openClaudeCode", c.id, null), (r) => r)}>Claude Code</button>
              </div>
              {meetings.length > 0 && (
                <div className="small" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span className="faint">Meetings{openMeetings.length ? ` · ${openMeetings.length} noch ohne Aufgaben` : ""}</span>
                  {meetings.slice(0, 3).map((m) => (
                    <a key={m.id} style={{ cursor: "pointer", color: m.processedAt ? "var(--secondary)" : "var(--text)" }} onClick={() => onMeeting(contextFromMeeting(m))}>
                      {D.shortLabel(D.dayOf(m.start))} · {m.title}
                    </a>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 6 }}>
                <select className="field" style={{ padding: "3px 6px", maxWidth: 120 }} value={c.colorIndex} onChange={(e) => call("updateCustomer", c.id, { colorIndex: Number(e.target.value) })}>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <option key={i} value={i}>Farbe {i + 1}</option>)}
                </select>
                <button className="btn small ghost" onClick={() => call("updateCustomer", c.id, { isArchived: true })}>Archivieren</button>
              </div>
            </div>
          );
        })}
      </div>
      {message && <div className="toast" onClick={() => setMessage(null)}>{message}</div>}
      {data.customers.length === 0 && <div className="faint">Noch keine Kunden. Tickets aus ManageEngine legen ihre Konten von selbst als Kunden an.</div>}
    </div>
  );
}
