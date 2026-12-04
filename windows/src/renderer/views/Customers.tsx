// Kunden: je Karte Stunden dieser Woche und im Monat, offene Aufgaben; neue Kunden anlegen.
import { useState } from "react";
import * as D from "../../core/localDate";
import { isDone, resolved } from "../../core/models";
import { format, overlap } from "../../core/timeMath";
import { customerColor } from "../../shared/settings";
import type { AppState } from "../../shared/state";
import { call } from "../api";

export function Customers({ state, now }: { state: AppState; now: number }) {
  const [name, setName] = useState("");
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
          return (
            <div key={c.id} className="card ccard">
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="dot" style={{ width: 10, height: 10, background: customerColor(c.colorIndex) }} />
                <input className="field" style={{ padding: "3px 6px", background: "transparent", border: "1px solid transparent", fontWeight: 600 }} defaultValue={c.name}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && call("updateCustomer", c.id, { name: e.target.value.trim() })} />
              </div>
              <div className="muted small">Woche <b className="mono">{format(sum(c.id, week))} h</b> · Monat <b className="mono">{format(sum(c.id, month))} h</b> · {open} offen</div>
              {c.manageEngineAccount && <div className="faint small">ManageEngine: {c.manageEngineAccount}</div>}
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
      {data.customers.length === 0 && <div className="faint">Noch keine Kunden. Tickets aus ManageEngine legen ihre Konten von selbst als Kunden an.</div>}
    </div>
  );
}
