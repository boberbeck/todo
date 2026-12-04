// Startet den MCP-Server so wie Claude Desktop (Node child_process mit Pipes) und prüft die Antworten.
// Aufruf: node scripts/probe-mcp.mjs <Tagwerk.exe oder node> <mcp.js> <Datenbank>
import { spawn } from "node:child_process";

const [exe, script, db] = process.argv.slice(2);
const child = spawn(exe, [script], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", TAGWERK_DB: db },
  stdio: ["pipe", "pipe", "pipe"],
  windowsHide: true,
});
let out = "";
child.stdout.on("data", (chunk) => { out += chunk; if (out.split("\n").filter(Boolean).length >= 3) finish(); });
child.stderr.on("data", (chunk) => process.stderr.write(chunk));
const lines = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "aufgabe_anlegen", arguments: { titel: "Test aus CI 30m", datum: "heute" } } },
  { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "tagesuebersicht", arguments: {} } },
];
for (const line of lines) child.stdin.write(JSON.stringify(line) + "\n");
const timer = setTimeout(() => { console.error("Keine vollständige Antwort nach 30 Sekunden:\n" + out); child.kill(); process.exit(1); }, 30_000);
function finish() {
  clearTimeout(timer);
  console.log(out.trim());
  child.stdin.end();
  const ok = out.includes('"protocolVersion":"2025-06-18"') && out.includes("Test aus CI");
  if (!ok) { console.error("MCP-Antwort unvollständig"); process.exit(1); }
  console.log("Claude-Anbindung antwortet ✓");
  setTimeout(() => process.exit(0), 200);
}
