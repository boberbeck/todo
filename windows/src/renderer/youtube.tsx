// Der YouTube-Player im Fokus, sichtbar wie von YouTube verlangt (mindestens 200 Punkte hoch). Läuft in einer eigenen,
// abgeschotteten Webansicht (Sitzung „youtube“, ohne Zugriff auf Tagwerk). Die Seite mit dem offiziellen Player wird mit
// der Herkunft https://local.tagwerk.app geladen, wie auf dem Mac; sie meldet Zustand und Titel als Konsolenzeilen.
import { useEffect, useRef } from "react";
import { YOUTUBE_ORIGIN, youtubePlayerHTML } from "../core/focusSources";
import type { YouTubeConnection } from "./music";

interface WebviewElement extends HTMLElement {
  loadURL(url: string, options?: { baseURLForDataURL?: string }): Promise<void>;
  executeJavaScript(code: string): Promise<unknown>;
}

const inElectron = () => !!window.tagwerk;

export function YouTubePlayer({ connection, width = 356, height = 200 }: { connection: YouTubeConnection; width?: number; height?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const { link } = connection;

  useEffect(() => {
    const parent = host.current;
    if (!link || !parent || !inElectron()) return;
    const view = document.createElement("webview") as WebviewElement;
    view.setAttribute("partition", "persist:youtube");
    view.setAttribute("src", "about:blank");
    view.style.cssText = "display: flex; width: 100%; height: 100%;";
    let loaded = false;
    let ready = false;
    let wantPlay = connection.wantsPlaying();
    const run = (code: string) => {
      if (ready) void view.executeJavaScript(`if (window.player) { ${code} }`).catch(() => undefined);
    };
    const onDomReady = () => {
      if (loaded) return;
      loaded = true;
      const html = youtubePlayerHTML(link, wantPlay);
      void view.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`, { baseURLForDataURL: `${YOUTUBE_ORIGIN}/` })
        .catch((e: Error) => connection.report({ error: -1, title: e.message }));
    };
    const onConsole = (event: Event) => {
      const e = event as Event & { message?: string; details?: { message?: string } };
      const text = e.message ?? e.details?.message ?? "";
      if (!text.startsWith("tagwerk:")) return;
      let message: { ready?: boolean; state?: number; title?: string; error?: number };
      try {
        message = JSON.parse(text.slice("tagwerk:".length));
      } catch {
        return;
      }
      if (message.ready) {
        ready = true;
        if (wantPlay) run("player.playVideo()");
      }
      connection.report(message);
    };
    view.addEventListener("dom-ready", onDomReady);
    view.addEventListener("console-message", onConsole);
    parent.appendChild(view);
    const detach = connection.attach({
      play: () => { wantPlay = true; run("player.playVideo()"); },
      pause: () => { wantPlay = false; run("player.pauseVideo()"); },
      next: () => run("player.nextVideo()"),
    });
    return () => {
      detach();
      view.removeEventListener("dom-ready", onDomReady);
      view.removeEventListener("console-message", onConsole);
      view.remove();
    };
  }, [link?.videoID, link?.listID]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={host} className="ytplayer" style={{ width, height }}>
      {!inElectron() && <div className="faint small" style={{ margin: "auto" }}>YouTube-Player</div>}
    </div>
  );
}
