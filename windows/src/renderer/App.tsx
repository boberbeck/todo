// Aufbau des Fensters: oben die Leiste mit Start, Fokus, Tag abschließen, Kunden, Einstellungen und dem Timer.
import { useEffect, useState } from "react";
import { format } from "../core/timeMath";
import { running } from "../core/timerLogic";
import type { UUID } from "../core/models";
import { bridge, call, useAppState, useNow } from "./api";
import { chime } from "./chime";
import { MusicProvider } from "./music";
import { Dialog, Icon } from "./components/common";
import { CommandBar } from "./components/CommandBar";
import { LogTimeDialog, TaskDetail, TicketDialog } from "./components/dialogs";
import { MeetingDialog } from "./components/meeting";
import type { MeetingContext } from "../core/meetings";
import type { TaskActions } from "./components/tasks";
import { Calendar } from "./views/Calendar";
import { Capture } from "./views/Capture";
import { Customers } from "./views/Customers";
import { DayClose } from "./views/DayClose";
import { Focus } from "./views/Focus";
import { Planning } from "./views/Planning";
import { Review } from "./views/Review";
import { Settings } from "./views/Settings";
import { Start } from "./views/Start";
import { Week } from "./views/Week";

const NAV: { route: string; label: string }[] = [
  { route: "/", label: "Start" },
  { route: "/week", label: "Plan" },
  { route: "/calendar", label: "Kalender" },
  { route: "/focus", label: "Fokus" },
  { route: "/customers", label: "Kunden" },
  { route: "/review", label: "Rückblick" },
  { route: "/close", label: "Tag abschließen" },
  { route: "/settings", label: "Einstellungen" },
];

