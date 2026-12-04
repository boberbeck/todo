// Tag abschließen: Zeiten je Aufgabe prüfen, Worklogs an ManageEngine senden, Liste für SAP kopieren.
import { useEffect, useState } from "react";
import * as B from "../../core/booking";
import * as D from "../../core/localDate";
import { linkedTicketNumber, type UUID } from "../../core/models";
import { formatMinutes } from "../../core/timeMath";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { CustomerDot, customerOf, Icon } from "../components/common";
import { dayLabel } from "./Start";

export function DayClose({ state, now, initialDay, onOpen }: { state: AppState; now: number; initialDay?: string; onOpen: (id: UUID) => void }) {
  const today = D.today(now);
  const [day, setDay] = useState(initialDay ?? today);
  const [overrides, setOverrides] = useState<Record<UUID, number>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [reflection, setReflection] = useState(state.settings.reflections[day] ?? "");
  useEffect(() => { if (initialDay) setDay(initialDay); }, [initialDay]);
  useEffect(() => {
    setOverrides({});
    setMessage(null);
    setReflection(state.settings.reflections[day] ?? "");
  }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const rules = { roundingStep: state.settings.roundingStep, roundingMode: state.settings.roundingMode };
  const lines = B.lines(day, state.data.tasks, state.data.entries, state.data.bookings, rules, now);
  const total = lines.reduce((s, l) => s + (overrides[l.id] ?? l.minutes), 0);
  const worklogs = lines.filter((l) => l.targets.length > 0).length;
  const others = state.openCloseDays.filter((d) => d.day !== day);
  const isOpenDay = day < today && state.openCloseDays.some((d) => d.day === day);
  const pause = state.data.breaks.filter((b) => D.dayOf(b.start) === day).reduce((s, b) => s + ((b.end ?? now) - b.start), 0);

  return (
    <div className="close">
      <div className="close-head">
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 600 }}>Tag abschließen</div>
          <div className="muted">{lines.length} Aufgaben · {formatMinutes(total)} h · gerundet auf {rules.roundingStep} Minuten{pause > 0 ? ` · ${formatMinutes(pause / 60_000)} h Mittagspause, nicht gebucht` : ""}</div>
          {others.length > 0 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8 }}>
              <span className="small" style={{ color: "var(--warning)" }}>Worklogs offen:</span>
              {others.slice(0, 5).map((d) => <button key={d.day} className="btn small" onClick={() => setDay(d.day)}>{dayLabel(d.day, today)} ({d.openLines})</button>)}
            </div>
          )}
        </div>
        <button className="icon-btn" title="Vortag" onClick={() => setDay(D.addDays(day, -1))}><Icon name="chevL" /></button>
        <div style={{ minWidth: 120, textAlign: "center", paddingTop: 5, fontWeight: 500 }}>{D.shortLabel(day)}</div>
        <button className="icon-btn" title="Nächster Tag" disabled={day >= today} onClick={() => setDay(D.addDays(day, 1))}><Icon name="chevR" /></button>
      </div>
      <div className="close-list">
        {lines.length === 0 && <div className="faint" style={{ padding: 30, textAlign: "center" }}>An diesem Tag wurde keine Zeit erfasst.</div>}
        {lines.map((line) => {
          const customer = customerOf(state.data.customers, line.task.customerID);
          const status = B.lineStatus(line, "manageEngine");
          const booking = line.bookings.manageEngine;
          const ticket = linkedTicketNumber(line.task);
          const minutes = overrides[line.id] ?? line.minutes;
          return (
            <div key={line.id} className="cline">
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <div className="ctitle">
                  <CustomerDot customer={customer} />
                  <span style={{ cursor: "pointer" }} onClick={() => onOpen(line.task.id)}>{B.displayTitle(line)}</span>
                  <button className="icon-btn" style={{ width: 24, height: 24 }} title="Titel kopieren (für SAP)" onClick={() => call("copy", B.displayTitle(line))}>⧉</button>
                </div>
                <div className="small faint">
                  {customer?.name ?? "ohne Kunde"}{ticket ? ` · Ticket #${ticket}` : ""}{line.parts.length > 1 ? ` · ${line.parts.length} Teile in einem Worklog` : ""}
                </div>
                {line.targets.length > 0 && (
                  <textarea className="field" style={{ minHeight: 44 }} defaultValue={line.task.workDescription} placeholder="Beschreibung der Bearbeitung (geht in den Worklog)"
                    onBlur={(e) => e.target.value !== line.task.workDescription && call("updateTask", line.task.id, { workDescription: e.target.value })} />
                )}
                {B.openIssues(line).map((issue) => <div key={issue} className="small" style={{ color: "var(--warning)" }}>{B.ISSUE_MESSAGE[issue]}</div>)}
                {booking?.lastError && status === "failed" && <div className="small" style={{ color: "var(--danger)" }}>{booking.lastError}</div>}
              </div>
              <div className="minutes">
                <input className="field mono" type="number" min={0} step={state.settings.roundingStep} value={minutes}
                  onChange={(e) => setOverrides({ ...overrides, [line.id]: Math.max(0, Number(e.target.value) || 0) })} />
                <span className="muted small">min</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
                {line.targets.length === 0 ? <span className="status none">ohne Ticket</span> : (
                  <>
                    <span className={`status ${status ?? "none"}`}>{status ? statusLabel(status) : "noch nicht gesendet"}</span>
                    {status === "skipped"
                      ? <button className="btn small ghost" onClick={() => call("unskipLine", day, line.id)}>Doch senden</button>
                      : status !== "confirmed" && <button className="btn small ghost" onClick={() => call("skipLine", day, line.id, minutes)}>ohne Worklog</button>}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="close-foot">
        <textarea className="field" style={{ minHeight: 40 }} value={reflection} placeholder="Rückschau: Was lief gut, was bleibt für morgen?"
          onChange={(e) => setReflection(e.target.value)} onBlur={() => call("setReflection", day, reflection)} />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {message && <span className="muted small">{message}</span>}
          <span className="spacer" />
          {isOpenDay && (
            <button className="btn ghost" onClick={async () => {
              const count = await call("skipOpenWorklogs", day);
              setMessage(`${count} Aufgabe${count === 1 ? "" : "n"} ohne Worklog abgeschlossen.`);
            }}>Rest ohne Worklog</button>
          )}
          <button className="btn" disabled={!lines.length} onClick={async () => {
            const text = B.dayListText(lines, overrides, (id) => customerOf(state.data.customers, id)?.name ?? null);
            await call("copy", text);
            setMessage("Liste kopiert: Aufgabe, Kunde, Ticket, Stunden und Beschreibung, passt so in Excel.");
          }}>Liste kopieren</button>
          {worklogs > 0 && (
            <button className="btn primary" disabled={state.isSendingBookings} onClick={async () => setMessage(await call("bookDay", day, overrides))}>
              {state.isSendingBookings ? "Wird gesendet …" : "Worklogs senden"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function statusLabel(status: string): string {
  return { pending: "vorbereitet", failed: "fehlgeschlagen", confirmed: "gebucht", skipped: "ohne Worklog" }[status] ?? status;
}
