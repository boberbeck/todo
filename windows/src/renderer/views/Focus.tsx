// Fokus: eine Aufgabe, große Uhr, Pomodoro, Erledigt und Nächste, dazu Musik (Klangwelt, Internetradio, Spotify, YouTube).
import { useEffect, useState } from "react";
import * as D from "../../core/localDate";
import * as Plan from "../../core/dayPlan";
import * as P from "../../core/pomodoro";
import { isDone, linkedTicketNumber, resolved, type TaskItem } from "../../core/models";
import { format, trackedTask } from "../../core/timeMath";
import { running } from "../../core/timerLogic";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Icon, Switch } from "../components/common";
import type { TaskActions } from "../components/tasks";
import { historyKey, historyTitle, parseYouTube, SOUNDSCAPE_MODES } from "../../core/focusSources";
import { RADIO_STATIONS, SOURCE_LABEL, useMusicControl, type MusicControl, type MusicSource } from "../music";
import { YouTubePlayer } from "../youtube";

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

const TABS: MusicSource[] = ["soundscape", "radio", "spotify", "youtube"];
const TAB_NOTE: Record<MusicSource, string> = {
  soundscape: "Erzeugt von Tagwerk, offline",
  radio: "Werbefrei, überwiegend ohne Gesang",
  spotify: "Über die Spotify-App",
  youtube: "Player bleibt im Fokus sichtbar",
  none: "",
};

