// Musikquellen im Fokus (wie FocusSources.swift und Soundscape.swift auf dem Mac): YouTube-Links und die Regeln der
// Klangwelt, die Tagwerk selbst erzeugt und an Tageszeit und Tippen anpasst.

// MARK: YouTube

export interface YouTubeLink {
  videoID: string | null;
  listID: string | null;
}

/** Video-IDs sind 11 Zeichen aus Buchstaben, Ziffern, „-“ und „_“. */
export const isVideoID = (text: string) => /^[A-Za-z0-9_-]{11}$/.test(text);
const isListID = (text: string) => /^[A-Za-z0-9_-]{2,64}$/.test(text);

/**
 * Erkennt youtube.com/watch?v=…, youtu.be/…, /live/…, /shorts/…, /embed/…, /playlist?list=… und eine nackte Video-ID.
 * Gibt null zurück, wenn weder Video noch Playlist drinsteht.
 */
export function parseYouTube(text: string): YouTubeLink | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (isVideoID(trimmed)) return { videoID: trimmed, listID: null };
  let url: URL;
  try {
    url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname.split("/").filter(Boolean);
  let video: string | null = null;
  if (host === "youtu.be" || host.endsWith(".youtu.be")) {
    video = path[0] ?? null;
  } else if (host === "youtube.com" || host.endsWith(".youtube.com") || host.endsWith("youtube-nocookie.com")) {
    if (path[0] === "watch") video = url.searchParams.get("v");
    else if (["live", "shorts", "embed", "v"].includes(path[0] ?? "") && path.length > 1) video = path[1];
  } else {
    return null;
  }
  const list = url.searchParams.get("list");
  const link = { videoID: video && isVideoID(video) ? video : null, listID: list && isListID(list) ? list : null };
  return link.videoID || link.listID ? link : null;
}

/** Kurze Beschreibung: „Video mit Playlist“, „Video oder Livestream“, „Playlist“. */
export function youtubeSummary(link: YouTubeLink): string {
  if (link.videoID && link.listID) return "Video mit Playlist";
  if (link.videoID) return "Video oder Livestream";
  if (link.listID) return "Playlist";
  return "";
}

export interface YouTubeHistoryEntry {
  link: string;
  title: string | null;
  lastPlayed: number;
}

/** Gleiches Video und gleiche Playlist gelten als derselbe Eintrag, egal wie der Link geschrieben ist. */
export function historyKey(text: string): string {
  const link = parseYouTube(text);
  return link ? `${link.videoID ?? "-"}|${link.listID ?? "-"}` : text.trim();
}

export const HISTORY_LIMIT = 12;

/** Anzeige: Titel, sonst der Link ohne „https://www.“ */
export function historyTitle(entry: YouTubeHistoryEntry): string {
  if (entry.title) return entry.title;
  let short = entry.link;
  for (const prefix of ["https://", "http://", "www.", "m."]) if (short.startsWith(prefix)) short = short.slice(prefix.length);
  return short;
}

/** Link vorne einreihen (neueste zuerst, ohne Doppelte, höchstens 12). Ein bekannter Eintrag behält seinen Titel. */
export function addToHistory(text: string, at: number, history: YouTubeHistoryEntry[]): YouTubeHistoryEntry[] {
  const clean = text.trim();
  if (!parseYouTube(clean)) return history;
  const key = historyKey(clean);
  const existing = history.find((e) => historyKey(e.link) === key);
  return [{ link: clean, title: existing?.title ?? null, lastPlayed: at }, ...history.filter((e) => historyKey(e.link) !== key)].slice(0, HISTORY_LIMIT);
}

/** Titel nachtragen, sobald der Player ihn meldet. */
export function setHistoryTitle(title: string, text: string, history: YouTubeHistoryEntry[]): YouTubeHistoryEntry[] {
  const clean = title.trim();
  if (!clean) return history;
  const key = historyKey(text);
  return history.map((e) => (historyKey(e.link) === key && e.title !== clean ? { ...e, title: clean } : e));
}

