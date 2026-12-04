// Spotify unter Windows: die Spotify-App hat keine Skriptschnittstelle. Tagwerk öffnet die gewählte Playlist in
// Spotify und steuert über die Windows-Mediensteuerung (SMTC), die Spotify selbst anbietet; ohne Sitzung über die
// Medientasten. Den laufenden Titel liest Tagwerk ebenfalls aus der Mediensteuerung.
import { execFile } from "node:child_process";
import { shell } from "electron";

export interface NowPlaying {
  running: boolean;
  playing: boolean;
  title: string | null;
  artist: string | null;
}

const PRELUDE = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$s = $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -like '*Spotify*' } | Select-Object -First 1
`;

const STATUS = PRELUDE + `
if (-not $s) { '{"running":false}'; exit }
$p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
$st = $s.GetPlaybackInfo().PlaybackStatus.ToString()
@{ running = $true; playing = ($st -eq 'Playing'); title = $p.Title; artist = $p.Artist } | ConvertTo-Json -Compress
`;

const control = (method: string) => PRELUDE + `
if (-not $s) { 'none'; exit }
Await ($s.${method}()) ([bool]) | Out-Null
'ok'
`;

// Medientaste (ohne Spotify-Sitzung): 0xB3 Wiedergabe/Pause, 0xB0 weiter
const mediaKey = (code: number) => `
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class TagwerkKeys{[DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);}'
[TagwerkKeys]::keybd_event(${code},0,1,[UIntPtr]::Zero); [TagwerkKeys]::keybd_event(${code},0,3,[UIntPtr]::Zero)
`;

function powershell(script: string, timeout = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (process.platform !== "win32") {
      reject(new Error("Nur unter Windows"));
      return;
    }
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { timeout, windowsHide: true, encoding: "utf8" }, (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout.trim());
      });
  });
}

/** Nimmt einen Spotify-Link (open.spotify.com/… oder spotify:…) und gibt die URI zurück. */
export function spotifyURI(text: string): string | null {
  const clean = text.trim();
  const kinds = ["playlist", "album", "track", "artist", "show", "episode"];
  const isID = (s: string) => /^[A-Za-z0-9]{10,}$/.test(s);
  let parts: string[];
  if (/^spotify:/i.test(clean)) {
    parts = clean.split(":");
  } else {
    try {
      const url = new URL(clean.startsWith("http") ? clean : `https://${clean}`);
      if (!url.hostname.toLowerCase().endsWith("spotify.com")) return null;
      parts = url.pathname.split("/").filter(Boolean);
    } catch {
      return null;
    }
  }
  const index = parts.findIndex((p) => kinds.includes(p.toLowerCase()));
  if (index < 0 || index + 1 >= parts.length || !isID(parts[index + 1])) return null;
  return `spotify:${parts[index].toLowerCase()}:${parts[index + 1]}`;
}

export async function nowPlaying(): Promise<NowPlaying> {
  try {
    const out = await powershell(STATUS);
    const data = JSON.parse(out || "{}");
    return { running: !!data.running, playing: !!data.playing, title: data.title || null, artist: data.artist || null };
  } catch {
    return { running: false, playing: false, title: null, artist: null };
  }
}

/** Öffnet den Link in Spotify (startet die App bei Bedarf). */
export async function open(uri: string) {
  await shell.openExternal(uri);
}

export async function playPause() {
  const result = await powershell(control("TryTogglePlayPauseAsync")).catch(() => "none");
  if (result !== "ok") await powershell(mediaKey(0xb3)).catch(() => undefined);
}

export async function next() {
  const result = await powershell(control("TrySkipNextAsync")).catch(() => "none");
  if (result !== "ok") await powershell(mediaKey(0xb0)).catch(() => undefined);
}

export async function pause() {
  await powershell(control("TryPauseAsync")).catch(() => undefined);
}

export async function play() {
  const result = await powershell(control("TryPlayAsync")).catch(() => "none");
  if (result !== "ok") await powershell(mediaKey(0xb3)).catch(() => undefined);
}