function ago(ms: number, now = Date.now()): string {
  const minutes = Math.round((now - ms) / 60_000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.round(hours / 24);
  return days === 1 ? "gestern" : `vor ${days} Tagen`;
}

function MusicBar({ state, music }: { state: AppState; music: MusicControl }) {
  const { settings } = state;
  const source = music.source;
  const [picking, setPicking] = useState(false);
  const [tab, setTab] = useState<MusicSource>(source === "none" ? "soundscape" : source);
  const [spotifyDraft, setSpotifyDraft] = useState(settings.spotifyLink);
  const [spotifyValid, setSpotifyValid] = useState<boolean | null>(null);
  const [youtubeDraft, setYoutubeDraft] = useState("");
  useEffect(() => {
    let alive = true;
    void call("spotifyURI", spotifyDraft).then((uri) => alive && setSpotifyValid(spotifyDraft.trim() ? !!uri : null));
    return () => { alive = false; };
  }, [spotifyDraft]);
  // Liegt ein YouTube-Link in der Zwischenablage, gleich vorschlagen
  useEffect(() => {
    if (!picking || tab !== "youtube" || youtubeDraft) return;
    void call("youtubeFromClipboard").then((text) => text && setYoutubeDraft(text));
  }, [picking, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = () => {
    setTab(source === "none" ? "soundscape" : source);
    setPicking(!picking);
  };
  const youtubeOK = !!parseYouTube(youtubeDraft);
  const playYouTube = (link: string) => {
    if (!parseYouTube(link)) return;
    music.chooseYouTube(link);
    setYoutubeDraft("");
    setPicking(false);
  };
  const showPlayer = source === "youtube" && !!music.youtube.link;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      {showPlayer && <YouTubePlayer connection={music.youtube} />}
      <div className="musicbar">
        <span className={`micon ${music.playing ? "on" : ""}`}><Icon name="music" /></span>
        <div className="mtitle" style={{ cursor: "pointer" }} title="Musik wählen" onClick={open}>
          <div>{source === "none" ? "Keine Musik" : music.title ?? SOURCE_LABEL[source]}</div>
          <div className="faint small">{source === "none" ? "Klangwelt, Internetradio, Spotify oder YouTube wählen" : music.subtitle ?? ""}</div>
        </div>
        {source !== "none" && (
          <>
            <button className="icon-btn" title={music.playing ? "Pause" : "Abspielen"} onClick={music.toggle}><Icon name={music.playing ? "pause" : "play"} /></button>
            {music.canSkip && <button className="icon-btn" title={source === "youtube" ? "Nächstes Video der Playlist" : "Nächster Titel"} onClick={music.next}><Icon name="next" /></button>}
          </>
        )}
        <button className="btn small ghost" onClick={open}>Wählen</button>
      </div>
      {music.problem && <div className="small" style={{ color: "var(--warning)", maxWidth: 520 }}>{music.problem}</div>}
      {picking && (
        <div className="card musicpicker">
          <div className="mtabs">
            {TABS.map((t) => (
              <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{SOURCE_LABEL[t]}</button>
            ))}
          </div>
          <div className="faint small">{TAB_NOTE[tab]}</div>

          {tab === "soundscape" && (
            <>
              {SOUNDSCAPE_MODES.map((m) => (
                <MusicRow key={m.id} title={m.label} subtitle={m.detail} selected={source === "soundscape" && settings.soundscapeMode === m.id}
                  onClick={() => { music.chooseSoundscape(m.id); setPicking(false); }} />
              ))}
              <div className="mopts">
                <label><Switch on={settings.soundscapeAdaptTime} onChange={(v) => call("updateSettings", { soundscapeAdaptTime: v })} /> An die Tageszeit anpassen</label>
                <label><Switch on={settings.soundscapeAdaptActivity} onChange={(v) => call("updateSettings", { soundscapeAdaptActivity: v })} /> Beim Tippen lebendiger</label>
              </div>
              <div className="faint small">Passt sich an: gerade {music.mood.description}</div>
            </>
          )}

          {tab === "radio" && RADIO_STATIONS.map((s) => (
            <MusicRow key={s.id} title={s.name} subtitle={s.detail} selected={source === "radio" && settings.radioStation === s.id}
              onClick={() => { music.chooseRadio(s.id); setPicking(false); }} />
          ))}

          {tab === "spotify" && (
            <>
              <div style={{ display: "flex", gap: 8 }}>
                <input className="field" value={spotifyDraft} placeholder="Spotify-Link einfügen" onChange={(e) => setSpotifyDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && spotifyValid) { music.chooseSpotify(spotifyDraft); setPicking(false); } }} />
                <button className="btn" disabled={!spotifyValid} onClick={() => { music.chooseSpotify(spotifyDraft); setPicking(false); }}>Abspielen</button>
              </div>
              <div className="faint small">
                {spotifyValid === false ? "Das ist kein Spotify-Link für eine Playlist, ein Album oder einen Podcast." :
                  "In Spotify bei einer Playlist, einem Album oder Podcast „Teilen › Link kopieren“, hier einfügen. Gespielt wird in der Spotify-App; Tagwerk steuert Wiedergabe, Pause und nächsten Titel über Windows."}
              </div>
            </>
          )}

          {tab === "youtube" && (
            <>
              <div style={{ display: "flex", gap: 8 }}>
                <input className="field" value={youtubeDraft} placeholder="YouTube-Link einfügen" onChange={(e) => setYoutubeDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && playYouTube(youtubeDraft)} />
                <button className="btn" disabled={!youtubeOK} onClick={() => playYouTube(youtubeDraft)}>Abspielen</button>
              </div>
              {youtubeDraft.trim() && !youtubeOK && <div className="small" style={{ color: "var(--warning)" }}>Das ist kein Link zu einem YouTube-Video oder einer Playlist.</div>}
              {settings.youtubeHistory.length > 0 && (
                <>
                  <div className="faint small" style={{ marginTop: 4 }}>Zuletzt gespielt</div>
                  {settings.youtubeHistory.map((entry) => {
                    const current = source === "youtube" && historyKey(entry.link) === historyKey(settings.youtubeLink);
                    return (
                      <MusicRow key={entry.link + entry.lastPlayed} title={historyTitle(entry)} subtitle={ago(entry.lastPlayed)}
                        selected={current} onClick={() => playYouTube(entry.link)}
                        onRemove={() => call("updateSettings", { youtubeHistory: settings.youtubeHistory.filter((e) => e !== entry) })} />
                    );
                  })}
                </>
              )}
              <div className="faint small">Video, Livestream oder Playlist. YouTube verlangt einen sichtbaren Player: er steht hier im Fokus und hält an, wenn du den Fokus verlässt.</div>
            </>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            {source !== "none" && <button className="btn small ghost" onClick={() => { music.chooseNone(); setPicking(false); }}>Keine Musik</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Eine Zeile in der Musikauswahl: Titel, Zusatz, Haken wenn gewählt, optional Entfernen. */
function MusicRow({ title, subtitle, selected, onClick, onRemove }: { title: string; subtitle?: string; selected: boolean; onClick: () => void; onRemove?: () => void }) {
  return (
    <div className={`mrow ${selected ? "selected" : ""}`} onClick={onClick}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="ellipsis">{title}</div>
        {subtitle && <div className="faint small ellipsis">{subtitle}</div>}
      </div>
      {selected && <span style={{ color: "var(--accent)" }}><Icon name="check" size={14} /></span>}
      {onRemove && (
        <button className="icon-btn mremove" title="Aus dem Verlauf entfernen" onClick={(e) => { e.stopPropagation(); onRemove(); }}><Icon name="x" size={12} /></button>
      )}
    </div>
  );
}
