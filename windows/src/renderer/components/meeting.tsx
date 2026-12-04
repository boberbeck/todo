// Meeting-Fenster (wie auf dem Mac): Kunde, Kundenordner, Transkript (hineinziehen, wählen oder einfügen), Aufgaben
// daraus, „Als Zeit erfassen“ und „Mit Claude Code öffnen“.
import { useEffect, useState, type DragEvent } from "react";
import { meetingFor, type MeetingContext } from "../../core/meetings";
import { isDone, type UUID } from "../../core/models";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Dialog, Icon } from "./common";
import { isLogged } from "./events";

const clock = (ms: number) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const timeText = (c: MeetingContext) =>
  `${new Date(c.start).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${clock(c.start)}–${clock(c.end)}`;
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

export function MeetingDialog({ state, context, onClose, onOpenTask }: { state: AppState; context: MeetingContext; onClose: () => void; onOpenTask: (id: UUID) => void }) {
  const meeting = meetingFor(context, state.data.meetings);
  const [customerID, setCustomerID] = useState<UUID | null>(meeting?.customerID ?? null);
  const [loaded, setLoaded] = useState(!!meeting);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [busy, setBusy] = useState(false);
  const customer = state.data.customers.find((c) => c.id === customerID);
  const event = context.eventID ? state.events.find((e) => e.id === context.eventID) : undefined;
  const fromMeeting = meeting ? state.data.tasks.filter((t) => t.meetingID === meeting.id).sort((a, b) => a.createdAt - b.createdAt) : [];

  useEffect(() => {
    if (meeting) return;
    void call("meetingSuggestedCustomer", context).then((id) => { setCustomerID(id ?? null); setLoaded(true); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const show = (text: string, error = false) => setMessage({ text, error });
  const run = async (work: () => Promise<unknown>, done?: (result: any) => string | null) => {
    setBusy(true);
    try {
      const result = await work();
      const text = done?.(result);
      if (text) show(text);
    } catch (e) {
      show(String((e as Error).message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), true);
    } finally {
      setBusy(false);
    }
  };
  const stored = (file: string | null) => (file ? `Transkript abgelegt: ${baseName(file)}` : null);

  const chooseCustomer = (id: UUID | null) => {
    setCustomerID(id);
    // Kunde gleich merken, wenn das Meeting schon existiert (beim ersten Transkript sonst ohnehin)
    if (loaded && meeting) void call("meetingSave", context, id);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropping(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      void run(async () => call("meetingStoreBytes", context, customerID, file.name, new Uint8Array(await file.arrayBuffer())), stored);
      return;
    }
    const text = e.dataTransfer.getData("text/plain");
    if (text.trim()) void run(() => call("meetingStoreText", context, customerID, text), stored);
  };

  return (
    <Dialog title="Meeting" onClose={onClose} width={640}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 600 }}>{context.title}</div>
          <div className="muted">{timeText(context)}</div>
        </div>

        <div className="grid2">
          <span className="lbl">Kunde</span>
          <select className="field" style={{ maxWidth: 300 }} value={customerID ?? ""} onChange={(e) => chooseCustomer(e.target.value || null)}>
            <option value="">Ohne Kunde</option>
            {state.data.customers.filter((c) => !c.isArchived || c.id === customerID).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {customer && (
            <>
              <span className="lbl">Ordner</span>
              <div style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
                {customer.folderPath ? (
                  <>
                    <span className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", direction: "rtl", textAlign: "left" }} title={customer.folderPath}>{customer.folderPath}</span>
                    <button className="btn small ghost" onClick={() => call("showInFolder", customer.folderPath)}>Im Explorer</button>
                  </>
                ) : (
                  <>
                    <span className="faint small">Noch kein Ordner für {customer.name}</span>
                    <button className="btn small" onClick={() => run(() => call("customerEnsureFolder", customer.id), (p) => `Ordner angelegt: ${p}`)}>Ordner anlegen</button>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div onDragOver={(e) => { e.preventDefault(); setDropping(true); }} onDragLeave={() => setDropping(false)} onDrop={onDrop}
          style={{ padding: 14, borderRadius: 10, border: `1px ${meeting?.transcriptPath ? "solid" : "dashed"} ${dropping ? "var(--accent)" : "var(--border-strong)"}`,
            background: dropping ? "var(--accent-soft, rgba(240,160,80,0.12))" : "rgba(239,233,222,0.03)", display: "flex", flexDirection: "column", gap: 10 }}>
          {meeting?.transcriptPath ? (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ color: "var(--accent)" }}><Icon name="doc" size={16} /></span>
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{baseName(meeting.transcriptPath)}</span>
                <button className="btn small ghost" onClick={() => call("showInFolder", meeting.transcriptPath)}>Im Explorer</button>
              </div>
              <div className="faint small">Zum Ersetzen ein anderes Transkript hierher ziehen.</div>
            </>
          ) : (
            <div style={{ textAlign: "center", padding: "10px 0" }}>
              <div style={{ fontWeight: 600 }}>Transkript hierher ziehen</div>
              <div className="faint small">Aus Teams als .vtt oder .docx, oder Text</div>
            </div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn small" disabled={busy} onClick={() => run(() => call("meetingChooseFile", context, customerID), stored)}>Datei wählen …</button>
            <button className="btn small" disabled={busy} title="Transkript, das du kopiert hast, als Datei ablegen"
              onClick={() => run(() => call("meetingStoreClipboard", context, customerID), stored)}>Text aus der Zwischenablage</button>
          </div>
        </div>

        {meeting && (
          <div>
            <div style={{ display: "flex", alignItems: "center", marginBottom: 6 }}>
              <span style={{ flex: 1, fontWeight: 600 }}>Aufgaben aus dem Meeting</span>
              {fromMeeting.length === 0 && !meeting.processedAt && meeting.transcriptPath && (
                <button className="btn small ghost" onClick={() => call("meetingProcessed", context)}>Ohne Aufgaben erledigt</button>
              )}
            </div>
            {fromMeeting.length === 0 ? (
              <div className="faint small">
                {meeting.processedAt ? "Erledigt, ohne Aufgaben für dich." : "Noch keine. „Mit Claude Code öffnen“ lässt Claude welche vorschlagen und hier anlegen."}
              </div>
            ) : fromMeeting.map((t) => (
              <div key={t.id} className="subtask" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: isDone(t) ? "var(--done)" : "var(--tertiary)" }}><Icon name={isDone(t) ? "check" : "circle"} size={14} /></span>
                <span style={{ flex: 1 }}>{t.title}</span>
                <button className="btn small ghost" onClick={() => { onClose(); onOpenTask(t.id); }}>Öffnen</button>
              </div>
            ))}
          </div>
        )}

        {message && <div className="small" style={{ color: message.error ? "var(--warning)" : "var(--secondary)" }}>{message.text}</div>}
      </div>

      <div className="dialog-actions">
        {event && (isLogged(state, event) ? (
          <span className="small" style={{ color: "var(--done)" }}>Als Zeit erfasst</span>
        ) : event.end <= Date.now() ? (
          <button className="btn small ghost" title="Den Termin als erledigte Zeit übernehmen, mit diesem Kunden"
            onClick={() => { void call("logEvent", event.id, undefined, customerID); show("Als Zeit erfasst."); }}>Als Zeit erfassen</button>
        ) : null)}
        <span className="spacer" />
        <button className="btn" onClick={onClose}>Fertig</button>
        <button className="btn primary" disabled={!meeting?.transcriptPath || busy}
          title={customer ? `Öffnet Claude Code im Ordner von ${customer.name}; die Bitte zum Meeting steht schon da` : "Öffnet Claude Code; die Bitte zum Meeting steht schon da"}
          onClick={() => run(async () => {
            const saved = await call("meetingSave", context, customerID);
            return call("openClaudeCode", customerID, saved?.id ?? null);
          }, (text) => text)}>
          Mit Claude Code öffnen
        </button>
      </div>
    </Dialog>
  );
}
