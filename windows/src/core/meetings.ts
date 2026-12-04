// Meetings mit Transkript (wie Meetings.swift auf dem Mac): Das Transkript liegt als Datei im Ordner des Kunden unter
// „Meetings“, damit Claude Code es dort findet; Aufgaben daraus verweisen über meetingID auf das Meeting.
import type { CalendarEvent, Meeting, UUID } from "./models";

/** Was das Meeting-Fenster zeigt: ein Termin oder ein schon gespeichertes Meeting. */
export interface MeetingContext {
  meetingID: UUID | null;
  eventID: string | null;
  title: string;
  start: number;
  end: number;
}

export const contextFromEvent = (event: CalendarEvent): MeetingContext => ({
  meetingID: null, eventID: event.id, title: event.showsTitle ? event.title || "Termin" : "Termin", start: event.start, end: event.end,
});

export const contextFromMeeting = (meeting: Meeting): MeetingContext => ({
  meetingID: meeting.id, eventID: meeting.eventID, title: meeting.title, start: meeting.start, end: meeting.end,
});

/** Das gespeicherte Meeting zu einem Fenster: über die ID oder den Termin. */
export function meetingFor(context: MeetingContext, meetings: Meeting[]): Meeting | undefined {
  if (context.meetingID) {
    const found = meetings.find((m) => m.id === context.meetingID);
    if (found) return found;
  }
  return context.eventID ? meetings.find((m) => m.eventID === context.eventID) : undefined;
}

export const MEETINGS_FOLDER = "Meetings";
export const INSTRUCTIONS_FILE = "CLAUDE.md";

/** Schräg- und Doppelpunkte, Windows-Sonderzeichen und Steuerzeichen raus, Leerraum zusammengefasst. */
export function clean(text: string): string {
  return text
    .replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
    .replace(/^[. ]+|[. ]+$/g, "");
}

