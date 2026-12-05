// Fokusmusik fürs ganze Fenster (nicht nur in der Fokus-Ansicht): Klangwelt (von Tagwerk erzeugt), Internetradio und
// YouTube spielen im Fenster, Spotify in der Spotify-App (gesteuert über Windows). Startet und hält mit dem Timer an,
// meldet den Stand an den Hauptprozess (für Stream Deck und Infobereich) und hört auf „musik“/„weiter“ von dort.
// YouTube verlangt einen sichtbaren Player: er steht im Fokus und hält an, wenn man den Fokus verlässt (wie auf dem Mac).
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addToHistory, historyKey, mood as soundscapeMood, parseYouTube, setHistoryTitle, SOUNDSCAPE_MODES, youtubeProblem,
  type SoundscapeMode, type SoundscapeMood, type YouTubeLink,
} from "../core/focusSources";
import { running } from "../core/timerLogic";
import type { Settings } from "../shared/settings";
import type { AppState } from "../shared/state";
import { bridge, call } from "./api";
import { SoundscapeEngine } from "./soundscape";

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

export type MusicSource = Settings["musicSource"];

export const SOURCE_LABEL: Record<MusicSource, string> = {
  soundscape: "Klangwelt", radio: "Internetradio", spotify: "Spotify", youtube: "YouTube", none: "Keine Musik",
};

/** Was der YouTube-Player im Fokus von der Musiksteuerung braucht. */
export interface YouTubeHandle {
  play(): void;
  pause(): void;
  next(): void;
}

export interface YouTubeConnection {
  link: YouTubeLink | null;
  /** Soll ein frisch geladener Player gleich spielen? */
  wantsPlaying(): boolean;
  attach(handle: YouTubeHandle): () => void;
  report(message: { ready?: boolean; state?: number; title?: string; error?: number }): void;
}

export interface MusicControl {
  source: MusicSource;
  playing: boolean;
  title: string | null;
  subtitle: string | null;
  problem: string | null;
  canSkip: boolean;
  /** Stimmung der Klangwelt gerade jetzt (Tageszeit, Tippen) */
  mood: SoundscapeMood;
  youtube: YouTubeConnection;
  toggle(): void;
  next(): void;
  chooseSoundscape(mode: SoundscapeMode): void;
  chooseRadio(id: string): void;
  chooseSpotify(link: string): void;
  chooseYouTube(link: string): void;
  chooseNone(): void;
}

const MusicContext = createContext<MusicControl | null>(null);

export function useMusicControl(): MusicControl {
  const music = useContext(MusicContext);
  if (!music) throw new Error("MusicProvider fehlt");
  return music;
}

/** `onNeedPlayer`: YouTube soll spielen, der Player ist aber nicht zu sehen (dann den Fokus öffnen). */
export function MusicProvider({ state, onNeedPlayer, children }: { state: AppState; onNeedPlayer?: () => void; children: ReactNode }) {
  const music = useMusic(state, onNeedPlayer);
  return <MusicContext.Provider value={music}>{children}</MusicContext.Provider>;
}

/** Was eine neue Auswahl ist (dann hält das Alte an); Klangwelt-Stimmung zählt nicht, die wechselt weich. */
function selectionKey(s: Settings): string {
  switch (s.musicSource) {
    case "radio": return `radio|${s.radioStation}`;
    case "spotify": return `spotify|${s.spotifyLink}`;
    case "youtube": return `youtube|${historyKey(s.youtubeLink)}`;
    default: return s.musicSource;
  }
}

