// Einstellungen: Allgemein, Fokus & Pomodoro, ManageEngine, Outlook, Claude, Stream Deck, Daten (Mac-Daten übernehmen), Protokoll.
import { useEffect, useState } from "react";
import { AUTH_LABEL, KNOWN_WORKLOG_TYPES, type AuthKind, type Technician } from "../../core/manageEngine";
import { formatMinutes } from "../../core/timeMath";
import type { Settings as S } from "../../shared/settings";
import type { AppState } from "../../shared/state";
import { call } from "../api";
import { Switch } from "../components/common";
import { SOUNDSCAPE_MODES } from "../../core/focusSources";
import { RADIO_STATIONS } from "../music";

const TABS = ["Allgemein", "Fokus", "ManageEngine", "Outlook", "Claude", "Stream Deck", "Daten", "Protokoll"] as const;
type Tab = (typeof TABS)[number];

const minutesToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const timeToMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export function Settings({ state }: { state: AppState }) {
  const [tab, setTab] = useState<Tab>("Allgemein");
  const s = state.settings;
  const set = (patch: Partial<S>) => call("updateSettings", patch);
  return (
    <div className="settings">
      <div className="settings-nav">
        {TABS.map((t) => <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t}</button>)}
        <span className="spacer" />
        <div className="faint small" style={{ padding: "0 12px" }}>Tagwerk {state.version} für Windows</div>
      </div>
      <div className="settings-body">
        {tab === "Allgemein" && <General s={s} set={set} state={state} />}
        {tab === "Fokus" && <FocusSettings s={s} set={set} />}
        {tab === "ManageEngine" && <ManageEngine state={state} set={set} />}
        {tab === "Outlook" && <OutlookSettings state={state} set={set} />}
        {tab === "Claude" && <ClaudeSettings state={state} />}
        {tab === "Stream Deck" && <StreamDeckSettings state={state} set={set} />}
        {tab === "Daten" && <Data state={state} />}
        {tab === "Protokoll" && <Log />}
      </div>
    </div>
  );
}

function General({ s, set, state }: { s: S; set: (p: Partial<S>) => void; state: AppState }) {
  const [autoStart, setAutoStart] = useState(false);
  useEffect(() => { void call("autoStart").then((v) => setAutoStart(!!v)); }, []);
  return (
    <>
      <h3>Arbeitstag</h3>
      <div className="form">
        <span className="lbl">Arbeitszeit</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="field" type="time" style={{ maxWidth: 130 }} value={minutesToTime(s.workdayStart)} onChange={(e) => set({ workdayStart: timeToMinutes(e.target.value) })} />
          bis
          <input className="field" type="time" style={{ maxWidth: 130 }} value={minutesToTime(s.workdayEnd)} onChange={(e) => set({ workdayEnd: timeToMinutes(e.target.value) })} />
        </div>
        <span className="lbl">Tagesziel Fokuszeit</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="field" type="number" min={30} max={720} step={15} style={{ maxWidth: 110 }} value={s.focusGoalMinutes} onChange={(e) => set({ focusGoalMinutes: Number(e.target.value) || 360 })} />
          <span className="muted">Minuten ({formatMinutes(s.focusGoalMinutes)} h)</span>
        </div>
        <span className="lbl">Runden im Tagesabschluss</span>
        <div style={{ display: "flex", gap: 8 }}>
          <select className="field" style={{ maxWidth: 140 }} value={s.roundingStep} onChange={(e) => set({ roundingStep: Number(e.target.value) })}>
            {[5, 6, 10, 15, 30].map((v) => <option key={v} value={v}>{v} Minuten</option>)}
          </select>
          <select className="field" style={{ maxWidth: 200 }} value={s.roundingMode} onChange={(e) => set({ roundingMode: e.target.value as S["roundingMode"] })}>
            <option value="nearest">kaufmännisch</option>
            <option value="up">immer aufrunden</option>
          </select>
        </div>
        <span className="lbl">Morgens „Tag planen“ zeigen</span>
        <Switch on={s.planningOnLaunch} onChange={(v) => set({ planningOnLaunch: v })} />
        <span className="lbl">Leerlauf nachfragen nach</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="field" type="number" min={3} max={60} style={{ maxWidth: 90 }} value={s.idleMinutes} onChange={(e) => set({ idleMinutes: Number(e.target.value) || 10 })} />
          <span className="muted">Minuten ohne Eingabe bei laufendem Timer</span>
        </div>
      </div>
      <h3>Windows</h3>
      <div className="form">
        <span className="lbl">Schnell erfassen</span>
        <input className="field" style={{ maxWidth: 240 }} value={s.quickCaptureShortcut} onChange={(e) => set({ quickCaptureShortcut: e.target.value })} />
        <span className="lbl">Schließen lässt Tagwerk im Infobereich</span>
        <Switch on={s.closeToTray} onChange={(v) => set({ closeToTray: v })} />
        <span className="lbl">Mit Windows starten</span>
        <Switch on={autoStart} onChange={(v) => { setAutoStart(v); void call("setAutoStart", v); }} />
      </div>
      <Updates state={state} s={s} set={set} />
      <p className="note">Das Kürzel öffnet von überall ein kleines Fenster für neue Aufgaben, z. B. „Control+Alt+Space“. Im Infobereich der Taskleiste (unten rechts) zeigt Tagwerk die laufende Zeit; ein Klick öffnet das Fenster, ein Rechtsklick das Menü mit Stoppen, Mittagspause und anderen Aufgaben.</p>
    </>
  );
}

