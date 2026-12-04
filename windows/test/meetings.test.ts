// Meetings mit Transkript: Dateinamen, Teams-VTT, Word-Dateien, Ablage im Kundenordner und die Claude-Werkzeuge.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as MT from "../src/core/meetings";
import { Model } from "../src/main/model";
import { zip } from "../src/main/streamdeck";
import { plainText, transcriptText } from "../src/main/transcript";
import { TagwerkTools } from "../src/mcp/tools";

const start = new Date(2026, 10, 26, 14, 0).getTime();
const end = new Date(2026, 10, 26, 15, 0).getTime();

describe("Meeting-Dateien", () => {
  it("baut lesbare Datei- und Ordnernamen", () => {
    expect(MT.fileName("Weekly: Status / ceSA?", start)).toBe("2026-11-26 1400 Weekly Status ceSA.md");
    expect(MT.fileName("   ", start)).toBe("2026-11-26 1400 Meeting.md");
    expect(MT.folderName("ACME <GmbH>.")).toBe("ACME GmbH");
    expect(MT.folderName("***")).toBe("Kunde");
  });

  it("macht aus Teams-VTT Absätze je Person", () => {
    const vtt = "WEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.000\r\n<v Max Muster>Hallo zusammen.</v>\r\n\r\n2\r\n00:00:03.000 --> 00:00:05.000\r\n<v Max Muster>Kurz zum Stand.</v>\r\n\r\n3\r\n00:00:05.000 --> 00:00:06.000\r\n<v Max Muster>Kurz zum Stand.</v>\r\n\r\n4\r\n00:00:06.000 --> 00:00:08.000\r\n<v.loud Erika Beispiel>Firewall &amp; VPN sind durch.</v>\r\n";
    expect(MT.isVTT(vtt)).toBe(true);
    expect(MT.plainTranscript(vtt)).toBe("Max Muster: Hallo zusammen. Kurz zum Stand.\n\nErika Beispiel: Firewall & VPN sind durch.");
  });

  it("schreibt Kopf und Transkript", () => {
    const doc = MT.documentText("Weekly", start, end, "ceSA", "  Text  ");
    expect(doc).toBe("# Weekly\n\n26.11.2026, 14:00–15:00\nKunde: ceSA\n\n## Transkript\n\nText\n");
  });

  it("baut den Link für Claude Code streng kodiert", () => {
    expect(MT.claudeDesktopLink("Aufgaben & mehr: ä", "C:\\Kunden\\ceSA")).toBe(
      "claude://code/new?q=Aufgaben%20%26%20mehr%3A%20%C3%A4&folder=C%3A%5CKunden%5CceSA",
    );
    expect(MT.psQuote("it's")).toBe("'it''s'");
  });

  it("liest Word-Dateien, UTF-16 und HTML", () => {
    const xml = '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Max:</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">Hallo &amp; willkommen</w:t></w:r></w:p><w:p><w:r><w:t>Zweiter Absatz</w:t></w:r></w:p></w:body></w:document>';
    const docx = zip([{ name: "[Content_Types].xml", data: Buffer.from("<Types/>") }, { name: "word/document.xml", data: Buffer.from(xml) }]);
    expect(transcriptText("Besprechung.docx", docx)).toBe("Max:\tHallo & willkommen\nZweiter Absatz");
    expect(plainText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Grüße", "utf16le")]))).toBe("Grüße");
    expect(transcriptText("a.html", Buffer.from("<p>Eins</p><p>Zwei &amp; drei</p>"))).toBe("Eins\nZwei & drei");
    expect(() => transcriptText("alt.doc", Buffer.from("x"))).toThrow(/docx/);
  });
});

describe("Meetings in Tagwerk und für Claude", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tagwerk-meetings-"));
  const model = new Model({
    dataDir: dir, version: "test", fetch: async () => { throw new Error("offline"); },
    getSecret: () => null, setSecret: () => undefined, notify: () => undefined, log: () => undefined,
    changed: () => undefined, claudeConfigured: () => false,
  });
  model.updateSettings({ customerFoldersBase: path.join(dir, "Kunden") });
  const customer = model.addCustomer("ceSA")!;
  const context: MT.MeetingContext = { meetingID: null, eventID: "outlook:abc@1", title: "Weekly Status", start, end };

  it("legt das Transkript im Kundenordner ab, mit CLAUDE.md", () => {
    const file = model.storeTranscript(context, customer.id, "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Max>Backup prüfen bis Freitag.</v>\n");
    expect(file).toBe(path.join(dir, "Kunden", "ceSA", "Meetings", "2026-11-26 1400 Weekly Status.md"));
    expect(fs.readFileSync(file, "utf8")).toContain("Max: Backup prüfen bis Freitag.");
    expect(fs.readFileSync(path.join(dir, "Kunden", "ceSA", "CLAUDE.md"), "utf8")).toContain("meeting_transkript");
    expect(model.data.customers.find((c) => c.id === customer.id)?.folderPath).toBe(path.join(dir, "Kunden", "ceSA"));
    const meeting = MT.meetingFor(context, model.data.meetings)!;
    expect(meeting.customerID).toBe(customer.id);
    expect(meeting.transcriptPath).toBe(file);
    // Für den nächsten Termin mit demselben Titel ist der Kunde schon gewählt
    expect(model.suggestedMeetingCustomer({ ...context, eventID: "outlook:abc@2" })).toBe(customer.id);
    expect(() => model.storeTranscript(context, customer.id, "   ")).toThrow(/leer/);
  });

  it("Claude listet, liest und legt Aufgaben aus dem Meeting an", () => {
    const tools = new TagwerkTools(model.store, () => end + 3_600_000);
    const meeting = MT.meetingFor(context, model.data.meetings)!;
    const id = meeting.id.slice(0, 8);
    expect(tools.call("meetings", { nur_offen: true })).toContain(`[${id}] Weekly Status`);
    const transcript = tools.call("meeting_transkript", { id: "weekly" });
    expect(transcript).toContain("Backup prüfen bis Freitag.");
    expect(transcript).toContain("Kunde: ceSA");
    expect(tools.call("aufgabe_anlegen", { titel: "Backup prüfen 30m", meeting: id, datum: "morgen" })).toContain("Kunde: ceSA");
    const data = model.store.load();
    const task = data.tasks.find((t) => t.title === "Backup prüfen")!;
    expect(task.meetingID).toBe(meeting.id);
    expect(task.customerID).toBe(customer.id);
    expect(data.meetings.find((m) => m.id === meeting.id)?.processedAt).not.toBeNull();
    expect(tools.call("meetings", { nur_offen: true })).toBe("Keine offenen Meetings.");
    expect(() => tools.call("meeting_transkript", { id: "gibtsnicht" })).toThrow(/Kein Meeting/);
  });
});