/** Herkunft, mit der Tagwerk sich beim YouTube-Player meldet (YouTube verlangt eine, wie auf dem Mac). */
export const YOUTUBE_ORIGIN = "https://local.tagwerk.app";

export function youtubeProblem(code: number): string {
  switch (code) {
    case 2: return "YouTube kann diesen Link nicht abspielen.";
    case 100: return "Das Video gibt es nicht mehr oder es ist privat.";
    case 101: case 150: return "Der Kanal erlaubt das Abspielen außerhalb von YouTube nicht. Bitte ein anderes Video wählen.";
    case 153: return "YouTube lehnt den eingebetteten Player gerade ab.";
    default: return `YouTube meldet Fehler ${code}.`;
  }
}

/**
 * Seite mit dem offiziellen Player (IFrame-API), ruhig wie ein Albumcover: ohne YouTube-Bedienleiste (Tagwerk hat eigene
 * Knöpfe), ohne Einblendungen und Vollbild. Meldet Bereit, Zustand und Fehler als Konsolenzeile „tagwerk:{…}“.
 */
export function youtubePlayerHTML(link: YouTubeLink, autoplay: boolean): string {
  const vars: Record<string, string | number> = {
    autoplay: autoplay ? 1 : 0, playsinline: 1, rel: 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, origin: YOUTUBE_ORIGIN,
  };
  if (link.listID) {
    vars.listType = "playlist";
    vars.list = link.listID;
  }
  const options = { width: "100%", height: "100%", ...(link.videoID ? { videoId: link.videoID } : {}), playerVars: vars };
  return `<!doctype html>
<html><head><meta charset="utf-8">
<style>html, body { margin: 0; height: 100%; background: #000; overflow: hidden; } #player { width: 100%; height: 100%; }</style>
</head><body>
<div id="player"></div>
<script>
function send(message) { console.log("tagwerk:" + JSON.stringify(message)); }
function title() { try { return player.getVideoData().title || ""; } catch (e) { return ""; } }
var player;
var options = ${JSON.stringify(options)};
options.events = {
  onReady: function () { send({ ready: true, title: title() }); ${autoplay ? "player.playVideo();" : ""} },
  onStateChange: function (event) { send({ state: event.data, title: title() }); },
  onError: function (event) { send({ error: event.data }); }
};
function onYouTubeIframeAPIReady() { player = new YT.Player("player", options); }
</script>
<script src="https://www.youtube.com/iframe_api"></script>
</body></html>`;
}

// MARK: Klangwelt

export type SoundscapeMode = "focus" | "deep" | "calm";

export const SOUNDSCAPE_MODES: { id: SoundscapeMode; label: string; detail: string }[] = [
  { id: "focus", label: "Fokus", detail: "sanfte Glockentöne über warmem Klangteppich" },
  { id: "deep", label: "Tiefe Konzentration", detail: "fast nur Klangteppich, kaum Bewegung" },
  { id: "calm", label: "Ruhig", detail: "weich und langsam, zum Lesen" },
];

export type DayPhase = "morning" | "midday" | "afternoon" | "evening" | "night";

