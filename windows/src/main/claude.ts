// Claude Desktop für Windows: Tagwerk als MCP-Server eintragen (claude_desktop_config.json), Claude Code im Kundenordner öffnen.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { app, shell } from "electron";
import { claudeDesktopLink, psQuote } from "../core/meetings";

export const SERVER_NAME = "tagwerk";

/** Ort der Konfiguration von Claude Desktop unter Windows (%APPDATA%\Claude). */
export function configFile(): string {
  return path.join(app.getPath("appData"), "Claude", "claude_desktop_config.json");
}

/** So startet Claude den Server: Tagwerk.exe als Node mit dem mitgelieferten Skript. */
export function serverEntry(): { command: string; args: string[]; env: Record<string, string> } {
  const script = app.isPackaged
    ? path.join(process.resourcesPath, "app", "dist", "mcp.js")
    : path.join(app.getAppPath(), "dist", "mcp.js");
  return {
    command: process.execPath,
    args: [script],
    env: { ELECTRON_RUN_AS_NODE: "1", TAGWERK_DATA: app.getPath("userData") },
  };
}

export function isConfigured(): boolean {
  try {
    const root = JSON.parse(fs.readFileSync(configFile(), "utf8"));
    const entry = root?.mcpServers?.[SERVER_NAME];
    return !!entry && entry.command === process.execPath;
  } catch {
    return false;
  }
}

/** Trägt Tagwerk ein (vorhandene Einträge bleiben). Danach Claude Desktop neu starten. */
export function install(): { ok: boolean; message: string } {
  const file = configFile();
  let root: any = {};
  if (fs.existsSync(file)) {
    try {
      root = JSON.parse(fs.readFileSync(file, "utf8") || "{}");
    } catch {
      return { ok: false, message: "claude_desktop_config.json ist kein gültiges JSON. Tagwerk ändert die Datei nicht; bitte den Eintrag von Hand ergänzen (unten kopieren)." };
    }
  }
  root.mcpServers = { ...(root.mcpServers ?? {}), [SERVER_NAME]: serverEntry() };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(root, null, 2));
  return { ok: true, message: "Eingetragen. Claude Desktop ganz beenden (auch im Infobereich der Taskleiste) und neu öffnen." };
}

export function snippet(): string {
  return JSON.stringify({ mcpServers: { [SERVER_NAME]: serverEntry() } }, null, 2);
}

/** Für Claude Code: claude mcp add … */
export function claudeCodeCommand(): string {
  const entry = serverEntry();
  const env = Object.entries(entry.env).map(([k, v]) => `-e ${k}="${v}"`).join(" ");
  return `claude mcp add --scope user ${env} ${SERVER_NAME} -- "${entry.command}" "${entry.args[0]}"`;
}

/**
 * Startet Claude Code in einem Ordner: in der Claude-App (neue Code-Sitzung, Bitte vorausgefüllt), sonst in einem
 * PowerShell-Fenster mit dem Befehl „claude“.
 */
export async function openClaudeCode(folder: string, prompt: string | null): Promise<"app" | "terminal"> {
  if (app.getApplicationNameForProtocol("claude://")) {
    await shell.openExternal(claudeDesktopLink(prompt, folder));
    return "app";
  }
  const script = [
    `Set-Location -LiteralPath ${psQuote(folder)}`,
    "Clear-Host",
    "if (Get-Command claude -ErrorAction SilentlyContinue) {",
    `  claude${prompt ? ` ${psQuote(prompt)}` : ""}`,
    "} else {",
    "  Write-Host 'Claude Code ist auf diesem Rechner nicht installiert (Befehl „claude“ fehlt).'",
    "  Write-Host 'Installation: https://claude.ai/code'",
    "}",
  ].join("\r\n");
  const file = path.join(app.getPath("temp"), `Tagwerk Claude ${Date.now().toString(36)}.ps1`);
  // Mit BOM, damit Windows PowerShell die Umlaute richtig liest
  fs.writeFileSync(file, `﻿${script}\r\n`, "utf8");
  spawn("powershell.exe", ["-NoExit", "-ExecutionPolicy", "Bypass", "-File", file], {
    cwd: folder, detached: true, stdio: "ignore", windowsHide: false,
  }).unref();
  setTimeout(() => fs.rm(file, { force: true }, () => undefined), 60_000);
  return "terminal";
}
