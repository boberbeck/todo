// Das Tagwerk-Plugin für die Stream-Deck-App (dasselbe wie auf dem Mac): liegt im Installer und wird beim Installieren
// mit Schlüssel und Port dieses Rechners (config.js) zu einer .streamDeckPlugin-Datei gepackt (ZIP mit dem Ordner).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

export const FOLDER_NAME = "de.tagwerk.sdPlugin";

/** Hier legt die Stream-Deck-App unter Windows installierte Plugins ab. */
export function installedFolder(): string {
  const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "Elgato", "StreamDeck", "Plugins", FOLDER_NAME);
}

export const isInstalled = () => fs.existsSync(path.join(installedFolder(), "manifest.json"));

/** Im Installer unter resources/streamdeck, beim Entwickeln direkt aus dem Projekt. */
export function bundledFolder(appPath: string, resourcesPath: string): string | null {
  const candidates = [
    path.join(resourcesPath, "streamdeck", FOLDER_NAME),
    path.join(appPath, "..", "StreamDeck", FOLDER_NAME),
  ];
  return candidates.find((c) => fs.existsSync(path.join(c, "manifest.json"))) ?? null;
}

/** Gleicher Inhalt wie auf dem Mac (Schlüssel sortiert), damit das Plugin beides liest. */
export function configScript(token: string, port: number): string {
  return `// Von Tagwerk beim Installieren geschrieben: Schlüssel und Port für diesen Rechner.\nvar TAGWERK_CONFIG = ${JSON.stringify({ key: token, port })};\n`;
}

// ZIP selbst schreiben (Windows hat kein zip-Programm, PowerShell wäre langsam)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const time = 0, date = (2024 - 1980) << 9 | 1 << 5 | 1; // feste Zeit: gleiche Eingabe, gleiche Datei
  for (const file of files) {
    const name = Buffer.from(file.name.replace(/\\/g, "/"), "utf8");
    const packed = zlib.deflateRawSync(file.data);
    const stored = packed.length >= file.data.length;
    const body = stored ? file.data : packed;
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // Namen in UTF-8
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, body);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt16LE(time, 12);
    entry.writeUInt16LE(date, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(file.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += local.length + name.length + body.length;
  }
  const centralSize = central.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...central, end]);
}

function collect(folder: string, prefix: string): { name: string; data: Buffer }[] {
  const result: { name: string; data: Buffer }[] = [];
  for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === ".DS_Store") continue;
    const full = path.join(folder, entry.name);
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) result.push(...collect(full, name));
    else result.push({ name, data: fs.readFileSync(full) });
  }
  return result;
}

/** Packt das Plugin mit Schlüssel und Port; gibt den Pfad der .streamDeckPlugin-Datei zurück. */
export function makePackage(source: string, token: string, port: number, outDir = os.tmpdir()): string {
  const files = collect(source, FOLDER_NAME).filter((f) => f.name !== `${FOLDER_NAME}/config.js`);
  files.push({ name: `${FOLDER_NAME}/config.js`, data: Buffer.from(configScript(token, port), "utf8") });
  const file = path.join(outDir, "Tagwerk.streamDeckPlugin");
  fs.writeFileSync(file, zip(files));
  return file;
}

/** Ist das Plugin schon installiert, bekommt es Schlüssel und Port auch ohne neue Installation. */
export function syncInstalledConfig(token: string, port: number): boolean {
  if (!isInstalled()) return false;
  const file = path.join(installedFolder(), "config.js");
  const script = configScript(token, port);
  try {
    if (fs.readFileSync(file, "utf8") === script) return false;
  } catch {
    // noch keine config.js
  }
  fs.writeFileSync(file, script, "utf8");
  return true;
}
