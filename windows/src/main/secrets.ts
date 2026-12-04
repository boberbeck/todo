// Zugangsdaten (ManageEngine-Schlüssel …) verschlüsselt mit Windows (DPAPI über Electrons safeStorage).
import fs from "node:fs";
import path from "node:path";
import { safeStorage } from "electron";

export class Secrets {
  private cache: Record<string, string> | null = null;

  constructor(private file: string) {}

  private load(): Record<string, string> {
    if (this.cache) return this.cache;
    try {
      const raw = fs.readFileSync(this.file);
      const text = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8");
      this.cache = JSON.parse(text);
    } catch {
      this.cache = {};
    }
    return this.cache!;
  }

  get(name: string): string | null {
    return this.load()[name] || null;
  }

  set(name: string, value: string) {
    const all = { ...this.load() };
    if (value) all[name] = value;
    else delete all[name];
    this.cache = all;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const text = JSON.stringify(all);
    fs.writeFileSync(this.file, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : Buffer.from(text, "utf8"));
  }
}
