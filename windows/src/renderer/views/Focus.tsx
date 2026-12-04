// Fokus: eine Aufgabe, große Uhr, Pomodoro, Erledigt und Nächste, dazu Musik (Spotify oder Internetradio).
import { useEffect, useRef, useState } from "react";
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

export const RADIO_STATIONS = [
  { id: "dronezone", name: "Drone Zone", detail: "Ambient ohne Takt, sehr ruhig" },
  { id: "deepspaceone", name: "Deep Space One", detail: "Tiefer Ambient, Weltraumklänge" },
  { id: "spacestation", name: "Space Station Soma", detail: "Ambient mit sanftem Takt" },
  { id: "fluid", name: "Fluid", detail: "Instrumentaler Hip-Hop, Lo-Fi" },
  { id: "synphaera", name: "Synphaera", detail: "Moderne Elektronik, Synth-Ambient" },
  { id: "cliqhop", name: "cliqhop idm", detail: "Verspielte Elektronik (IDM)" },
  { id: "defcon", name: "DEF CON Radio", detail: "Elektronik zum Konzentrieren" },
];
export const radioURL = (id: string) => `https://ice2.somafm.com/${id}-128-mp3`;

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
  const music = useMusic(state, isRunning);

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

interface MusicControl {
  playing: boolean;
  title: string | null;
  subtitle: string | null;
  problem: string | null;
  toggle(): void;
  next(): void;
}

/** Musik im Fokus: Internetradio spielt im Fenster, Spotify in der Spotify-App (gesteuert über Windows). */
function useMusic(state: AppState, timerRunning: boolean): MusicControl {
  const { settings } = state;
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const startedByTagwerk = useRef(false);
  const station = RADIO_STATIONS.find((s) => s.id === settings.radioStation) ?? RADIO_STATIONS[0];

  // Spotify: Stand alle 5 Sekunden aus der Windows-Mediensteuerung
  useEffect(() => {
    if (settings.musicSource !== "spotify") return;
    let alive = true;
    const refresh = async () => {
      const status = await call("spotifyStatus");
      if (!alive || !status) return;
      setPlaying(!!status.playing);
      setTitle(status.title);
      setSubtitle(status.artist ?? (status.running ? "Spotify" : "Spotify ist nicht offen"));
    };
    void refresh();
    const id = setInterval(refresh, 5000);
    return () => { alive = false; clearInterval(id); };
  }, [settings.musicSource]);

  useEffect(() => {
    if (settings.musicSource === "radio") {
      setTitle(station.name);
      setSubtitle("Internetradio · SomaFM");
    }
    return () => {
      audio.current?.pause();
    };
  }, [settings.musicSource, station.name]);

  const start = async () => {
    setProblem(null);
    startedByTagwerk.current = true;
    if (settings.musicSource === "radio") {
      audio.current ??= new Audio();
      audio.current.src = radioURL(station.id);
      audio.current.volume = 0.6;
      try {
        await audio.current.play();
        setPlaying(true);
      } catch (e) {
        setProblem(`Radio startet nicht: ${(e as Error).message}`);
      }
    } else if (settings.musicSource === "spotify") {
      const uri = await call("spotifyURI", settings.spotifyLink);
      const status = await call("spotifyStatus");
      if (uri && (!status?.running || !status.playing)) {
        await call("spotifyOpen", uri);
        setTimeout(() => void call("spotifyPlay"), 2500);
      } else {
        await call("spotifyPlay");
      }
      setPlaying(true);
    }
  };

  const stop = async () => {
    if (settings.musicSource === "radio") audio.current?.pause();
    else if (settings.musicSource === "spotify") await call("spotifyPause");
    setPlaying(false);
  };

  // Mit dem Timer starten und anhalten (wie auf dem Mac)
  const wasRunning = useRef(timerRunning);
  useEffect(() => {
    if (timerRunning && !wasRunning.current && settings.musicAutoPlay && settings.musicSource !== "none" && !playing) void start();
    if (!timerRunning && wasRunning.current && settings.musicPauseWithTimer && startedByTagwerk.current && playing) void stop();
    wasRunning.current = timerRunning;
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    playing, title, subtitle, problem,
    toggle: () => {
      if (settings.musicSource === "spotify" && playing) void call("spotifyPlayPause").then(() => setPlaying(false));
      else if (playing) void stop();
      else void start();
    },
    next: () => {
      if (settings.musicSource === "spotify") void call("spotifyNext");
    },
  };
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
            {source === "spotify" && <button className="icon-btn" title="Nächster Titel" onClick={music.next}><Icon name="next" /></button>}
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
