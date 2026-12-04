// Kleine Bausteine der Oberfläche: Schalter, Dialog, Kontextmenü, Kundenpunkt, Symbole.
import { useEffect, useRef, type ReactNode } from "react";
import type { Customer, TaskItem, UUID } from "../../core/models";
import { customerColor } from "../../shared/settings";

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" className={`switch ${on ? "on" : ""}`} aria-pressed={on} aria-label={label} onClick={() => onChange(!on)} />
  );
}

export function Dialog({ title, onClose, children, width }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" style={width ? { width: `min(${width}px, calc(100vw - 40px))` } : undefined} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export interface MenuItem {
  label: string;
  action?: () => void;
  separator?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const left = Math.min(x, window.innerWidth - 240);
  const top = Math.min(y, window.innerHeight - items.length * 32 - 20);
  return (
    <div className="menu" ref={ref} style={{ left, top }}>
      {items.map((item, i) =>
        item.separator ? <hr key={i} /> : (
          <button key={i} disabled={item.disabled} style={item.danger ? { color: "var(--danger)" } : item.disabled ? { opacity: 0.4 } : undefined}
            onClick={() => { onClose(); item.action?.(); }}>{item.label}</button>
        ),
      )}
    </div>
  );
}

export function CustomerDot({ customer, size = 7 }: { customer: Customer | undefined; size?: number }) {
  if (!customer) return null;
  return <span className="dot" style={{ width: size, height: size, background: customerColor(customer.colorIndex) }} />;
}

export function customerOf(customers: Customer[], id: UUID | null | undefined): Customer | undefined {
  return id ? customers.find((c) => c.id === id) : undefined;
}

export function taskOf(tasks: TaskItem[], id: UUID | null | undefined): TaskItem | undefined {
  return id ? tasks.find((t) => t.id === id) : undefined;
}

/** Schlichte Linien-Symbole (eigene, damit nichts nachgeladen werden muss). */
export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "play": return <svg {...p}><path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none" /></svg>;
    case "stop": return <svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" /></svg>;
    case "pause": return <svg {...p}><path d="M8 5v14M16 5v14" /></svg>;
    case "check": return <svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
    case "info": return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>;
    case "plus": return <svg {...p}><path d="M12 5v14M5 12h14" /></svg>;
    case "next": return <svg {...p}><path d="M6 5l9 7-9 7zM18 5v14" /></svg>;
    case "cup": return <svg {...p}><path d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5z" /><path d="M16 11h2a2 2 0 010 4h-2" /><path d="M8 3v3M12 3v3" /></svg>;
    case "list": return <svg {...p}><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg>;
    case "music": return <svg {...p}><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>;
    case "ticket": return <svg {...p}><path d="M4 7h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4z" /></svg>;
    case "chevL": return <svg {...p}><path d="M15 5l-7 7 7 7" /></svg>;
    case "chevR": return <svg {...p}><path d="M9 5l7 7-7 7" /></svg>;
    case "x": return <svg {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>;
    case "doc": return <svg {...p}><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>;
    case "circle": return <svg {...p}><circle cx="12" cy="12" r="8" /></svg>;
    case "people": return <svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0112 0" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.5a5 5 0 015 5.5" /></svg>;
    case "sun": return <svg {...p}><path d="M5 16a7 7 0 0114 0z" fill="currentColor" stroke="none" /><path d="M3 18h18M12 4v2M5.6 7.6l1.4 1.4M18.4 7.6L17 9" /></svg>;
    default: return <svg {...p}><circle cx="12" cy="12" r="3" /></svg>;
  }
}
