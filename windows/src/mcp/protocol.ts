// JSON-RPC für MCP: Antwort auf eine eingehende Zeile (Benachrichtigungen ohne Antwort).
import { INSTRUCTIONS, type TagwerkTools } from "./tools";

export const SUPPORTED_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
const DEFAULT_VERSION = "2025-06-18";

export function handle(tools: TagwerkTools, line: string, version: string): string | null {
  let message: any;
  try {
    message = JSON.parse(line);
  } catch {
    return JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  if (!message || typeof message !== "object") return JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } });
  const { id, method, params = {} } = message;
  if (typeof method !== "string" || id === undefined || id === null) return null;
  const result = (value: unknown) => JSON.stringify({ jsonrpc: "2.0", id, result: value });
  const error = (code: number, text: string) => JSON.stringify({ jsonrpc: "2.0", id, error: { code, message: text } });
  switch (method) {
    case "initialize": {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : DEFAULT_VERSION;
      return result({
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : DEFAULT_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "tagwerk", title: "Tagwerk", version },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return result({});
    case "tools/list":
      return result({ tools: tools.definitions });
    case "tools/call": {
      const name = params.name;
      if (typeof name !== "string") return error(-32602, "Werkzeugname fehlt");
      if (!tools.names.includes(name)) return error(-32602, `Unbekanntes Werkzeug: ${name}`);
      try {
        return result({ content: [{ type: "text", text: tools.call(name, params.arguments ?? {}) }], isError: false });
      } catch (e) {
        return result({ content: [{ type: "text", text: (e as Error).message }], isError: true });
      }
    }
    default:
      return error(-32601, `Method not found: ${method}`);
  }
}

