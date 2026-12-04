// Verbindung zum Hauptprozess (über preload). Im Browser ohne Electron (Vorschau, Bildschirmfotos) gibt es Beispieldaten.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AppState } from "../shared/state";
import { demoBridge } from "./demo";

export interface Bridge {
  state(): Promise<AppState>;
  call(name: string, ...args: unknown[]): Promise<any>;
  onState(listener: (state: AppState) => void): () => void;
  onNavigate(listener: (route: string) => void): () => void;
  onChime(listener: (kind: string) => void): () => void;
  onMusic(listener: (command: string) => void): () => void;
  platform: string;
}

declare global {
  interface Window {
    tagwerk?: Bridge;
  }
}

export const bridge: Bridge = window.tagwerk ?? demoBridge();

let current: AppState | null = null;
const listeners = new Set<() => void>();

function publish(state: AppState) {
  current = state;
  for (const l of listeners) l();
}

void bridge.state().then(publish);
bridge.onState(publish);

export function useAppState(): AppState | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export const call = (name: string, ...args: unknown[]) => bridge.call(name, ...args);

/** Uhrzeit, die jede Sekunde neu rendert (für laufende Timer). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
