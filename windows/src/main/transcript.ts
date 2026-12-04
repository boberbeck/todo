// Transkripte aus Dateien lesen: Teams-VTT, Word (.docx), HTML, Text oder Markdown.
import zlib from "node:zlib";

/** Eine Datei aus einem ZIP-Archiv (Word-Dateien sind ZIPs), oder null. */
export function unzipEntry(archive: Buffer, wanted: string): Buffer | null {
  let end = -1;
  for (let i = archive.length - 22; i >= Math.max(0, archive.length - 65_557); i--) {
    if (archive.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const count = archive.readUInt16LE(end + 10);
  let offset = archive.readUInt32LE(end + 16);
  for (let n = 0; n < count && offset + 46 <= archive.length; n++) {
    if (archive.readUInt32LE(offset) !== 0x02014b50) return null;
    const method = archive.readUInt16LE(offset + 10);
    const size = archive.readUInt32LE(offset + 20);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const local = archive.readUInt32LE(offset + 42);
    const name = archive.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (name === wanted) {
      const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
      const body = archive.subarray(start, start + size);
      return method === 8 ? zlib.inflateRawSync(body) : method === 0 ? Buffer.from(body) : null;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Text aus word/document.xml: Absätze, Tabulatoren und Zeilenumbrüche bleiben. */
export function docxText(xml: string): string {
  return decodeEntities(
    xml
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  ).replace(/\n{3,}/g, "\n\n").trim();
}

function htmlText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  ).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Text in UTF-8 oder UTF-16 (Teams speichert manchmal mit BOM). */
export function plainText(data: Buffer): string {
  if (data[0] === 0xff && data[1] === 0xfe) return data.subarray(2).toString("utf16le");
  if (data[0] === 0xfe && data[1] === 0xff) return Buffer.from(data.subarray(2)).swap16().toString("utf16le");
  const text = data.toString("utf8");
  // Kein gültiges UTF-8: als Windows-1252/Latin-1 lesen
  return text.includes("�") ? data.toString("latin1") : text.replace(/^﻿/, "");
}

export function transcriptText(name: string, data: Buffer): string {
  const extension = name.toLowerCase().split(".").pop() ?? "";
  if (extension === "docx") {
    const xml = unzipEntry(data, "word/document.xml");
    if (!xml) throw new Error(`„${name}“ ließ sich nicht als Word-Datei lesen.`);
    return docxText(xml.toString("utf8"));
  }
  if (extension === "doc" || extension === "rtf" || extension === "pdf") {
    throw new Error(`„${name}“: Bitte als .docx, .vtt oder Text speichern (oder den Text kopieren und „Text aus der Zwischenablage“ nehmen).`);
  }
  const text = plainText(data);
  return extension === "html" || extension === "htm" ? htmlText(text) : text;
}
