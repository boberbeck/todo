// Outlook unter Windows ohne App-Registrierung: Tagwerk fragt die klassische Outlook-App auf diesem Rechner über COM
// (PowerShell) nach Terminen, markierten Mails und der gerade ausgewählten Mail. Das neue Outlook kann das nicht;
// dafür bleibt später die Anmeldung bei Microsoft 365 (wie auf dem Mac).
import { execFile } from "node:child_process";
import type { CalendarEvent } from "../core/models";

export interface OutlookMail {
  id: string;
  subject: string;
  from: string;
  received: number;
}

const PRELUDE = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
try { $ol = [Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application') } catch { $ol = $null }
if (-not $ol) { if ($env:TAGWERK_START_OUTLOOK -eq '1') { $ol = New-Object -ComObject Outlook.Application } else { '{"error":"Outlook ist nicht geöffnet."}'; exit } }
$ns = $ol.GetNamespace('MAPI')
function Ms($d) { [int64](([DateTimeOffset]$d).ToUnixTimeMilliseconds()) }
`;

function powershell(script: string, env: Record<string, string> = {}, timeout = 25_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (process.platform !== "win32") {
      reject(new Error("Outlook gibt es nur unter Windows."));
      return;
    }
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { timeout, windowsHide: true, encoding: "utf8", maxBuffer: 20 * 1024 * 1024, env: { ...process.env, ...env } }, (error, stdout, stderr) => {
        if (error) reject(new Error((stderr || error.message).trim().split("\n").slice(-3).join(" ")));
        else resolve(stdout.trim());
      });
  });
}

function parse(output: string): any {
  const data = JSON.parse(output || "[]");
  if (data && !Array.isArray(data) && data.error) throw new Error(data.error);
  return Array.isArray(data) ? data : data ? [data] : [];
}

/** Termine aus dem Standardkalender zwischen zwei Zeitpunkten (Serien aufgelöst). */
export async function events(from: number, to: number, startOutlook = false): Promise<CalendarEvent[]> {
  const script = PRELUDE + `
$from = [DateTimeOffset]::FromUnixTimeMilliseconds(${Math.round(from)}).LocalDateTime
$to = [DateTimeOffset]::FromUnixTimeMilliseconds(${Math.round(to)}).LocalDateTime
$items = $ns.GetDefaultFolder(9).Items
$items.IncludeRecurrences = $true
$items.Sort('[Start]')
$filter = "[Start] < '" + $to.ToString('g') + "' AND [End] > '" + $from.ToString('g') + "'"
$list = @()
foreach ($i in $items.Restrict($filter)) {
  if ($i.MeetingStatus -eq 5 -or $i.MeetingStatus -eq 7) { continue }
  $list += [pscustomobject]@{ id = ($i.GlobalAppointmentID + '@' + (Ms $i.Start)); title = [string]$i.Subject; start = (Ms $i.Start); end = (Ms $i.End); allDay = [bool]$i.AllDayEvent; private = ($i.Sensitivity -ge 2); busy = [int]$i.BusyStatus }
  if ($list.Count -gt 400) { break }
}
ConvertTo-Json -InputObject @($list) -Compress -Depth 3
`;
  const rows = parse(await powershell(script, startOutlook ? { TAGWERK_START_OUTLOOK: "1" } : {}));
  return rows
    .filter((r: any) => r.busy !== 0 || r.title)
    .map((r: any) => ({
      id: `outlook:${r.id}`,
      title: r.title ?? "",
      start: Number(r.start),
      end: Number(r.end),
      isAllDay: !!r.allDay,
      calendarID: "outlook",
      calendarTitle: "Outlook",
      showsTitle: !r.private,
    }));
}

const MAIL_FIELDS = `[pscustomobject]@{ id = [string]$m.EntryID; subject = [string]$m.Subject; from = [string]$m.SenderName; received = (Ms $m.ReceivedTime) }`;

/** Markierte (zur Nachverfolgung gekennzeichnete) Mails im Posteingang. */
export async function flaggedMails(): Promise<OutlookMail[]> {
  const script = PRELUDE + `
$list = @()
foreach ($m in $ns.GetDefaultFolder(6).Items.Restrict("[FlagStatus] = 2")) { if ($m.Class -eq 43) { $list += ${MAIL_FIELDS} } ; if ($list.Count -gt 200) { break } }
ConvertTo-Json -InputObject @($list) -Compress -Depth 3
`;
  return parse(await powershell(script)).map((r: any) => ({ id: r.id, subject: r.subject, from: r.from, received: Number(r.received) }));
}

/** Die gerade in Outlook ausgewählten Mails (für „Mail aus Outlook übernehmen“). */
export async function selectedMails(): Promise<OutlookMail[]> {
  const script = PRELUDE + `
$list = @()
$explorer = $ol.ActiveExplorer()
if ($explorer) { foreach ($m in $explorer.Selection) { if ($m.Class -eq 43) { $list += ${MAIL_FIELDS} } } }
ConvertTo-Json -InputObject @($list) -Compress -Depth 3
`;
  return parse(await powershell(script)).map((r: any) => ({ id: r.id, subject: r.subject, from: r.from, received: Number(r.received) }));
}

/** Öffnet eine Mail in Outlook. */
export async function openMail(entryID: string): Promise<void> {
  const safe = entryID.replace(/[^A-Fa-f0-9]/g, "");
  await powershell(PRELUDE + `$ns.GetItemFromID('${safe}').Display()`);
}
