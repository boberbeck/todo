const NAMED: Record<string, string> = {
  "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'",
  "&auml;": "ä", "&ouml;": "ö", "&uuml;": "ü", "&Auml;": "Ä", "&Ouml;": "Ö", "&Uuml;": "Ü", "&szlig;": "ß",
};

export function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  let result = text;
  for (const [entity, value] of Object.entries(NAMED)) result = result.split(entity).join(value);
  return result.replace(/&#(x[0-9a-f]{1,6}|\d{1,7});/gi, (_, body: string) => {
    const code = body[0].toLowerCase() === "x" ? Number.parseInt(body.slice(1), 16) : Number.parseInt(body, 10);
    try {
      return String.fromCodePoint(code);
    } catch {
      return "";
    }
  });
}

/** HTML in schlichten Text (Ticketbeschreibungen aus ManageEngine). */
export function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
