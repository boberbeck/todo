// Schnell erfassen: kleines Fenster von überall (Strg+Alt+Leertaste). ↵ = Eingang, Strg+↵ = heute.
import { useState } from "react";
import * as D from "../../core/localDate";
import { call } from "../api";

export function Capture() {
  const [text, setText] = useState("");
  const add = async (today: boolean) => {
    if (!text.trim()) return;
    await call("addTask", text.trim(), today ? { plannedDate: D.today() } : {});
    setText("");
    void call("closeCapture");
  };
  return (
    <div className="capture">
      <div className="muted small">Schnell erfassen · ↵ Eingang · Strg+↵ heute · Esc schließt</div>
      <input className="field" autoFocus value={text} placeholder="Neue Aufgabe, z. B. „Rückruf Müller 15m“"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void add(e.ctrlKey);
          if (e.key === "Escape") void call("closeCapture");
        }} />
    </div>
  );
}