/** Ordnername für einen Kunden. */
export function folderName(customerName: string): string {
  return clean(customerName) || "Kunde";
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** „2026-11-26 1400 Weekly Status Meeting - ceSA.md“: sortiert nach Datum, lesbar im Explorer. */
export function fileName(title: string, start: number): string {
  const d = new Date(start);
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
  let name = clean(title);
  if (name.length > 80) name = name.slice(0, 80).trim();
  return name ? `${stamp} ${name}.md` : `${stamp} Meeting.md`;
}

const clock = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Transkript als Markdown mit Kopf (Titel, Zeit, Kunde), so wie es im Kundenordner liegt. */
export function documentText(title: string, start: number, end: number, customerName: string | null, transcript: string): string {
  const d = new Date(start);
  const lines = [`# ${title}`, "", `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${clock(start)}–${clock(end)}`];
  if (customerName) lines.push(`Kunde: ${customerName}`);
  lines.push("", "## Transkript", "", transcript.trim(), "");
  return lines.join("\n");
}

/** Ist das ein WebVTT-Transkript (z. B. aus Teams)? */
export const isVTT = (text: string) => text.trim().replace(/^﻿/, "").startsWith("WEBVTT");

function decode(text: string): string {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

/** Eine Textzeile: Sprecher aus „<v Name>“, Text ohne Tags. */
function cue(line: string): { speaker: string | null; text: string } {
  const trimmed = line.trim();
  let speaker: string | null = null;
  const voice = trimmed.match(/^<v(?:\.[^\s>]+)?\s+([^>]+)>/);
  if (voice) speaker = voice[1].trim() || null;
  return { speaker, text: decode(trimmed.replace(/<[^>]*>/g, "")) };
}

/** WebVTT (Teams) → lesbarer Text: ohne Nummern und Zeitstempel, Sätze derselben Person in einem Absatz. */
export function plainTranscript(vtt: string): string {
  const normalized = vtt.replace(/\r\n?/g, "\n");
  const paragraphs: { speaker: string | null; text: string }[] = [];
  for (const block of normalized.split("\n\n")) {
    const lines = block.split("\n").filter((l) => l.length > 0);
    const timing = lines.findIndex((l) => l.includes("-->"));
    if (timing < 0) continue;
    for (const line of lines.slice(timing + 1)) {
      const { speaker, text } = cue(line);
      if (!text) continue;
      const last = paragraphs[paragraphs.length - 1];
      if (last && last.speaker === speaker) {
        // Teams wiederholt manchmal dieselbe Zeile
        if (last.text.endsWith(text)) continue;
        last.text += ` ${text}`;
      } else {
        paragraphs.push({ speaker, text });
      }
    }
  }
  return paragraphs.map((p) => (p.speaker ? `${p.speaker}: ${p.text}` : p.text)).join("\n\n");
}

/** Erste Fassung der CLAUDE.md für einen Kundenordner. */
export function claudeInstructions(customerName: string): string {
  return `# ${customerName}

Dieser Ordner gehört zum Kunden „${customerName}“. Aufgaben, Zeiten und Meetings verwaltet die App Tagwerk; du erreichst sie über den MCP-Server „tagwerk“.

## Meetings
- Transkripte liegen in \`${MEETINGS_FOLDER}/\` und in Tagwerk am Termin.
- „Neue Meetings?“: \`meetings\` mit kunde „${customerName}“ und nur_offen aufrufen und kurz auflisten.
- Aufgaben aus einem Meeting: Transkript mit \`meeting_transkript\` lesen, konkrete Aufgaben für mich vorschlagen (kurzer Titel, Schätzung, wenn klar; Aufgaben anderer nur als Notiz). Erst nach meinem Okay mit \`aufgabe_anlegen\` und dem Parameter \`meeting\` anlegen; Kunde und Verweis aufs Meeting kommen dann von selbst.
- Kommt nichts für mich heraus: \`meeting_erledigt\`.

## Arbeit an Aufgaben
- Vor der Arbeit an einer Tagwerk-Aufgabe \`timer_starten\`, danach \`timer_stoppen\`.
- Was erledigt wurde, als Bearbeitung mit \`aufgabe_aendern\` (Parameter beschreibung) eintragen: Das geht beim Tagesabschluss als Worklog ins Ticket.
- Technische Details zur Übergabe in die Notizen der Aufgabe schreiben.

## Über den Kunden
Ansprechpartner, Systeme, Zugänge (ohne Passwörter), Besonderheiten: hier ergänzen.
`;
}

/** Bitte an Claude Code für ein Meeting (wie auf dem Mac). */
export function meetingPrompt(meeting: Meeting): string {
  const d = new Date(meeting.start);
  const day = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  const id = meeting.id.slice(0, 8);
  return `Mach aus dem Meeting „${meeting.title}“ vom ${day} Aufgaben für mich: Lies das Transkript mit meeting_transkript (ID ${id}), ` +
    `schlag mir die Aufgaben vor und leg sie nach meinem Okay mit aufgabe_anlegen und meeting ${id} in Tagwerk an.`;
}

/** Streng kodiert: nur Buchstaben, Ziffern und „-._~“ bleiben. */
function encode(value: string): string {
  return Array.from(new TextEncoder().encode(value))
    .map((b) => (/[A-Za-z0-9\-._~]/.test(String.fromCharCode(b)) && b < 128 ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, "0")}`))
    .join("");
}

/** Link, der in der Claude-App eine neue Claude-Code-Sitzung öffnet: im Ordner, mit vorausgefüllter Bitte. */
export function claudeDesktopLink(prompt: string | null, folder: string | null): string {
  const parameters: string[] = [];
  if (prompt) parameters.push(`q=${encode(prompt.slice(0, 14_000))}`);
  if (folder) parameters.push(`folder=${encode(folder)}`);
  return `claude://code/new${parameters.length ? `?${parameters.join("&")}` : ""}`;
}

/** Text in einfachen Anführungszeichen für PowerShell. */
export const psQuote = (text: string) => `'${text.replace(/'/g, "''")}'`;
