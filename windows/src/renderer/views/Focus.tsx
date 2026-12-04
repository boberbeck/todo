// Fokus: eine Aufgabe, große Uhr, Pomodoro, Erledigt und Nächste, dazu Musik (Spotify oder Internetradio).
import { useEffect, useState } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import * as P from "../../core/pomodoro";
import { isDone, linkedTicketNumber, resolved, type TaskItem } from "../../core/models";
import { format, trackedTask } from "../../core/timeMath";
import { running } from "../../core/timerLogic";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Icon } from "../components/common";
import type { TaskActions } from "../components/tasks";
import { RADIO_STATIONS, useMusicControl, type MusicControl } from "../music";

function focusTask(state: AppState): TaskItem | undefined {
  const { data } = state;
  const focused = data.tasks.find((t) => t.id === state.focusedTaskID);
  if (focused && !isDone(focused)) return focused;
  const run = running(data.entries);
  return data.tasks.find((t) => t.id === run?.taskID) ?? Plan.tasksFor(D.today(), data.tasks).find((t) => !isDone(t));
}

export function Focus({ state, now, actions }: { state: AppState; now: number; actions: TaskActions }) {
  const { data, settings } = state;
  const task = focusTask(state);
  const run = running(data.entries);
  const isRunning = !!task && run?.taskID === task.id;
  const onBreak = data.breaks.find((b) => b.end === null);
  const pomodoro = state.pomodoro;
  const ps = P.pomodoroSettings({ workMinutes: settings.pomodoroWork, shortBreakMinutes: settings.pomodoroShortBreak, longBreakMinutes: settings.pomodoroLongBreak, roundsUntilLongBreak: settings.pomodoroRounds });
  const [switching, setSwitching] = useState(false);
  const music = useMusicControl();

  if (!task) {
    return (
      <div className="focus">
        <div className="ftitle muted">Für heute ist nichts offen.</div>
        <button className="btn" onClick={() => actions.logTime(null)}>Zeit nachtragen</button>
      </div>
    );
  }
  const parent = task.parentID ? data.tasks.find((t) => t.id === task.parentID) : undefined;
  const effective = resolved(task, parent);
  const ids = [task.id, ...Plan.subtasksOf(task.id, data.tasks).map((s) => s.id)];
  const tracked = ids.reduce((s, id) => s + trackedTask(id, data.entries, now), 0);
  const inBreak = pomodoro && P.isBreak(pomodoro.phase);
  const remaining = pomodoro ? P.remaining(pomodoro, ps, now) : 0;
  const progress = pomodoro ? P.progress(pomodoro, ps, now) : 0;
  const candidates = [...Plan.tasksFor(D.today(), data.tasks).filter((t) => !isDone(t) && t.id !== task.id), ...Plan.standing(data.tasks)];

  return (
    <div className="focus">
      <div className="fsub">{parent ? `${parent.title} › ` : ""}{linkedTicketNumber(effective) ? `Ticket #${linkedTicketNumber(effective)}` : ""}</div>
      <div className="ftitle">{task.title}</div>
      {settings.pomodoroEnabled && pomodoro && pomodoro.phase !== "ready" ? (
        <div style={{ position: "relative" }}>
          <svg className="ring" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="54" fill="none" stroke="rgba(239,233,222,0.08)" strokeWidth="6" />
            <circle cx="60" cy="60" r="54" fill="none" stroke={inBreak ? "var(--done)" : "var(--accent)"} strokeWidth="6" strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 54}`} strokeDashoffset={`${2 * Math.PI * 54 * (1 - progress)}`} transform="rotate(-90 60 60)" />
          </svg>
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", alignContent: "center", gap: 4 }}>
            <div className="mono" style={{ fontSize: 54, fontWeight: 300 }}>{P.clock(remaining)}</div>
            <div className="muted small">{inBreak ? (pomodoro.phase === "longBreak" ? "Lange Pause" : "Pause") : `Pomodoro ${P.round(pomodoro, ps)} von ${ps.roundsUntilLongBreak}`}</div>
          </div>
        </div>
      ) : (
        <div className={`fclock ${isRunning ? "running" : ""} ${onBreak ? "break" : ""}`}>
          {onBreak ? format(now - onBreak.start, true) : format(tracked, true)}
        </div>
      )}
      <div className="fsub">
        {onBreak ? "Mittagspause" : `${format(tracked)} h erfasst${task.estimateMinutes ? ` von ${format(task.estimateMinutes * 60_000)} h` : ""}`}
        {settings.pomodoroEnabled && state.pomodorosToday > 0 ? ` · ${state.pomodorosToday} Pomodoro${state.pomodorosToday > 1 ? "s" : ""} heute` : ""}
      </div>
      <div className="factions">
        {pomodoro?.phase === "ready" ? (
          <button className="btn primary" onClick={() => call("continuePomodoro")}><Icon name="play" size={14} /> Weiter</button>
        ) : inBreak ? (
          <button className="btn" onClick={() => call("skipPomodoroBreak")}>Pause überspringen</button>
        ) : onBreak ? (
          <button className="btn primary" onClick={() => call("endBreak", true)}><Icon name="play" size={14} /> Weiterarbeiten</button>
        ) : (
          <button className={`btn ${isRunning ? "" : "primary"}`} onClick={() => call("toggleTimer", task.id)}>
            <Icon name={isRunning ? "stop" : "play"} size={14} /> {isRunning ? "Stoppen" : "Starten"}
          </button>
        )}
        {!task.isStanding && <button className="btn" onClick={() => call("complete", task.id)}><Icon name="check" size={14} /> Erledigt</button>}
        <button className="btn" onClick={() => call("focusNext")}><Icon name="next" size={14} /> Nächste</button>
        {isRunning && <button className="btn ghost" onClick={() => setSwitching(!switching)}>Falsche Aufgabe?</button>}
        {!isRunning && !onBreak && <button className="btn ghost" onClick={() => actions.logTime(task.id)}>Vergessen zu starten?</button>}
        <button className="btn ghost" onClick={() => actions.open(task.id)}>Aufgabe öffnen</button>
        <button className="btn ghost" onClick={() => call("updateSettings", { pomodoroEnabled: !settings.pomodoroEnabled })}>
          Pomodoro {settings.pomodoroEnabled ? "aus" : "an"}
        </button>
        {pomodoro && <button className="btn ghost" onClick={() => call("endPomodoro")}>Pomodoro beenden</button>}
      </div>
      {switching && (
        <div className="card" style={{ padding: 10, width: 480, textAlign: "left" }}>
          <div className="muted small" style={{ marginBottom: 6 }}>Die Zeit seit dem Start wandert mit zur richtigen Aufgabe:</div>
          {candidates.map((t) => (
            <div key={t.id} className="subtask" style={{ cursor: "pointer" }} onClick={() => { void call("switchTask", t.id); setSwitching(false); }}>{t.title}</div>
          ))}
        </div>
      )}
      <MusicBar state={state} music={music} />
    </div>
  );
}

function MusicBar({ state, music }: { state: AppState; music: MusicControl }) {
  const [picking, setPicking] = useState(false);
  const [link, setLink] = useState(state.settings.spotifyLink);
  const [valid, setValid] = useState<boolean | null>(null);
  const source = state.settings.musicSource;
  useEffect(() => {
    let alive = true;
    void call("spotifyURI", link).then((uri) => alive && setValid(link.trim() ? !!uri : null));
    return () => { alive = false; };
  }, [link]);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      <div className="musicbar">
        <Icon name="music" />
        <div className="mtitle">
          <div>{source === "none" ? "Keine Musik" : music.title ?? (source === "spotify" ? "Spotify" : "Internetradio")}</div>
          <div className="faint small">{source === "none" ? "Spotify oder Internetradio wählen" : music.subtitle ?? ""}</div>
        </div>
        {source !== "none" && (
          <>
            <button className="icon-btn" title={music.playing ? "Pause" : "Abspielen"} onClick={music.toggle}><Icon name={music.playing ? "pause" : "play"} /></button>
            {music.canSkip && <button className="icon-btn" title="Nächster Titel" onClick={music.next}><Icon name="next" /></button>}
          </>
        )}
        <button className="btn small ghost" onClick={() => setPicking(!picking)}>Wählen</button>
      </div>
      {music.problem && <div className="small" style={{ color: "var(--warning)" }}>{music.problem}</div>}
      {picking && (
        <div className="card" style={{ padding: 14, width: 520, textAlign: "left", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {(["spotify", "radio", "none"] as const).map((s) => (
              <button key={s} className={`btn small ${source === s ? "primary" : ""}`} onClick={() => call("updateSettings", { musicSource: s })}>
                {s === "spotify" ? "Spotify" : s === "radio" ? "Internetradio" : "Keine Musik"}
              </button>
            ))}
          </div>
          {source === "spotify" && (
            <>
              <div style={{ display: "flex", gap: 8 }}>
                <input className="field" value={link} placeholder="https://open.spotify.com/playlist/…" onChange={(e) => setLink(e.target.value)} />
                <button className="btn" disabled={!valid} onClick={() => { void call("updateSettings", { spotifyLink: link.trim() }); setPicking(false); }}>Übernehmen</button>
              </div>
              <div className="faint small">
                {valid === false ? "Das ist kein Spotify-Link für eine Playlist, ein Album oder einen Podcast." :
                  "In Spotify „Teilen › Link kopieren“, hier einfügen. Tagwerk öffnet die Playlist in der Spotify-App und steuert Wiedergabe, Pause und nächsten Titel über Windows; der laufende Titel steht hier."}
              </div>
            </>
          )}
          {source === "radio" && RADIO_STATIONS.map((s) => (
            <div key={s.id} className="subtask" style={{ cursor: "pointer", color: state.settings.radioStation === s.id ? "var(--text)" : undefined }}
              onClick={() => { void call("updateSettings", { radioStation: s.id }); setPicking(false); }}>
              <span style={{ flex: 1 }}>{s.name}</span><span className="faint small">{s.detail}</span>
              {state.settings.radioStation === s.id && <Icon name="check" size={14} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