function useRoute(): [string, (r: string) => void] {
  const read = () => window.location.hash.replace(/^#/, "") || "/";
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onHash = () => setRoute(read());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return [route, (r: string) => { window.location.hash = r; }];
}

export function App() {
  const state = useAppState();
  const now = useNow();
  const [route, go] = useRoute();
  const [detail, setDetail] = useState<UUID | null>(null);
  const [ticket, setTicket] = useState<UUID | null>(null);
  const [commandBar, setCommandBar] = useState(false);
  const [meeting, setMeeting] = useState<MeetingContext | null>(null);
  const [logTime, setLogTime] = useState<{ taskID: UUID | null; start?: number; end?: number } | null>(null);
  const volume = state?.settings.pomodoroVolume ?? 0.8;

  useEffect(() => bridge.onNavigate((r) => (r === "/logtime" ? setLogTime({ taskID: null }) : go(r))), []); // eslint-disable-line react-hooks/exhaustive-deps
  // Beim ersten Öffnen am Tag: Tag planen
  const planningDue = !!state && state.settings.planningOnLaunch && state.settings.lastPlannedDay !== new Date().toLocaleDateString("sv-SE");
  useEffect(() => {
    if (planningDue && route === "/") go("/planning");
  }, [planningDue]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => bridge.onChime((kind) => chime(kind, volume)), [volume]);
  useEffect(() => {
    if (!state?.toast) return;
    const id = setTimeout(() => call("dismissToast"), 4000);
    return () => clearTimeout(id);
  }, [state?.toast?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "k") { e.preventDefault(); setCommandBar(true); }
      if (e.ctrlKey && e.key === "1") go("/");
      if (e.ctrlKey && e.key === "2") go("/week");
      if (e.ctrlKey && e.key === "3") go("/calendar");
      if (e.ctrlKey && e.key === "4") go("/focus");
      if (e.ctrlKey && e.key === "5") go("/customers");
      if (e.ctrlKey && e.key === "6") go("/review");
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "t") setLogTime({ taskID: null });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (route === "/capture") return <Capture />;
  if (!state) return <div className="app" style={{ display: "grid", placeItems: "center" }}><span className="muted">Lädt …</span></div>;

  const actions: TaskActions = {
    open: (id) => setDetail(id),
    assignTicket: (id) => setTicket(id),
    logTime: (id) => setLogTime({ taskID: id }),
    openMeeting: (context) => setMeeting(context),
  };
  const run = running(state.data.entries);
  const runTask = run ? state.data.tasks.find((t) => t.id === run.taskID) : undefined;
  const onBreak = state.data.breaks.find((b) => b.end === null);
  const base = "/" + route.split("/")[1];

  return (
    <MusicProvider state={state} onNeedPlayer={() => go("/focus")}>
    <div className="app">
      <div className="topbar">
        <div className="brand"><span style={{ color: "var(--accent)" }}><Icon name="sun" size={20} /></span>Tagwerk</div>
        <div className="nav">
          {NAV.map((n) => <button key={n.route} className={base === n.route || (n.route === "/" && route === "/") ? "active" : ""} onClick={() => go(n.route)}>{n.label}</button>)}
        </div>
        <span className="spacer" />
        <button className="btn small ghost" title="Befehlszeile (Strg+K)" onClick={() => setCommandBar(true)}>Strg+K</button>
        {onBreak ? (
          <div className="timerpill break">
            <Icon name="cup" size={15} /><span className="title">Mittagspause</span>
            <span className="time">{format(now - onBreak.start, true)}</span>
            <button className="btn small" onClick={() => call("endBreak", true)}>Weiter</button>
          </div>
        ) : run ? (
          <div className="timerpill" onContextMenu={(e) => { e.preventDefault(); go("/focus"); }}>
            <span className="title" title={runTask?.title}>{runTask?.title ?? "Läuft"}</span>
            <span className="time">{format(now - run.start, true)}</span>
            <button className="icon-btn" title="Mittagspause" onClick={() => call("startBreak")}><Icon name="cup" size={15} /></button>
            <button className="icon-btn accent" title="Stoppen" onClick={() => call("stopTimer")}><Icon name="stop" size={15} /></button>
          </div>
        ) : (
          <button className="btn small ghost" onClick={() => call("toggleTimerForFocus")}><Icon name="play" size={13} /> Fokus-Aufgabe starten</button>
        )}
      </div>
      <div className="main">
        {base === "/" && <Start state={state} now={now} actions={actions} go={go} />}
        {base === "/week" && <Week state={state} now={now} actions={actions} />}
        {base === "/calendar" && <Calendar state={state} now={now} onOpen={actions.open} onLogTime={(start, end) => setLogTime({ taskID: null, start, end })} onMeeting={actions.openMeeting} />}
        {base === "/review" && <Review state={state} now={now} />}
        {base === "/planning" && <Planning state={state} now={now} go={go} />}
        {base === "/focus" && <Focus state={state} now={now} actions={actions} />}
        {base === "/close" && <DayClose state={state} now={now} initialDay={route.split("/")[2]} onOpen={actions.open} />}
        {base === "/customers" && <Customers state={state} now={now} onMeeting={actions.openMeeting} />}
        {base === "/settings" && <Settings state={state} />}
      </div>
      {detail && <TaskDetail state={state} id={detail} onClose={() => setDetail(null)} onTicket={(id) => setTicket(id)} onLogTime={(id) => setLogTime({ taskID: id })}
        onMeeting={(context) => { setDetail(null); setMeeting(context); }} />}
      {meeting && <MeetingDialog state={state} context={meeting} onClose={() => setMeeting(null)} onOpenTask={(id) => setDetail(id)} />}
      {ticket && <TicketDialog state={state} taskID={ticket} onClose={() => setTicket(null)} />}
      {logTime && <LogTimeDialog state={state} taskID={logTime.taskID} initialStart={logTime.start} initialEnd={logTime.end} onClose={() => setLogTime(null)} />}
      {state.idlePrompt && (
        <Dialog title="Du warst weg" onClose={() => call("resolveIdle", "keep")} width={480}>
          <p>Seit {new Date(state.idlePrompt.since).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} kam keine Eingabe ({state.idlePrompt.minutes} Minuten). Der Timer lief weiter.</p>
          <div className="dialog-actions">
            <button className="btn" onClick={() => call("resolveIdle", "discard")}>Zeit abziehen</button>
            {state.idlePrompt.minutes >= 20 && <button className="btn" onClick={() => call("resolveIdle", "break")}>Als Mittagspause eintragen</button>}
            <button className="btn primary" onClick={() => call("resolveIdle", "keep")}>Zeit behalten</button>
          </div>
        </Dialog>
      )}
      {commandBar && <CommandBar state={state} onClose={() => setCommandBar(false)} go={go} />}
      {state.update?.available && !state.settings.updateAutoInstall && !state.update.installing && (
        <div className="toast" style={{ display: "flex", gap: 10, alignItems: "center" }}>
          Neue Fassung von Tagwerk ({state.update.available.commit})
          <button className="btn small primary" onClick={() => call("installUpdate")}>Jetzt aktualisieren</button>
        </div>
      )}
      {state.toast && <div className="toast">{state.toast.text}</div>}
    </div>
    </MusicProvider>
  );
}
