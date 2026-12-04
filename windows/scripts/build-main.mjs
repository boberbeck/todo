// Hauptprozess, Preload und MCP-Server mit esbuild bündeln (Node, Electron und better-sqlite3 bleiben außen vor).
import { build } from "esbuild";

const commit = (process.env.GITHUB_SHA || "lokal").slice(0, 7);
const common = {
  bundle: true, platform: "node", target: "node20", format: "cjs", sourcemap: false, external: ["electron", "better-sqlite3"], logLevel: "info",
  // Stand, aus dem gebaut wurde (für automatische Updates)
  define: { __BUILD_COMMIT__: JSON.stringify(commit) },
};

await build({ ...common, entryPoints: ["src/main/main.ts"], outfile: "dist/main.js" });
await build({ ...common, entryPoints: ["src/main/preload.ts"], outfile: "dist/preload.js" });
await build({ ...common, entryPoints: ["src/mcp/server.ts"], outfile: "dist/mcp.js" });