export function dayPhase(hour: number): DayPhase {
  if (hour >= 5 && hour < 10) return "morning";
  if (hour >= 10 && hour < 13) return "midday";
  if (hour >= 13 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

const PHASE_LABEL: Record<DayPhase, string> = { morning: "Morgen", midday: "Mittag", afternoon: "Nachmittag", evening: "Abend", night: "Nacht" };

export interface SoundscapeSettings {
  mode: SoundscapeMode;
  /** morgens heller, abends tiefer und langsamer */
  adaptToTime: boolean;
  /** beim Tippen lebendiger, beim Lesen und Nachdenken ruhiger */
  adaptToActivity: boolean;
}

export interface SoundscapeMood {
  root: number;
  scale: number[];
  bellsPerMinute: number;
  brightness: number;
  padLevel: number;
  bellLevel: number;
  noiseLevel: number;
  chordSeconds: number;
  description: string;
}

export const MAJOR_PENTATONIC = [0, 2, 4, 7, 9];
export const MINOR_PENTATONIC = [0, 3, 5, 7, 10];
/** Akkordfolge als Stufen der Tonleiter; wiederholt sich, klingt durch die Glocken aber nie gleich */
export const PROGRESSION = [0, 3, 1, 4, 2, 3];

/** Stimmung aus Modus, Stunde und Tipp-Aktivität (0…1), genau wie auf dem Mac. */
export function mood(settings: SoundscapeSettings, hour: number, activity: number): SoundscapeMood {
  const phase = settings.adaptToTime ? dayPhase(hour) : "afternoon";
  const base: Record<DayPhase, { root: number; key: string; minor: boolean; bells: number; brightness: number; noise: number; chord: number }> = {
    morning: { root: 146.83, key: "D", minor: false, bells: 7, brightness: 0.75, noise: 0.12, chord: 24 },
    midday: { root: 130.81, key: "C", minor: false, bells: 6, brightness: 0.65, noise: 0.14, chord: 28 },
    afternoon: { root: 130.81, key: "C", minor: false, bells: 5, brightness: 0.6, noise: 0.16, chord: 30 },
    evening: { root: 110.0, key: "A", minor: true, bells: 4, brightness: 0.45, noise: 0.2, chord: 34 },
    night: { root: 98.0, key: "G", minor: true, bells: 2.5, brightness: 0.35, noise: 0.24, chord: 40 },
  };
  let { bells, brightness, noise, chord } = base[phase];
  const { root, key, minor } = base[phase];
  let pad = 0.5;
  let bellLevel = 0.35;
  if (settings.mode === "deep") {
    bells *= 0.35; brightness -= 0.1; pad = 0.6; bellLevel = 0.25;
  } else if (settings.mode === "calm") {
    bells *= 0.6; brightness -= 0.15; chord *= 1.4; noise += 0.05;
  }
  if (settings.adaptToActivity) {
    const level = Math.min(1, Math.max(0, activity));
    bells *= 0.75 + 0.5 * level;
    brightness += 0.1 * (level - 0.5);
  }
  const tone = brightness >= 0.55 ? "hell" : brightness >= 0.4 ? "warm" : "dunkel";
  return {
    root, scale: minor ? MINOR_PENTATONIC : MAJOR_PENTATONIC, bellsPerMinute: bells,
    brightness: Math.min(1, Math.max(0.1, brightness)), padLevel: pad, bellLevel, noiseLevel: noise, chordSeconds: chord,
    description: `${PHASE_LABEL[phase]} · ${key}-${minor ? "Moll" : "Dur"}, ${tone}`,
  };
}

/** Frequenz einer Stufe der Tonleiter; Stufen über die Tonleiter hinaus liegen in höheren Oktaven. */
export function frequency(root: number, scale: number[], degree: number, octave = 0): number {
  if (!scale.length) return root;
  const count = scale.length;
  const wrapped = ((degree % count) + count) % count;
  const octaves = (degree - wrapped) / count + octave;
  return root * 2 ** ((scale[wrapped] + 12 * octaves) / 12);
}

/** Vier Töne des Klangteppichs für einen Schritt der Akkordfolge. */
export function chord(m: SoundscapeMood, step: number): number[] {
  const degree = PROGRESSION[((step % PROGRESSION.length) + PROGRESSION.length) % PROGRESSION.length];
  return [
    frequency(m.root, m.scale, degree, -1),
    frequency(m.root, m.scale, degree),
    frequency(m.root, m.scale, degree + 2),
    frequency(m.root, m.scale, degree + 4),
  ];
}

/** Töne für die Glocken: zwei Oktaven über dem Teppich, aus derselben Tonleiter (klingt nie schief). */
export function bellNotes(m: SoundscapeMood): number[] {
  return Array.from({ length: m.scale.length * 2 }, (_, i) => frequency(m.root, m.scale, i, 2));
}