function FocusSettings({ s, set }: { s: S; set: (p: Partial<S>) => void }) {
  return (
    <>
      <h3>Pomodoro</h3>
      <div className="form">
        <span className="lbl">Pomodoro mit jedem Timer</span>
        <Switch on={s.pomodoroEnabled} onChange={(v) => set({ pomodoroEnabled: v })} />
        <span className="lbl">Arbeiten</span>
        <input className="field" type="number" min={5} max={90} step={5} style={{ maxWidth: 100 }} value={s.pomodoroWork} onChange={(e) => set({ pomodoroWork: Number(e.target.value) || 25 })} />
        <span className="lbl">Kurze Pause</span>
        <input className="field" type="number" min={1} max={30} style={{ maxWidth: 100 }} value={s.pomodoroShortBreak} onChange={(e) => set({ pomodoroShortBreak: Number(e.target.value) || 5 })} />
        <span className="lbl">Lange Pause</span>
        <input className="field" type="number" min={5} max={60} step={5} style={{ maxWidth: 100 }} value={s.pomodoroLongBreak} onChange={(e) => set({ pomodoroLongBreak: Number(e.target.value) || 15 })} />
        <span className="lbl">Lange Pause nach</span>
        <input className="field" type="number" min={2} max={8} style={{ maxWidth: 100 }} value={s.pomodoroRounds} onChange={(e) => set({ pomodoroRounds: Number(e.target.value) || 4 })} />
        <span className="lbl">Nach der Pause von selbst weiter</span>
        <Switch on={s.pomodoroAutoContinue} onChange={(v) => set({ pomodoroAutoContinue: v })} />
        <span className="lbl">Lautstärke des Gongs</span>
        <input type="range" min={0} max={1} step={0.05} value={s.pomodoroVolume} onChange={(e) => set({ pomodoroVolume: Number(e.target.value) })} style={{ maxWidth: 220 }} />
      </div>
      <h3>Musik im Fokus</h3>
      <div className="form">
        <span className="lbl">Quelle</span>
        <select className="field" style={{ maxWidth: 220 }} value={s.musicSource} onChange={(e) => set({ musicSource: e.target.value as S["musicSource"] })}>
          <option value="none">Keine Musik</option>
          <option value="soundscape">Klangwelt</option>
          <option value="radio">Internetradio</option>
          <option value="spotify">Spotify</option>
          <option value="youtube">YouTube</option>
        </select>
        {s.musicSource === "soundscape" && (
          <>
            <span className="lbl">Stimmung</span>
            <select className="field" style={{ maxWidth: 360 }} value={s.soundscapeMode} onChange={(e) => set({ soundscapeMode: e.target.value as S["soundscapeMode"] })}>
              {SOUNDSCAPE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.detail}</option>)}
            </select>
            <span className="lbl">An die Tageszeit anpassen</span>
            <Switch on={s.soundscapeAdaptTime} onChange={(v) => set({ soundscapeAdaptTime: v })} />
            <span className="lbl">Beim Tippen lebendiger</span>
            <Switch on={s.soundscapeAdaptActivity} onChange={(v) => set({ soundscapeAdaptActivity: v })} />
          </>
        )}
        {s.musicSource === "youtube" && (
          <>
            <span className="lbl">YouTube-Link</span>
            <input className="field" placeholder="https://www.youtube.com/watch?v=…" value={s.youtubeLink} onChange={(e) => set({ youtubeLink: e.target.value })} />
          </>
        )}
        {s.musicSource === "spotify" && (
          <>
            <span className="lbl">Spotify-Link</span>
            <input className="field" placeholder="https://open.spotify.com/playlist/…" value={s.spotifyLink} onChange={(e) => set({ spotifyLink: e.target.value })} />
          </>
        )}
        {s.musicSource === "radio" && (
          <>
            <span className="lbl">Sender</span>
            <select className="field" style={{ maxWidth: 360 }} value={s.radioStation} onChange={(e) => set({ radioStation: e.target.value })}>
              {RADIO_STATIONS.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.detail}</option>)}
            </select>
          </>
        )}
        <span className="lbl">Mit dem Timer abspielen</span>
        <Switch on={s.musicAutoPlay} onChange={(v) => set({ musicAutoPlay: v })} />
        <span className="lbl">Mit dem Timer anhalten</span>
        <Switch on={s.musicPauseWithTimer} onChange={(v) => set({ musicPauseWithTimer: v })} />
      </div>
      <p className="note">
        Spotify: In der Spotify-App bei einer Playlist, einem Album oder Podcast „Teilen › Link kopieren“ und hier einfügen. Tagwerk öffnet ihn in der Spotify-App
        und steuert Wiedergabe, Pause und nächsten Titel über die Windows-Mediensteuerung; der laufende Titel steht im Fokus. Spielte Spotify gerade etwas anderes,
        öffnet Tagwerk die Playlist; falls Spotify dann noch den alten Titel spielt, einmal in Spotify auf die Playlist ▶ klicken. Internetradio: werbefreie Sender
        von SomaFM, überwiegend ohne Gesang. Klangwelt: erzeugt Tagwerk selbst, offline und endlos; morgens heller, abends tiefer und langsamer, beim Tippen
        etwas lebendiger. YouTube: Video, Livestream oder Playlist im offiziellen Player; YouTube verlangt, dass er zu sehen ist, deshalb spielt er im Fokus.
      </p>
    </>
  );
}

