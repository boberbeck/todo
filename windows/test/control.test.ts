// Steuerung fürs Stream Deck: Adressen, Antworten wie auf dem Mac, Plugin-Paket.
import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { ControlServer, parseRoute, type ControlHooks } from "../src/main/control";
import { Model } from "../src/main/model";
import { configScript, crc32, makePackage, zip } from "../src/main/streamdeck";

const TOKEN = "abcDEF123_-xyz";

describe("Adressen", () => {
  it("erkennt Status, Aufgaben, Aktionen und Starten mit Aufgabe", () => {
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/status`, TOKEN)).toEqual({ kind: "status" });
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/aufgaben`, TOKEN)).toEqual({ kind: "tasks" });
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/Timer?x=1`, TOKEN)).toEqual({ kind: "action", name: "timer", argument: null });
    expect(parseRoute("POST", `/tagwerk/${TOKEN}/pomodoro-weiter`, TOKEN)).toEqual({ kind: "action", name: "pomodoro-weiter", argument: null });
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/starten/ABC-123`, TOKEN)).toEqual({ kind: "action", name: "starten", argument: "ABC-123" });
  });

  it("lehnt falschen Schlüssel, Unbekanntes und andere Methoden ab", () => {
    expect(parseRoute("GET", `/tagwerk/falsch/status`, TOKEN)).toBeNull();
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/loeschen`, TOKEN)).toBeNull();
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/timer/x`, TOKEN)).toBeNull();
    expect(parseRoute("DELETE", `/tagwerk/${TOKEN}/status`, TOKEN)).toBeNull();
    expect(parseRoute("GET", `/tagwerk/${TOKEN}/status`, "")).toBeNull();
    expect(parseRoute("GET", `/anders/${TOKEN}/status`, TOKEN)).toBeNull();
  });
});

describe("Stream-Deck-Plugin", () => {
  it("schreibt config.js wie der Mac", () => {
    expect(configScript("k", 8766)).toContain('var TAGWERK_CONFIG = {"key":"k","port":8766};');
  });

  it("packt ein lesbares ZIP", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
    const files = [
      { name: "a/b.txt", data: Buffer.from("Hallo Stream Deck ".repeat(20)) },
      { name: "a/ü.json", data: Buffer.from("{}") },
    ];
    const archive = zip(files);
    // Lokale Einträge der Reihe nach lesen und entpacken
    let offset = 0;
    for (const file of files) {
      expect(archive.readUInt32LE(offset)).toBe(0x04034b50);
      const method = archive.readUInt16LE(offset + 8);
      const size = archive.readUInt32LE(offset + 18);
      const nameLength = archive.readUInt16LE(offset + 26);
      const name = archive.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
      const body = archive.subarray(offset + 30 + nameLength, offset + 30 + nameLength + size);
      const data = method === 8 ? zlib.inflateRawSync(body) : body;
      expect(name).toBe(file.name);
      expect(data.equals(file.data)).toBe(true);
      expect(archive.readUInt32LE(offset + 14)).toBe(crc32(file.data));
      offset += 30 + nameLength + size;
    }
    expect(archive.readUInt32LE(archive.length - 22)).toBe(0x06054b50);
    expect(archive.readUInt16LE(archive.length - 12)).toBe(2);
  });

  it("packt den Plugin-Ordner mit Schlüssel", () => {
    const source = path.join(__dirname, "..", "..", "StreamDeck", "de.tagwerk.sdPlugin");
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "tagwerk-sd-"));
    const file = makePackage(source, "geheim", 8799, out);
    const archive = fs.readFileSync(file);
    const text = archive.toString("latin1");
    expect(text).toContain("de.tagwerk.sdPlugin/manifest.json");
    expect(text).toContain("de.tagwerk.sdPlugin/layouts/canvas.json");
    expect(text.split("de.tagwerk.sdPlugin/config.js").length - 1).toBe(2); // einmal lokal, einmal im Verzeichnis
    const manifest = JSON.parse(fs.readFileSync(path.join(source, "manifest.json"), "utf8"));
    expect(manifest.OS.map((o: { Platform: string }) => o.Platform)).toEqual(["mac", "windows"]);
  });
});

