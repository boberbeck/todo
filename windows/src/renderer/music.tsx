// Fokusmusik fürs ganze Fenster (nicht nur in der Fokus-Ansicht): Internetradio spielt im Fenster, Spotify in der
// Spotify-App (gesteuert über Windows). Startet und hält mit dem Timer an, meldet den Stand an den Hauptprozess
// (für Stream Deck und Infobereich) und hört auf „musik“/„weiter“ von dort.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { running } from "../core/timerLogic";
import type { AppState } from "../shared/state";
import { bridge, call } from "./api";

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

export interface MusicControl {
  playing: boolean;
  title: string | null;
  subtitle: string | null;
  problem: string | null;
  canSkip: boolean;
  toggle(): void;
  next(): void;
}

const MusicContext = createContext<MusicControl | null>(null);

export function useMusicControl(): MusicControl {
  const music = useContext(MusicContext);
  if (!music) throw new Error("MusicProvider fehlt");
  return music;
}

export function MusicProvider({ state, children }: { state: AppState; children: ReactNode }) {
  const music = useMusic(state);
  return <MusicContext.Provider value={music}>{children}</MusicContext.Provider>;
}

function useMusic(state: AppState): MusicControl {
  const { settings } = state;
  const source = settings.musicSource;
  const timerRunning = !!running(state.data.entries);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const [artist, setArtist] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const startedByTagwerk = useRef(false);
  const station = RADIO_STATIONS.find((s) => s.id === settings.radioStation) ?? RADIO_STATIONS[0];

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

  // Quelle oder Sender gewechselt: Radio aus, Anzeige neu
  useEffect(() => {
    if (source === "radio") {
      setTitle(station.name);
      setArtist(null);
      setSubtitle("Internetradio · SomaFM");
    } else if (source === "none") {
      setTitle(null);
      setArtist(null);
      setSubtitle(null);
      setPlaying(false);
    }
    return () => {
      if (audio.current && !audio.current.paused) {
        audio.current.pause();
        setPlaying(false);
      }
    };
  }, [source, station.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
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
    else if (source === "spotify") await call("spotifyPause");
    setPlaying(false);
  };

  const toggle = () => {
    if (source === "none") return;
    if (source === "spotify" && playing) void call("spotifyPlayPause").then(() => setPlaying(false));
    else if (playing) void stop();
    else void start();
  };
  const next = () => {
    if (source === "spotify") void call("spotifyNext");
  };

  // Mit dem Timer starten und anhalten (wie auf dem Mac)
  const wasRunning = useRef(timerRunning);
  useEffect(() => {
    if (timerRunning && !wasRunning.current && settings.musicAutoPlay && source !== "none" && !playing) void start();
    if (!timerRunning && wasRunning.current && settings.musicPauseWithTimer && startedByTagwerk.current && playing) void stop();
    wasRunning.current = timerRunning;
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Befehle vom Hauptprozess (Stream Deck)
  const latest = useRef({ toggle, next });
  latest.current = { toggle, next };
  useEffect(() => bridge.onMusic((command) => {
    if (command === "toggle") latest.current.toggle();
    if (command === "next") latest.current.next();
  }), []);

  // Stand an den Hauptprozess
  const canSkip = source === "spotify";
  useEffect(() => {
    void call("musicReport", {
      state: source === "none" ? "aus" : playing ? "spielt" : "pausiert",
      source: source === "spotify" ? "Spotify" : source === "radio" ? "Internetradio" : "Keine",
      title: source === "none" ? null : title,
      artist: source === "spotify" ? artist : null,
      canSkip,
    });
  }, [source, playing, title, artist, canSkip]);

  return { playing, title, subtitle, problem, canSkip, toggle, next };
}
