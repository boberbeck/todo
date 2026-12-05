// Musik im Fokus: YouTube-Links und Verlauf, die Regeln der Klangwelt (gleiche Fälle wie FocusSourcesTests auf dem Mac).
import { describe, expect, it } from "vitest";
import * as F from "../src/core/focusSources";

describe("YouTube-Links", () => {
  it("erkennt Video mit Mix", () => {
    const link = F.parseYouTube("https://www.youtube.com/watch?v=84zdo-lNF0E&list=RD84zdo-lNF0E&start_radio=1");
    expect(link).toEqual({ videoID: "84zdo-lNF0E", listID: "RD84zdo-lNF0E" });
    expect(F.youtubeSummary(link!)).toBe("Video mit Playlist");
  });

  it("erkennt kurze Links, Livestreams und nackte IDs", () => {
    expect(F.parseYouTube("https://youtu.be/jfKfPfyJRdk?si=abc")?.videoID).toBe("jfKfPfyJRdk");
    expect(F.parseYouTube("youtube.com/live/jfKfPfyJRdk")?.videoID).toBe("jfKfPfyJRdk");
    expect(F.parseYouTube("https://m.youtube.com/watch?v=jfKfPfyJRdk")?.videoID).toBe("jfKfPfyJRdk");
    expect(F.parseYouTube("https://music.youtube.com/watch?v=jfKfPfyJRdk")?.videoID).toBe("jfKfPfyJRdk");
    expect(F.parseYouTube("https://www.youtube.com/shorts/jfKfPfyJRdk")?.videoID).toBe("jfKfPfyJRdk");
    expect(F.parseYouTube("jfKfPfyJRdk")?.videoID).toBe("jfKfPfyJRdk");
  });

  it("erkennt reine Playlists", () => {
    const link = F.parseYouTube("https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG");
    expect(link?.videoID).toBeNull();
    expect(link?.listID).toBe("PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG");
    expect(F.youtubeSummary(link!)).toBe("Playlist");
  });

  it("lehnt andere Seiten und Unvollständiges ab", () => {
    expect(F.parseYouTube("https://vimeo.com/123456")).toBeNull();
    expect(F.parseYouTube("https://www.youtube.com/")).toBeNull();
    expect(F.parseYouTube("")).toBeNull();
    expect(F.parseYouTube("https://www.youtube.com/watch?v=zu-kurz")).toBeNull();
    expect(F.parseYouTube("https://evil-youtube.com/watch?v=jfKfPfyJRdk")).toBeNull();
  });

  it("baut die Player-Seite mit Herkunft und ohne YouTube-Bedienleiste", () => {
    const html = F.youtubePlayerHTML({ videoID: "jfKfPfyJRdk", listID: "RD84zdo-lNF0E" }, true);
    expect(html).toContain('"videoId":"jfKfPfyJRdk"');
    expect(html).toContain('"list":"RD84zdo-lNF0E"');
    expect(html).toContain('"origin":"https://local.tagwerk.app"');
    expect(html).toContain('"controls":0');
    expect(html).toContain('"autoplay":1');
    expect(html).toContain("player.playVideo();");
    expect(html).toContain("https://www.youtube.com/iframe_api");
    const quiet = F.youtubePlayerHTML({ videoID: null, listID: "PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG" }, false);
    expect(quiet).not.toContain("videoId");
    expect(quiet).toContain('"autoplay":0');
    expect(quiet).not.toContain("player.playVideo();");
    expect(F.youtubeProblem(150)).toMatch(/außerhalb von YouTube/);
    expect(F.youtubeProblem(153)).toMatch(/lehnt/);
  });
});

