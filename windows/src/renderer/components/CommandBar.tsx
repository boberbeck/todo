// Strg+K: eine Zeile für alles. Darunter steht, was ↵ macht (↑↓ wählt, Esc schließt).
import { useEffect, useMemo, useState } from "react";
import * as D from "../../core/localDate";
import { DESTINATIONS, suggestions, type CommandAction } from "../../core/quickCommand";
import { trackedOn } from "../../core/timeMath";
import { running } from "../../core/timerLogic";
import type { AppState } from "../../shared/state";
import { call } from "../api";

export async function perform(action: CommandAction, go: (route: string) => void) {
  const now = Date.now();
  const today = D.today(now);
  switch (action.kind) {
    case "start": return call("startTimer", action.id);
    case "startNew": {
      const id = await call("addTask", action.title, { plannedDate: today, customerID: action.customerID });
      if (id) await call("startTimer", id);
      return;
    }
    case "startSince": {
      const id = action.taskID ?? (await call("addTask", action.title, { plannedDate: today, customerID: action.customerID }));
      if (id) await call("startTimerSince", id, action.since);
      return;
    }
    case "log":
      if (action.taskID) return call("addEntry", action.taskID, now - action.minutes * 60_000, now, "");
      return call("addEntryWithNewTask", action.title, now - action.minutes * 60_000, now, action.customerID);
    case "add": {
      const id = await call("addTask", action.title, { plannedDate: action.day, customerID: action.customerID });
      if (id && action.estimateMinutes) await call("updateTask", id, { estimateMinutes: action.estimateMinutes });
      return;
    }
    case "stop": return call("stopTimer");
    case "complete": return call("complete", action.id);
    case "focus": await call("focus", action.id); return go("/focus");
    case "switchRunning": return call("switchTask", action.id);
    case "startLunch": return call("startBreak");
    case "endLunch": return call("endBreak", true);
    case "open": return go(DESTINATIONS[action.destination].route);
    case "absent": return call("addAbsence", action.absence, action.from, action.through, action.halfDay, "");
  }
}

export function CommandBar({ state, onClose, go }: { state: AppState; onClose: () => void; go: (route: string) => void }) {
  const [text, setText] = useState("");
  const [index, setIndex] = useState(0);
  const now = Date.now();
  const today = D.today(now);
  const list = useMemo(() => suggestions(text, {
    tasks: state.data.tasks,
    customers: state.data.customers,
    today,
    now,
    runningTaskID: running(state.data.entries)?.taskID ?? null,
    lunchRunning: state.data.breaks.some((b) => b.end === null),
    absentToday: state.data.absences.some((a) => a.day === today),
    trackedTodayMs: trackedOn(today, state.data.entries, now),
  }), [text, state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setIndex(0), [text]);
  const run = async (i: number) => {
    const item = list[i];
    if (!item) return;
    onClose();
    await perform(item.action, go);
  };
  return (
    <div className="overlay" style={{ placeItems: "start center", paddingTop: "12vh" }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" style={{ width: "min(640px, calc(100vw - 40px))", padding: 10 }}>
        <input className="field" autoFocus value={text} style={{ fontSize: 17, padding: "12px 14px" }}
          placeholder="Was tust du? z. B. „vpn“, „45m Telefonat Müller“, „krank“, „seit 9:30 Angebot“"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex(Math.min(list.length - 1, index + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIndex(Math.max(0, index - 1)); }
            if (e.key === "Enter") void run(index);
          }} />
        <div style={{ marginTop: 6 }}>
          {list.map((s, i) => (
            <div key={s.id} onMouseEnter={() => setIndex(i)} onClick={() => run(i)}
              style={{ padding: "8px 12px", borderRadius: 8, cursor: "pointer", background: i === index ? "var(--raised)" : undefined }}>
              <div style={{ color: i === index ? "var(--text)" : "var(--secondary)" }}>{s.title}</div>
              <div className="faint small">{s.detail}</div>
            </div>
          ))}
        </div>
        <div className="faint small" style={{ padding: "6px 12px 2px" }}>↵ ausführen · ↑↓ wählen · Esc schließen</div>
      </div>
    </div>
  );
}