function ManageEngine({ state, set }: { state: AppState; set: (p: Partial<S>) => void }) {
  const s = state.settings;
  const [token, setToken] = useState("");
  const [check, setCheck] = useState<{ ok: boolean; message: string; technicians: Technician[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<Technician[] | null>(null);
  return (
    <>
      <h3>Zugang</h3>
      <div className="form">
        <span className="lbl">Adresse</span>
        <input className="field" placeholder="https://helpdesk.firma.de" value={s.meBaseURL} onChange={(e) => set({ meBaseURL: e.target.value })} />
        <span className="lbl">Anmeldung</span>
        <select className="field" style={{ maxWidth: 300 }} value={s.meAuthKind} onChange={(e) => set({ meAuthKind: e.target.value as AuthKind })}>
          {(Object.keys(AUTH_LABEL) as AuthKind[]).map((k) => <option key={k} value={k}>{AUTH_LABEL[k]}</option>)}
        </select>
        <span className="lbl">API-Schlüssel</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field" type="password" placeholder={state.hasMEToken ? "gespeichert (zum Ändern neu eingeben)" : "aus ServiceDesk Plus › Profil › API-Schlüssel"} value={token} onChange={(e) => setToken(e.target.value)} />
          <button className="btn" disabled={!token.trim()} onClick={() => { void call("setMEToken", token); setToken(""); }}>Sichern</button>
          {state.hasMEToken && <button className="btn ghost" onClick={() => call("setMEToken", "")}>Entfernen</button>}
        </div>
        <span className="lbl">Techniker-ID</span>
        <input className="field mono" style={{ maxWidth: 160 }} placeholder="z. B. 1234" value={s.meTechnicianID} onChange={(e) => set({ meTechnicianID: e.target.value })} />
        <span className="lbl">Techniker suchen</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field" placeholder="Name, Login oder Mail" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn" disabled={!state.hasMEToken || !search.trim()} onClick={async () => {
            const result = await call("searchTechnicians", search);
            setFound(result?.technicians ?? []);
            if (result?.error) setCheck({ ok: false, message: result.error, technicians: [] });
          }}>Suchen</button>
        </div>
      </div>
      {found && (
        <div style={{ margin: "8px 0 0 236px" }}>
          {found.length === 0 && <div className="faint small">Kein Techniker gefunden.</div>}
          {found.map((t) => (
            <div key={t.id} className="subtask" style={{ cursor: "pointer" }} onClick={() => { set({ meTechnicianID: t.id }); setFound(null); }}>
              <span className="mono">{t.id}</span><span style={{ flex: 1 }}>{t.name}</span><span className="faint small">{t.email}</span>
            </div>
          ))}
        </div>
      )}
      <p className="note">Der API-Schlüssel liegt verschlüsselt auf diesem Rechner (Windows-Datenschutz) und geht nur an deine ManageEngine-Adresse. Die Techniker-ID ist eine Zahl, nicht der Anmeldename.</p>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
        <button className="btn" disabled={busy || !s.meBaseURL || !state.hasMEToken} onClick={async () => { setBusy(true); setCheck(await call("testManageEngine")); setBusy(false); }}>
          {busy ? "Prüft …" : "Verbindung testen"}
        </button>
        <button className="btn" disabled={!state.meReady || state.isSyncingTickets} onClick={() => call("importTickets")}>
          {state.isSyncingTickets ? "Lädt …" : "Tickets jetzt abrufen"}
        </button>
        {check && <span className="small" style={{ color: check.ok ? "var(--done)" : "var(--danger)" }}>{check.message}</span>}
      </div>
      {check?.technicians.length ? (
        <div style={{ marginTop: 8 }}>
          {check.technicians.map((t) => (
            <div key={t.id} className="subtask" style={{ cursor: "pointer" }} onClick={() => set({ meTechnicianID: t.id })}>
              <span className="mono">{t.id}</span><span style={{ flex: 1 }}>{t.name}</span><span className="faint small">als Techniker-ID übernehmen</span>
            </div>
          ))}
        </div>
      ) : null}
      {state.ticketSyncDetail && <p className="note">{state.ticketSyncDetail}</p>}
      <h3>Tickets und Worklogs</h3>
      <div className="form">
        <span className="lbl">Neue Tickets alle 5 Minuten abrufen</span>
        <Switch on={s.meAutoFetch} onChange={(v) => set({ meAutoFetch: v })} />
        <span className="lbl">Work Log Type (Standard)</span>
        <select className="field" style={{ maxWidth: 360 }} value={s.defaultWorklogType} onChange={(e) => set({ defaultWorklogType: e.target.value })}>
          {KNOWN_WORKLOG_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <span className="lbl">An nicht gesendete Worklogs erinnern</span>
        <Switch on={s.remindOpenWorklogs} onChange={(v) => set({ remindOpenWorklogs: v, ...(v ? { ignoredOpenDays: [] } : {}) })} />
      </div>
      <p className="note">Die Erinnerung steht auf Start, wenn an einem der letzten 14 Tage Zeit auf Tickets nicht gesendet wurde. „Ignorieren“ blendet sie für diese Tage aus; Einschalten hier holt ignorierte Tage zurück.</p>
    </>
  );
}

function ClaudeSettings({ state }: { state: AppState }) {
  const [message, setMessage] = useState<string | null>(null);
  const [base, setBase] = useState("");
  useEffect(() => { void call("customerFoldersBase").then((v) => setBase(v ?? "")); }, [state.settings.customerFoldersBase]);
  const [snippet, setSnippet] = useState("");
  const [command, setCommand] = useState("");
  const [file, setFile] = useState("");
  useEffect(() => {
    void call("claudeSnippet").then((v) => setSnippet(v ?? ""));
    void call("claudeCodeCommand").then((v) => setCommand(v ?? ""));
    void call("claudeConfigFile").then((v) => setFile(v ?? ""));
  }, []);
  return (
    <>
      <h3>Claude Desktop</h3>
      <p className="note" style={{ marginTop: 0 }}>
        Mit der Anbindung kann Claude deine Aufgaben, Timer und Zeiten lesen und ändern (MCP), z. B. „Leg mir für morgen ‚Angebot schreiben 1h‘ an“ oder
        „Was steht im Tagesabschluss?“. Gebucht wird weiter nur in Tagwerk.
      </p>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button className="btn primary" onClick={async () => { const r = await call("claudeInstall"); setMessage(r?.message ?? null); }}>
          {state.claudeConfigured ? "Neu eintragen" : "Bei Claude Desktop eintragen"}
        </button>
        <span className="small" style={{ color: state.claudeConfigured ? "var(--done)" : "var(--tertiary)" }}>{state.claudeConfigured ? "Eingetragen" : "Noch nicht eingetragen"}</span>
      </div>
      {message && <p className="note">{message}</p>}
      <p className="note">Datei: {file}</p>
      <h3>Von Hand</h3>
      <div className="codebox">{snippet}</div>
      <button className="btn small" style={{ marginTop: 6 }} onClick={() => call("copy", snippet)}>Eintrag kopieren</button>
      <h3>Claude Code</h3>
      <div className="codebox">{command}</div>
      <button className="btn small" style={{ marginTop: 6 }} onClick={() => call("copy", command)}>Befehl kopieren</button>
      <h3>Kundenordner und Meetings</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <span className="mono small" style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{base}</span>
        <button className="btn small" onClick={() => call("chooseCustomerFoldersBase")}>Ändern …</button>
        <button className="btn small ghost" onClick={() => call("showInFolder", base)}>Im Explorer</button>
      </div>
      <p className="note">
        Hier legt Tagwerk je Kunde einen Ordner an (mit „Meetings“ und einer CLAUDE.md, die Claude Code sagt, wie es mit Tagwerk arbeitet).
        Ein Klick auf einen Termin öffnet das Meeting: Transkript aus Teams (.vtt oder .docx) hineinziehen, es landet im Kundenordner.
        „Mit Claude Code öffnen“ startet Claude Code dort, die Bitte steht schon da: Claude liest das Transkript, schlägt Aufgaben vor und legt sie nach deinem Okay an.
        Auf der Kunden-Seite lässt sich auch ein vorhandener Ordner wählen.
      </p>
    </>
  );
}

function Data({ state }: { state: AppState }) {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <>
      <h3>Mac-Daten übernehmen</h3>
      <p className="note" style={{ marginTop: 0 }}>
        Auf dem Mac liegt die Datenbank unter <b>~/Library/Application Support/Tagwerk/tagwerk.sqlite</b> (im Finder: Gehe zu › Gehe zum Ordner …).
        Tagwerk auf dem Mac vorher beenden, die Datei auf diesen Rechner kopieren (USB-Stick, OneDrive, Mail an dich) und hier auswählen.
        Danach sind alle Aufgaben, Kunden, Zeiten und Buchungen vom Mac hier; ab dann laufen beide getrennt. Die bisherigen Daten dieses Rechners werden vorher gesichert.
      </p>
      <button className="btn primary" onClick={async () => {
        const file = await call("chooseDatabase");
        if (!file) return;
        if (!confirm("Die Daten dieses Rechners durch die gewählte Datenbank ersetzen? (Eine Sicherung wird vorher angelegt.)")) return;
        const result = await call("importDatabase", file);
        setMessage(result?.message ?? null);
      }}>Datenbank wählen …</button>
      {message && <p className="note">{message}</p>}
      <h3>Daten und Sicherung</h3>
      <div className="form">
        <span className="lbl">Datenbank</span>
        <span className="small mono muted" style={{ wordBreak: "break-all" }}>{state.dataFile}</span>
        <span className="lbl">Ordner</span>
        <div><button className="btn small" onClick={() => call("openDataFolder")}>Im Explorer öffnen</button></div>
        <span className="lbl">Sicherung</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="btn small" onClick={async () => setMessage(`Gesichert in ${await call("backupNow")}`)}>Jetzt sichern</button>
          <span className="faint small">Täglich automatisch, die letzten 14 bleiben.</span>
        </div>
      </div>
    </>
  );
}

function Log() {
  const [text, setText] = useState("");
  useEffect(() => { void call("log").then((v) => setText(v ?? "")); }, []);
  return (
    <>
      <h3>Protokoll</h3>
      <div className="codebox" style={{ maxHeight: 520 }}>{text || "Noch keine Einträge."}</div>
      <button className="btn small" style={{ marginTop: 6 }} onClick={() => call("copy", text)}>Kopieren</button>
    </>
  );
}

function Updates({ state, s, set }: { state: AppState; s: S; set: (p: Partial<S>) => void }) {
  const [token, setToken] = useState("");
  const u = state.update;
  return (
    <>
      <h3>Updates</h3>
      <div className="form">
        <span className="lbl">Stand</span>
        <span className="mono muted">{u?.current ?? "?"}</span>
        <span className="lbl">GitHub-Schlüssel</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="field" type="password" placeholder={state.hasGitHubToken ? "gespeichert (zum Ändern neu eingeben)" : "Fine-grained token, nur dieses Repository, Contents: Read-only"} value={token} onChange={(e) => setToken(e.target.value)} />
          <button className="btn" disabled={!token.trim()} onClick={() => { void call("setGitHubToken", token); setToken(""); }}>Sichern</button>
          <button className="btn ghost" onClick={() => call("openExternal", "https://github.com/settings/personal-access-tokens/new")}>Anlegen …</button>
        </div>
        <span className="lbl">Regelmäßig nach Updates schauen</span>
        <Switch on={s.updateAuto} onChange={(v) => set({ updateAuto: v })} />
        <span className="lbl">Ohne Nachfrage installieren</span>
        <Switch on={s.updateAutoInstall} onChange={(v) => set({ updateAutoInstall: v })} />
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
        <button className="btn" disabled={u?.checking || u?.installing} onClick={() => call("checkUpdate")}>{u?.checking ? "Prüft …" : "Jetzt prüfen"}</button>
        {u?.available && <button className="btn primary" disabled={u.installing} onClick={() => call("installUpdate")}>{u.installing ? "Wird installiert …" : "Jetzt aktualisieren"}</button>}
        {u?.status && <span className="small muted">{u.status}</span>}
      </div>
      {u?.available?.changes.length ? <ul className="small muted">{u.available.changes.map((c, i) => <li key={i}>{c}</li>)}</ul> : null}
      <p className="note">Tagwerk schaut stündlich im Release „aktuell-windows“ nach. Ohne Nachfrage setzt es eine neue Fassung ein, sobald du ein paar Minuten nichts eingibst und kein Pomodoro läuft; Tagwerk startet dann kurz neu, ein laufender Timer zählt weiter.</p>
    </>
  );
}

function OutlookSettings({ state, set }: { state: AppState; set: (p: Partial<S>) => void }) {
  const s = state.settings;
  return (
    <>
      <h3>Kalender aus Outlook</h3>
      <div className="form">
        <span className="lbl">Termine aus Outlook zeigen</span>
        <Switch on={s.outlookCalendar} onChange={(v) => { set({ outlookCalendar: v }); if (v) void call("loadCalendar"); }} />
        <span className="lbl">Outlook dafür starten, wenn es zu ist</span>
        <Switch on={s.outlookStartIfClosed} onChange={(v) => set({ outlookStartIfClosed: v })} />
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
        <button className="btn" disabled={!s.outlookCalendar} onClick={() => call("loadCalendar")}>Jetzt laden</button>
        {state.calendarStatus && <span className="small muted">{state.calendarStatus}</span>}
      </div>
      <p className="note">
        Tagwerk liest die Termine direkt aus der Outlook-App auf diesem Rechner (klassisches Outlook), ohne Anmeldung und ohne App-Registrierung bei der IT.
        Sie stehen auf Start, im Kalender und zählen im Wochenplan gegen die freie Zeit. Ein Doppelklick auf einen vergangenen Termin übernimmt ihn als erfasste Zeit;
        danach zeigt Tagwerk nur noch die Aufgabe, der Termin bleibt in Outlook. Private Termine stehen nur als „belegt“ da. Mit dem neuen Outlook geht das nicht.
      </p>
      <h3>Mails als Aufgaben</h3>
      <div className="form">
        <span className="lbl">Markierte Mails übernehmen</span>
        <Switch on={s.outlookFlaggedImport} onChange={(v) => { set({ outlookFlaggedImport: v }); if (v) void call("importOutlookMails"); }} />
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
        <button className="btn" onClick={() => call("importOutlookMails")}>Markierte jetzt holen</button>
        <button className="btn" onClick={() => call("importSelectedMails", false)}>Ausgewählte Mail übernehmen</button>
        {state.outlookMailStatus && <span className="small muted">{state.outlookMailStatus}</span>}
      </div>
      <p className="note">
        Mit dem Schalter landen zur Nachverfolgung markierte Mails alle 15 Minuten im Eingang, jede nur einmal (auch wenn du die Aufgabe löschst).
        „Ausgewählte Mail übernehmen“ (auch auf Start beim Eingang) nimmt die Mail, die gerade in Outlook markiert ist, mit Betreff und Absender.
        In „Aufgabe öffnen“ öffnet „Mail in Outlook öffnen“ sie wieder.
      </p>
    </>
  );
}

/** Was die Tasten auf dem Stream Deck (oder Links) auslösen, wie auf dem Mac. */
const CONTROL_ACTIONS: { key: string; label: string }[] = [
  { key: "timer", label: "Timer starten oder stoppen" },
  { key: "stopp", label: "Timer stoppen" },
  { key: "pause", label: "Mittagspause starten oder beenden" },
  { key: "musik", label: "Fokusmusik Wiedergabe/Pause" },
  { key: "weiter", label: "Nächster Titel" },
  { key: "erfassen", label: "Schnell erfassen" },
  { key: "fokus", label: "Fokus öffnen" },
  { key: "erledigt", label: "Fokus-Aufgabe erledigt" },
  { key: "naechste", label: "Nächste Aufgabe in den Fokus" },
  { key: "pomodoro", label: "Pomodoro an oder aus" },
  { key: "pomodoro-weiter", label: "Pomodoro: Pause überspringen oder weiter" },
  { key: "nachtragen", label: "Zeit nachtragen" },
  { key: "oeffnen", label: "Tagwerk öffnen" },
  { key: "planen", label: "Tag planen" },
  { key: "abschluss", label: "Tag abschließen" },
];

function StreamDeckSettings({ state, set }: { state: AppState; set: (p: Partial<S>) => void }) {
  const info = state.control;
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [port, setPort] = useState(String(state.settings.controlPort));
  useEffect(() => { void call("controlRefresh"); }, []);
  const copy = async (what: string, value: Promise<string>) => {
    void call("copy", await value);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  };
  const enabled = !!info?.enabled;
  return (
    <>
      <h3>Steuerung über Stream Deck und Links</h3>
      <div className="form">
        <span className="lbl">Steuerung einschalten</span>
        <Switch on={enabled} onChange={(v) => call("controlEnable", v)} />
        <span className="lbl">Port</span>
        <input className="field" style={{ width: 110 }} value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))}
          onBlur={() => { const n = Number(port); if (n >= 1024 && n <= 65535) set({ controlPort: n }); else setPort(String(state.settings.controlPort)); }} />
      </div>
      <p className="note" style={{ marginTop: 6 }}>{enabled ? info?.status ?? "Startet …" : "Nur auf diesem Rechner (127.0.0.1), mit eigenem Schlüssel."}</p>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
        <button className="btn primary" disabled={busy || info?.pluginBundled === false}
          onClick={async () => { setBusy(true); setMessage(await call("controlInstallPlugin")); setBusy(false); }}>
          {info?.pluginInstalled ? "Stream-Deck-Plugin neu installieren" : "Stream-Deck-Plugin installieren"}
        </button>
        <button className="btn" onClick={() => copy("key", call("controlToken"))}>{copied === "key" ? "Kopiert" : "Schlüssel kopieren"}</button>
        {info?.pluginInstalled && <span className="small" style={{ color: "var(--done)" }}>Plugin ist installiert</span>}
      </div>
      {message && <p className="note">{message}</p>}
      <p className="note">
        Mit Plugin: in der Stream-Deck-App die Tagwerk-Aktionen auf Tasten oder (beim Stream Deck +) auf die Drehregler ziehen; der Schlüssel steckt schon im Plugin.
        Timer, Aufgabe, Pomodoro, Heute, Termin und Musik zeigen den Stand live, die Drehregler auch auf dem Display. Drehen wählt eine andere Aufgabe, Drücken startet sie.
        Es ist dasselbe Plugin wie auf dem Mac.
      </p>
      <h3 style={{ cursor: "pointer" }} onClick={() => setLinks(!links)}>{links ? "▾" : "▸"} Adressen für einzelne Tasten (ohne Plugin)</h3>
      {links && (
        <>
          <p className="note" style={{ marginTop: 0 }}>In der Stream-Deck-App die Aktion „Website“ nehmen, Adresse von hier einfügen und „GET-Anfrage im Hintergrund“ wählen.</p>
          {CONTROL_ACTIONS.map((a) => (
            <div key={a.key} className="subtask" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flex: 1 }}>{a.label}</span>
              <button className="btn small" disabled={!enabled} onClick={() => copy(a.key, call("controlURL", a.key))}>{copied === a.key ? "Kopiert" : "Adresse kopieren"}</button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