describe("Steuerungsserver", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tagwerk-control-"));
  const secrets: Record<string, string> = {};
  const model = new Model({
    dataDir: dir,
    version: "test",
    fetch: async () => { throw new Error("offline"); },
    getSecret: (n) => secrets[n] ?? null,
    setSecret: (n, v) => { secrets[n] = v; },
    notify: () => undefined,
    log: () => undefined,
    changed: () => undefined,
    claudeConfigured: () => false,
  });
  const calls: string[] = [];
  const hooks: ControlHooks = {
    music: () => ({ state: "spielt", source: "Spotify", title: "Weightless", artist: "Marconi Union", canSkip: true }),
    musicToggle: () => calls.push("musik"),
    musicNext: () => calls.push("weiter"),
    showMain: (route) => calls.push(`zeigen ${route ?? ""}`),
    showCapture: () => calls.push("erfassen"),
    logTime: () => calls.push("nachtragen"),
  };
  const port = 18766 + Math.floor(Math.random() * 1000);
  const server = new ControlServer(model, hooks, () => TOKEN, () => undefined);
  server.start(port);
  afterAll(() => {
    server.stop();
    model.store.close();
  });
  const get = async (route: string) => {
    for (let i = 0; i < 20 && !server.status; i++) await new Promise((r) => setTimeout(r, 25));
    const response = await fetch(`http://127.0.0.1:${port}/tagwerk/${TOKEN}/${route}`);
    return { code: response.status, body: response.status === 200 ? await response.json() : null };
  };

  it("startet eine Aufgabe, zeigt sie im Status und stoppt sie", async () => {
    const task = model.addTask("Firewall-Regeln prüfen", { plannedDate: model.today })!;
    const list = await get("aufgaben");
    expect(list.body.aufgaben.some((a: { id: string; art: string }) => a.id === task.id && a.art === "heute")).toBe(true);

    const started = await get(`starten/${task.id}`);
    expect(started.body).toEqual({ ok: true, meldung: "Läuft: Firewall-Regeln prüfen" });
    const status = await get("status");
    expect(status.body.laeuft).toBe(true);
    expect(status.body.aufgabe).toBe("Firewall-Regeln prüfen");
    expect(status.body.aufgabe_id).toBe(task.id);
    expect(status.body.musik).toBe("spielt");
    expect(status.body.titel).toBe("Weightless");
    expect(status.body.kuenstler).toBe("Marconi Union");
    expect(typeof status.body.heute_ziel_sekunden).toBe("number");

    const stopped = await get("stopp");
    expect(stopped.body.ok).toBe(true);
    expect((await get("status")).body.laeuft).toBe(false);
  });

  it("führt Aktionen aus und lehnt Unbekanntes ab", async () => {
    expect((await get("musik")).body.ok).toBe(true);
    expect((await get("weiter")).body.ok).toBe(true);
    expect((await get("planen")).body.ok).toBe(true);
    expect((await get("nachtragen")).body.ok).toBe(true);
    expect(calls).toEqual(expect.arrayContaining(["musik", "weiter", "zeigen /planning", "nachtragen"]));
    const pomodoro = await get("pomodoro");
    expect(pomodoro.body.meldung).toBe("Pomodoro an");
    expect((await get("status")).body.pomodoro_an).toBe(true);
    expect((await get("starten/UNBEKANNT")).body.ok).toBe(false);
    expect((await get("formatieren")).code).toBe(404);
    const wrong = await fetch(`http://127.0.0.1:${port}/tagwerk/falsch/status`);
    expect(wrong.status).toBe(404);
  });
});
