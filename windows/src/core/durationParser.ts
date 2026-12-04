// „Angebot schreiben 1h30“ → Titel und Schätzung in Minuten.
export function splitTitle(raw: string): { title: string; minutes: number | null } {
  const trimmed = raw.trim();
  const space = trimmed.lastIndexOf(" ");
  if (space < 0) return { title: trimmed, minutes: null };
  const last = trimmed.slice(space + 1);
  const rest = trimmed.slice(0, space).trim();
  const minutes = minutesFrom(last);
  if (!rest || minutes === null || minutes <= 0) return { title: trimmed, minutes: null };
  return { title: rest, minutes };
}

export function minutesFrom(token: string): number | null {
  const text = token.toLowerCase().replace(/,/g, ".");
  if (!text) return null;
  if (text.includes(":")) {
    const parts = text.split(":");
    if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) return null;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    return m < 60 ? h * 60 + m : null;
  }
  if (text.includes("h")) {
    const index = text.indexOf("h");
    const head = text.slice(0, index);
    if (!/^\d+(\.\d+)?$/.test(head)) return null;
    let minutes = Math.round(Number(head) * 60);
    let tail = text.slice(index + 1);
    if (tail.endsWith("min")) tail = tail.slice(0, -3);
    else if (tail.endsWith("m")) tail = tail.slice(0, -1);
    if (tail) {
      if (!/^\d+$/.test(tail)) return null;
      const extra = Number(tail);
      if (extra >= 60) return null;
      minutes += extra;
    }
    return minutes;
  }
  let number = text;
  if (number.endsWith("min")) number = number.slice(0, -3);
  else if (number.endsWith("m")) number = number.slice(0, -1);
  else return null;
  return /^\d+$/.test(number) ? Number(number) : null;
}
