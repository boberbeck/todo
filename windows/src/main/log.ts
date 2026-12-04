// Protokoll in eine Datei im Datenordner (wie AppLog auf dem Mac); die letzten Zeilen zeigt die App.
import fs from "node:fs";
import path from "node:path";

let file: string | null = null;

export function setLogFile(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, "tagwerk.log");
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 2_000_000) fs.renameSync(file, file + ".1");
  } catch {
    // egal
  }
}

export function log(level: "info" | "warning" | "error", area: string, message: string) {
  const line = `${new Date().toISOString().replace("T", " ").slice(0, 19)} ${level.toUpperCase()} [${area}] ${message}\n`;
  if (level !== "info") process.stderr.write(line);
  if (file) {
    try {
      fs.appendFileSync(file, line);
    } catch {
      // egal
    }
  }
}

export function tail(lines = 200): string {
  if (!file || !fs.existsSync(file)) return "";
  return fs.readFileSync(file, "utf8").split("\n").slice(-lines).join("\n");
}
