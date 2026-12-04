// MCP-Server für Claude Desktop und Claude Code unter Windows: JSON-RPC 2.0 über stdin/stdout, eine Nachricht je Zeile.
// Claude startet ihn als „Tagwerk.exe dist/mcp.js“ mit ELECTRON_RUN_AS_NODE=1; Meldungen gehen nur nach stderr.
import path from "node:path";
import readline from "node:readline";
import { Store } from "../core/store";
import { handle } from "./protocol";
import { TagwerkTools } from "./tools";

export function run() {
  const dataDir = process.env.TAGWERK_DATA || path.join(process.env.APPDATA || process.env.HOME || ".", "Tagwerk");
  const file = process.env.TAGWERK_DB || path.join(dataDir, "tagwerk.sqlite");
  let store: Store;
  try {
    store = new Store(file);
  } catch (e) {
    process.stderr.write(`tagwerk-mcp: Datenbank lässt sich nicht öffnen: ${(e as Error).message}\n`);
    process.exit(1);
  }
  const tools = new TagwerkTools(store);
  const version = process.env.TAGWERK_VERSION || "Windows";
  process.stderr.write(`tagwerk-mcp: bereit, Daten: ${file}\n`);
  const input = readline.createInterface({ input: process.stdin, terminal: false });
  input.on("line", (line) => {
    if (!line.trim()) return;
    const response = handle(tools, line, version);
    if (response) process.stdout.write(response + "\n");
  });
  input.on("close", () => {
    store.close();
    process.exit(0);
  });
}

run();