function useMusic(state: AppState, onNeedPlayer?: () => void): MusicControl {
  const { settings } = state;
  const source = settings.musicSource;
  const key = selectionKey(settings);
  const timerRunning = !!running(state.data.entries);
  const audio = useRef<HTMLAudioElement | null>(null);
  const engine = useRef<SoundscapeEngine | null>(null);
  const [playing, setPlaying] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const [artist, setArtist] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [activity, setActivity] = useState(0.5);
  const startedByTagwerk = useRef(false);
  const pendingStart = useRef(false);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;
  const station = RADIO_STATIONS.find((s) => s.id === settings.radioStation) ?? RADIO_STATIONS[0];
  const youtubeLink = useMemo(() => parseYouTube(settings.youtubeLink), [settings.youtubeLink]);
  const soundscapeSettings = { mode: settings.soundscapeMode, adaptToTime: settings.soundscapeAdaptTime, adaptToActivity: settings.soundscapeAdaptActivity };
  const currentMood = soundscapeMood(soundscapeSettings, new Date().getHours(), activity);
  const modeLabel = SOUNDSCAPE_MODES.find((m) => m.id === settings.soundscapeMode)?.label ?? "Fokus";

  // YouTube: der Player im Fokus meldet sich an und ab
  const youtubeHandle = useRef<YouTubeHandle | null>(null);
  const youtubeWanted = useRef(false);
  const sourceRef = useRef(source);
  sourceRef.current = source;

  // Spotify: Stand alle 5 Sekunden aus der Windows-Mediensteuerung
  useEffect(() => {
    if (source !== "spotify") return;
    let alive = true;
    const refresh = async () => {
      const status = await call("spotifyStatus");
      if (!alive || !status) return;
      setPlaying(!!status.playing);
      setTitle(status.title);
      setArtist(status.artist);
      setSubtitle(status.artist ?? (status.running ? "Spotify" : "Spotify ist nicht offen"));
    };
    void refresh();
    const id = setInterval(refresh, 5000);
    return () => { alive = false; clearInterval(id); };
  }, [source]);

  // Klangwelt: Tippen alle 15 Sekunden messen (eben getippt = 1, zwei Minuten Ruhe = 0), Stimmung weich übernehmen
  useEffect(() => {
    if (source !== "soundscape" || !playing) return;
    const measure = async () => {
      const idle = Number(await call("inputIdleSeconds")) || 0;
      setActivity(Math.max(0, Math.min(1, 1 - idle / 120)));
    };
    void measure();
    const id = setInterval(measure, 15_000);
    return () => clearInterval(id);
  }, [source, playing]);
  const moodKey = JSON.stringify(currentMood);
  useEffect(() => {
    if (source === "soundscape" && playing) engine.current?.setMood(currentMood);
  }, [moodKey, source, playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Neue Auswahl: Anzeige neu, Altes anhalten, auf Wunsch gleich abspielen
  useEffect(() => {
    setProblem(null);
    if (source === "radio") {
      setTitle(station.name);
      setArtist(null);
      setSubtitle("Internetradio · SomaFM");
    } else if (source === "youtube") {
      const known = settings.youtubeHistory.find((e) => historyKey(e.link) === historyKey(settings.youtubeLink));
      setTitle(known?.title ?? null);
      setArtist(null);
      setSubtitle("YouTube");
    } else if (source === "soundscape" || source === "none") {
      setTitle(null);
      setArtist(null);
      setSubtitle(null);
    }
    if (source === "none") setPlaying(false);
    if (pendingStart.current) {
      pendingStart.current = false;
      void start();
    }
    return () => {
      if (audio.current && !audio.current.paused) audio.current.pause();
      engine.current?.pause();
      youtubeHandle.current?.pause();
      youtubeWanted.current = false;
      setPlaying(false);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => engine.current?.close(), []);

  const start = async (explicit = false) => {
    setProblem(null);
    startedByTagwerk.current = true;
    if (source === "radio") {
      audio.current ??= new Audio();
      audio.current.src = radioURL(station.id);
      audio.current.volume = 0.6;
      try {
        await audio.current.play();
        setPlaying(true);
      } catch (e) {
        setProblem(`Radio startet nicht: ${(e as Error).message}`);
      }
    } else if (source === "soundscape") {
      try {
        engine.current ??= new SoundscapeEngine(new AudioContext());
        engine.current.start(currentMood);
        setPlaying(true);
      } catch (e) {
        setProblem(`Die Klangwelt konnte nicht starten: ${(e as Error).message}`);
      }
    } else if (source === "youtube") {
      if (!youtubeLink) return;
      youtubeWanted.current = true;
      void call("updateSettings", { youtubeHistory: addToHistory(settings.youtubeLink, Date.now(), settings.youtubeHistory) });
      if (youtubeHandle.current) youtubeHandle.current.play();
      else if (explicit) onNeedPlayer?.();
    } else if (source === "spotify") {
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
    if (source === "radio") audio.current?.pause();
    else if (source === "soundscape") engine.current?.pause();
    else if (source === "youtube") {
      youtubeWanted.current = false;
      youtubeHandle.current?.pause();
    } else if (source === "spotify") await call("spotifyPause");
    setPlaying(false);
  };

  const toggle = () => {
    if (source === "none") return;
    if (source === "spotify" && playing) void call("spotifyPlayPause").then(() => setPlaying(false));
    else if (playing) void stop();
    else void start(true);
  };
  const next = () => {
    if (source === "spotify") void call("spotifyNext");
    if (source === "youtube") youtubeHandle.current?.next();
  };

  /** Auswahl speichern und abspielen; ist es dieselbe Auswahl, gleich weiter. */
  const choose = (patch: Partial<Settings>) => {
    const same = selectionKey({ ...settings, ...patch }) === key;
    if (same) {
      if (!playing) void start(true);
    } else {
      pendingStart.current = true;
    }
    void call("updateSettings", patch);
  };

  // Mit dem Timer starten und anhalten (wie auf dem Mac)
  const wasRunning = useRef(timerRunning);
  useEffect(() => {
    if (timerRunning && !wasRunning.current && settings.musicAutoPlay && source !== "none" && !playing) void start();
    if (!timerRunning && wasRunning.current && settings.musicPauseWithTimer && startedByTagwerk.current) {
      if (playing) void stop();
      // YouTube, das erst im Fokus losgelegt hätte, soll dann auch nicht mehr anfangen
      youtubeWanted.current = false;
    }
    wasRunning.current = timerRunning;
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Befehle vom Hauptprozess (Stream Deck)
  const latest = useRef({ toggle, next });
  latest.current = { toggle, next };
  useEffect(() => bridge.onMusic((command) => {
    if (command === "toggle") latest.current.toggle();
    if (command === "next") latest.current.next();
  }), []);

  const youtube = useMemo<YouTubeConnection>(() => ({
    link: youtubeLink,
    wantsPlaying: () => youtubeWanted.current,
    attach: (handle) => {
      youtubeHandle.current = handle;
      return () => {
        if (youtubeHandle.current !== handle) return;
        youtubeHandle.current = null;
        // Fokus verlassen: Video hält an (YouTube erlaubt keinen unsichtbaren Player)
        youtubeWanted.current = false;
        if (sourceRef.current === "youtube") setPlaying(false);
      };
    },
    report: (message) => {
      if (sourceRef.current !== "youtube") return;
      if (message.error !== undefined) {
        setProblem(youtubeProblem(message.error));
        setPlaying(false);
        return;
      }
      // 1 = spielt, 3 = lädt noch (zählt als spielend), 2 = Pause, 0 = Ende
      if (message.state !== undefined) setPlaying(message.state === 1 || message.state === 3);
      if (message.state === 1) setProblem(null);
      if (message.title) {
        setTitle(message.title);
        const s = latestSettings.current;
        const history = setHistoryTitle(message.title, s.youtubeLink, s.youtubeHistory);
        if (JSON.stringify(history) !== JSON.stringify(s.youtubeHistory)) void call("updateSettings", { youtubeHistory: history });
      }
    },
  }), [youtubeLink]);

  const displayTitle = source === "soundscape" ? `Klangwelt · ${modeLabel}` : title;
  const displaySubtitle = source === "soundscape" ? currentMood.description : subtitle;
  const canSkip = source === "spotify" || (source === "youtube" && !!youtubeLink?.listID);

  // Stand an den Hauptprozess
  useEffect(() => {
    void call("musicReport", {
      state: source === "none" ? "aus" : playing ? "spielt" : "pausiert",
      source: source === "none" ? "Keine" : SOURCE_LABEL[source],
      title: source === "none" ? null : displayTitle,
      artist: source === "spotify" ? artist : null,
      canSkip,
    });
  }, [source, playing, displayTitle, artist, canSkip]);

  return {
    source, playing, title: displayTitle, subtitle: displaySubtitle, problem, canSkip, mood: currentMood, youtube, toggle, next,
    chooseSoundscape: (mode) => choose({ musicSource: "soundscape", soundscapeMode: mode }),
    chooseRadio: (id) => choose({ musicSource: "radio", radioStation: id }),
    chooseSpotify: (link) => choose({ musicSource: "spotify", spotifyLink: link.trim() }),
    chooseYouTube: (link) => choose({ musicSource: "youtube", youtubeLink: link.trim() }),
    chooseNone: () => {
      void stop();
      void call("updateSettings", { musicSource: "none" });
    },
  };
}