describe("YouTube-Verlauf", () => {
  const start = 1_800_000_000_000;

  it("neueste zuerst, ohne Doppelte", () => {
    let history: F.YouTubeHistoryEntry[] = [];
    history = F.addToHistory("https://www.youtube.com/watch?v=84zdo-lNF0E&list=RD84zdo-lNF0E", start, history);
    history = F.addToHistory("https://youtu.be/jfKfPfyJRdk", start + 60_000, history);
    // derselbe Mix, anders geschrieben, rückt nach vorne
    history = F.addToHistory("youtube.com/watch?list=RD84zdo-lNF0E&v=84zdo-lNF0E&start_radio=1", start + 120_000, history);
    expect(history).toHaveLength(2);
    expect(F.parseYouTube(history[0].link)?.listID).toBe("RD84zdo-lNF0E");
    expect(history[0].lastPlayed).toBe(start + 120_000);
  });

  it("behält den Titel und ignoriert Ungültiges", () => {
    let history = F.addToHistory("https://youtu.be/jfKfPfyJRdk", start, []);
    history = F.setHistoryTitle(" lofi hip hop radio ", "https://youtu.be/jfKfPfyJRdk", history);
    expect(F.historyTitle(history[0])).toBe("lofi hip hop radio");
    history = F.addToHistory("https://www.youtube.com/watch?v=jfKfPfyJRdk", start + 60_000, history);
    expect(history).toHaveLength(1);
    expect(history[0].title).toBe("lofi hip hop radio");
    expect(F.addToHistory("kein link", start, history)).toBe(history);
  });

  it("begrenzt auf zwölf und zeigt den Link ohne https://www.", () => {
    let history: F.YouTubeHistoryEntry[] = [];
    for (let i = 0; i < 15; i++) history = F.addToHistory(`https://youtu.be/video${String(i).padStart(6, "0")}`, start + i, history);
    expect(history).toHaveLength(F.HISTORY_LIMIT);
    expect(F.historyTitle(history[0])).toBe("youtu.be/video000014");
  });
});

describe("Klangwelt", () => {
  const settings: F.SoundscapeSettings = { mode: "focus", adaptToTime: true, adaptToActivity: true };

  it("folgt der Tageszeit", () => {
    const morning = F.mood(settings, 8, 0.5);
    const night = F.mood(settings, 23, 0.5);
    expect(morning.scale).toEqual(F.MAJOR_PENTATONIC);
    expect(night.scale).toEqual(F.MINOR_PENTATONIC);
    expect(morning.brightness).toBeGreaterThan(night.brightness);
    expect(morning.bellsPerMinute).toBeGreaterThan(night.bellsPerMinute);
    expect(morning.description).toBe("Morgen · D-Dur, hell");
    expect(night.description).toBe("Nacht · G-Moll, dunkel");
    expect(F.dayPhase(4)).toBe("night");
    expect(F.dayPhase(12)).toBe("midday");
    expect(F.dayPhase(17)).toBe("evening");
  });

  it("Stimmungen und Tippen", () => {
    const focus = F.mood(settings, 14, 0.5);
    const deep = F.mood({ ...settings, mode: "deep" }, 14, 0.5);
    const calm = F.mood({ ...settings, mode: "calm" }, 14, 0.5);
    expect(deep.bellsPerMinute).toBeLessThan(focus.bellsPerMinute);
    expect(deep.padLevel).toBe(0.6);
    expect(calm.chordSeconds).toBeCloseTo(42);
    expect(focus.bellsPerMinute).toBeCloseTo(5);
    expect(F.mood(settings, 14, 1).bellsPerMinute).toBeGreaterThan(F.mood(settings, 14, 0).bellsPerMinute);
    // Ohne Anpassen klingt es immer gleich
    const fixed = { ...settings, adaptToTime: false, adaptToActivity: false };
    expect(F.mood(fixed, 7, 1)).toEqual(F.mood(fixed, 22, 0));
  });

  it("Töne bleiben in der Tonleiter", () => {
    expect(F.frequency(110, F.MAJOR_PENTATONIC, 5)).toBeCloseTo(220, 3);
    expect(F.frequency(110, F.MAJOR_PENTATONIC, 0, -1)).toBeCloseTo(55, 3);
    expect(F.frequency(110, F.MAJOR_PENTATONIC, -1)).toBeCloseTo(110 * 2 ** (-3 / 12), 3);
    const m = F.mood(settings, 14, 0.5);
    const chord = F.chord(m, 0);
    expect(chord).toHaveLength(4);
    expect(chord).toEqual([...chord].sort((a, b) => a - b));
    expect(F.bellNotes(m)).toHaveLength(10);
    expect(Math.min(...F.bellNotes(m))).toBeGreaterThan(Math.max(...chord));
  });
});
