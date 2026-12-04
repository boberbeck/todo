// Claude Desktop für Windows: Tagwerk als MCP-Server eintragen (claude_desktop_config.json).
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";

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
