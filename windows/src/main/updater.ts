// Automatische Updates aus dem Release „aktuell-windows“ (wie auf dem Mac): stündlich prüfen, Installer laden und
// still ausführen, sobald gerade nichts los ist. Das Repository ist privat: dafür ein GitHub-Schlüssel, der nur lesen darf.
import { app, net } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

declare const __BUILD_COMMIT__: string;
export const BUILD_COMMIT: string = typeof __BUILD_COMMIT__ === "string" ? __BUILD_COMMIT__ : "lokal";
const REPOSITORY = "boberbeck/todo";
const TAG = "aktuell-windows";

export interface UpdateState {
  current: string;
  available: { commit: string; publishedAt: string | null; changes: string[] } | null;
  status: string | null;
  checking: boolean;
  installing: boolean;
  lastCheck: number | null;
}

export class Updater {
  state: UpdateState = { current: BUILD_COMMIT, available: null, status: null, checking: false, installing: false, lastCheck: null };
  private assetURL: string | null = null;

  constructor(private token: () => string | null, private changed: () => void, private log: (level: "info" | "warning" | "error", message: string) => void) {}

  private headers(accept = "application/vnd.github+json"): Record<string, string> {
    const headers: Record<string, string> = { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Tagwerk" };
    const token = this.token();
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  async check(): Promise<void> {
    if (this.state.checking || this.state.installing) return;
    this.state.checking = true;
    this.state.lastCheck = Date.now();
    this.changed();
    try {
      const response = await net.fetch(`https://api.github.com/repos/${REPOSITORY}/releases/tags/${TAG}`, { headers: this.headers() });
      if (response.status === 404) {
        throw new Error(this.token()
          ? "Release nicht gefunden oder der Schlüssel darf das Repository nicht lesen (Contents: Read-only, nur dieses Repository)."
          : "Das Repository ist privat. Für Updates einen GitHub-Schlüssel eintragen (Einstellungen › Allgemein › Updates).");
      }
      if (response.status === 401) throw new Error("Der GitHub-Schlüssel gilt nicht (mehr). Neu anlegen und eintragen.");
      if (!response.ok) throw new Error(`GitHub antwortet mit HTTP ${response.status}.`);
      const release = await response.json() as any;
      const commit = String(release.target_commitish ?? "");
      const asset = (release.assets ?? []).find((a: any) => a.name === "Tagwerk-Setup.exe" && a.state === "uploaded");
      if (!asset || commit.length < 7) throw new Error("Im Release liegt noch kein fertiger Installer (wird wohl gerade gebaut).");
      if (BUILD_COMMIT === "lokal" || commit.toLowerCase().startsWith(BUILD_COMMIT.toLowerCase())) {
        this.state.available = null;
        this.state.status = BUILD_COMMIT === "lokal" ? "Selbst gebaute Fassung: Updates aus GitHub sind aus." : `Tagwerk ist aktuell (Stand ${BUILD_COMMIT}).`;
        return;
      }
      this.assetURL = asset.url;
      let changes: string[] = [];
      try {
        const compare = await net.fetch(`https://api.github.com/repos/${REPOSITORY}/compare/${BUILD_COMMIT}...${commit}`, { headers: this.headers() });
        if (compare.ok) {
          const data = await compare.json() as any;
          changes = (data.commits ?? []).map((c: any) => String(c.commit?.message ?? "").split("\n")[0])
            .filter((m: string) => m.startsWith("Windows") || m.includes("Windows")).reverse().slice(0, 15);
        }
      } catch {
        // „Was ist neu“ ist nur nett
      }
      this.state.available = { commit: commit.slice(0, 7), publishedAt: release.published_at ?? null, changes };
      this.state.status = `Neue Fassung verfügbar (Stand ${commit.slice(0, 7)}).`;
      this.log("info", `Neue Fassung ${commit.slice(0, 7)} verfügbar (laufend: ${BUILD_COMMIT})`);
    } catch (error) {
      this.state.status = `Update-Prüfung fehlgeschlagen: ${(error as Error).message}`;
      this.log("warning", this.state.status);
    } finally {
      this.state.checking = false;
      this.changed();
    }
  }

  /** Lädt den Installer frisch (die Adresse ändert sich mit jedem Build) und führt ihn still aus; Tagwerk startet neu. */
  async install(beforeQuit: () => void): Promise<void> {
    if (this.state.installing) return;
    this.state.installing = true;
    this.state.status = "Lädt die neue Fassung …";
    this.changed();
    try {
      await this.check();
      if (!this.assetURL || !this.state.available) throw new Error(this.state.status ?? "Keine neue Fassung gefunden.");
      this.state.installing = true;
      const response = await net.fetch(this.assetURL, { headers: this.headers("application/octet-stream") });
      if (!response.ok) throw new Error(response.status === 404 ? "Die neue Fassung wird gerade gebaut. Tagwerk versucht es später noch einmal." : `Download fehlgeschlagen (HTTP ${response.status}).`);
      const file = path.join(os.tmpdir(), `Tagwerk-Setup-${this.state.available.commit}.exe`);
      fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
      this.state.status = "Installiert, Tagwerk startet neu …";
      this.changed();
      this.log("info", `Fassung ${this.state.available.commit} wird eingesetzt, Neustart`);
      // NSIS still: ersetzt die App am bisherigen Ort und startet sie danach wieder
      spawn(file, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" }).unref();
      beforeQuit();
      setTimeout(() => app.quit(), 300);
    } catch (error) {
      this.state.installing = false;
      this.state.status = `Update fehlgeschlagen: ${(error as Error).message}`;
      this.log("error", this.state.status);
      this.changed();
    }
  }
}
