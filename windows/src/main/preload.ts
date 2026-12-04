// Brücke zwischen Fenster und Hauptprozess: nur Zustand lesen, Befehle schicken und Ereignisse hören.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("tagwerk", {
  state: () => ipcRenderer.invoke("state"),
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke("call", name, args),
  onState: (listener: (state: unknown) => void) => {
    const handler = (_: unknown, state: unknown) => listener(state);
    ipcRenderer.on("state", handler);
    return () => ipcRenderer.removeListener("state", handler);
  },
  onNavigate: (listener: (route: string) => void) => {
    const handler = (_: unknown, route: string) => listener(route);
    ipcRenderer.on("navigate", handler);
    return () => ipcRenderer.removeListener("navigate", handler);
  },
  onChime: (listener: (kind: string) => void) => {
    const handler = (_: unknown, kind: string) => listener(kind);
    ipcRenderer.on("chime", handler);
    return () => ipcRenderer.removeListener("chime", handler);
  },
  onMusic: (listener: (command: string) => void) => {
    const handler = (_: unknown, command: string) => listener(command);
    ipcRenderer.on("music", handler);
    return () => ipcRenderer.removeListener("music", handler);
  },
  platform: process.platform,
});
