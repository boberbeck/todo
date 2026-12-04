// ManageEngine ServiceDesk Plus (API v3) wie ManageEngineAPI.swift. Netzwerk über eine übergebene fetch-Funktion
// (in der App Electrons net.fetch: Windows-Zertifikate und Proxy der Firma gelten).
import { worklogHTML } from "./booking";

export type AuthKind = "authtoken" | "zohoOAuth";
export const AUTH_LABEL: Record<AuthKind, string> = { authtoken: "API-Schlüssel (On-Premises)", zohoOAuth: "Zoho-OAuth (Cloud)" };

export interface ManageEngineConfig {
  baseURL: string;
  authKind: AuthKind;
  technicianID: string;
}

export const trimmedBase = (c: ManageEngineConfig) => c.baseURL.trim().replace(/\/+$/, "");
export const hasAddress = (c: ManageEngineConfig) => /^https?:\/\/\S+/i.test(trimmedBase(c));
export const technicianIDIsNumeric = (c: ManageEngineConfig) => /^\d+$/.test(c.technicianID.trim());
export const isComplete = (c: ManageEngineConfig) => hasAddress(c) && c.technicianID.trim().length > 0;
export const isCloud = (c: ManageEngineConfig) => trimmedBase(c).includes("/app/");

export interface Ticket {
  key: string;
  number: string;
  subject: string;
  accountName: string | null;
  statusName: string;
  isOpen: boolean;
  webURL: string;
  technicianName?: string | null;
}

export interface Technician {
  id: string;
  name: string;
  email: string | null;
  loginName: string | null;
}

export class ManageEngineError extends Error {}
export const NOT_CONFIGURED = "ManageEngine ist noch nicht eingerichtet.";
export const TECHNICIAN_NOT_NUMERIC = "Die Techniker-ID ist eine Zahl, nicht der Anmeldename. „Verbindung testen“ in den Einstellungen findet sie.";

export type WorklogVariant = "standard" | "worklogTypeField" | "withoutType" | "withoutTimeSpent";
const typeField = (v: WorklogVariant) => (v === "worklogTypeField" ? "worklog_type" : v === "withoutType" ? null : "type");

export interface HttpRequest {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
}

function headers(config: ManageEngineConfig, token: string): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/vnd.manageengine.sdp.v3+json" };
  if (config.authKind === "zohoOAuth") h.Authorization = `Zoho-oauthtoken ${token}`;
  else h.authtoken = token;
  return h;
}

function requireReady(config: ManageEngineConfig, technician = true) {
  if (technician ? !isComplete(config) : !hasAddress(config)) throw new ManageEngineError(NOT_CONFIGURED);
  if (technician && !technicianIDIsNumeric(config)) throw new ManageEngineError(TECHNICIAN_NOT_NUMERIC);
}

/** Sortierte Schlüssel wie JSONSerialization mit .sortedKeys. */
function sortedJSON(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v);
}

function get(path: string, input: unknown, config: ManageEngineConfig, token: string, technician = true): HttpRequest {
  requireReady(config, technician);
  const url = `${trimmedBase(config)}${path}?input_data=${encodeURIComponent(sortedJSON(input))}`;
  return { url, method: "GET", headers: headers(config, token) };
}

export function assignedRequests(config: ManageEngineConfig, token: string, rowCount = 100): HttpRequest {
  return get("/api/v3/requests", { list_info: {
    row_count: rowCount, start_index: 1, sort_field: "created_time", sort_order: "desc", get_total_count: false,
    search_criteria: [{ field: "technician.id", condition: "is", value: config.technicianID.trim() }],
  } }, config, token);
}

export function connectionTest(config: ManageEngineConfig, token: string, rowCount = 100): HttpRequest {
  return get("/api/v3/requests", { list_info: { row_count: rowCount, start_index: 1, sort_field: "created_time", sort_order: "desc" } }, config, token, false);
}

export function requestsWithDisplayID(number: string, config: ManageEngineConfig, token: string): HttpRequest {
  const clean = number.trim().replace(/^#+|#+$/g, "");
  return get("/api/v3/requests", { list_info: { row_count: 5, start_index: 1, search_criteria: [{ field: "display_id", condition: "is", value: clean }] } }, config, token, false);
}

export function requestWithID(id: string, config: ManageEngineConfig, token: string): HttpRequest {
  const clean = id.trim().replace(/^#+|#+$/g, "");
  if (!/^\d+$/.test(clean)) throw new ManageEngineError("Unerwartete Antwort von ManageEngine.");
  requireReady(config, false);
  return { url: `${trimmedBase(config)}/api/v3/requests/${clean}`, method: "GET", headers: headers(config, token) };
}

export function requestsWithSubject(text: string, config: ManageEngineConfig, token: string, rowCount = 25): HttpRequest {
  return get("/api/v3/requests", { list_info: {
    row_count: rowCount, start_index: 1, sort_field: "created_time", sort_order: "desc",
    search_criteria: [{ field: "subject", condition: "contains", value: text.trim() }],
  } }, config, token, false);
}

export function technicianList(config: ManageEngineConfig, token: string, query?: string, startIndex = 1, rowCount = 100, path = "/api/v3/technicians"): HttpRequest {
  const listInfo: Record<string, unknown> = { row_count: rowCount, start_index: startIndex };
  const q = query?.trim();
  if (q) {
    listInfo.search_criteria = [
      { field: "name", condition: "contains", value: q },
      { field: "email_id", condition: "contains", value: q, logical_operator: "or" },
    ];
  }
  return get(path, { list_info: listInfo }, config, token, false);
}

export function addWorklog(
  config: ManageEngineConfig, token: string, requestKey: string, description: string, minutes: number, start: number,
  worklogType: string | null, variant: WorklogVariant = "standard",
): HttpRequest {
  requireReady(config);
  const end = start + minutes * 60_000;
  const worklog: Record<string, unknown> = {
    description: worklogHTML(description),
    owner: { id: config.technicianID.trim() },
    start_time: { value: String(Math.round(start)) },
    end_time: { value: String(Math.round(end)) },
  };
  if (variant !== "withoutTimeSpent") worklog.time_spent = { hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60) };
  const field = typeField(variant);
  if (field && worklogType?.trim()) worklog[field] = { name: worklogType.trim() };
  return {
    url: `${trimmedBase(config)}/api/v3/requests/${requestKey}/worklogs`,
    method: "POST",
    headers: { ...headers(config, token), "Content-Type": "application/x-www-form-urlencoded" },
    body: `input_data=${encodeURIComponent(sortedJSON({ worklog }))}`,
  };
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

export function errorMessage(root: any): string | null {
  const raw = root?.response_status;
  const statuses: any[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const status of statuses) {
    const code = typeof status.status_code === "number" ? status.status_code : Number(str(status.status_code) ?? 2000) || 2000;
    const state = String(status.status ?? "").toLowerCase();
    if (code < 4000 && state !== "failed") continue;
    const text = (status.messages ?? [])
      .map((m: any) => {
        const body = str(m.message) ?? str(m.status_code);
        const field = str(m.field) ?? (Array.isArray(m.fields) ? m.fields.join(", ") : null);
        if (!body) return field ? `Feld „${field}“` : null;
        return field ? `${body} (Feld „${field}“)` : body;
      })
      .filter(Boolean)
      .join(", ");
    return text || `Fehler ${code}`;
  }
  return null;
}

export function webURL(key: string, config: ManageEngineConfig): string {
  return isCloud(config) ? `${trimmedBase(config)}/ui/requests/${key}/details` : `${trimmedBase(config)}/WorkOrder.do?woMode=viewWO&woID=${key}`;
}

const CLOSED = ["closed", "resolved", "geschlossen", "gelöst", "erledigt", "cancelled", "storniert"];

export function parseTickets(root: any, config: ManageEngineConfig): Ticket[] {
  const message = errorMessage(root);
  if (message) throw new ManageEngineError(`ManageEngine meldet: ${message}`);
  let requests: any[] = Array.isArray(root?.requests) ? root.requests : [];
  if (!requests.length && root?.request) requests = [root.request];
  return requests
    .map((item) => {
      const key = str(item.id);
      if (!key) return null;
      const statusName = String(item.status?.name ?? "");
      const isOpen = typeof item.status?.in_progress === "boolean" ? item.status.in_progress : !CLOSED.includes(statusName.toLowerCase());
      const display = item.display_id;
      const number = (display && typeof display === "object" ? str(display.display_value) ?? str(display.value) : str(display)) ?? key;
      return {
        key, number, subject: item.subject ?? `Ticket ${key}`,
        accountName: item.account?.name ?? item.site?.name ?? null,
        statusName, isOpen, webURL: webURL(key, config), technicianName: item.technician?.name ?? null,
      } as Ticket;
    })
    .filter((t): t is Ticket => t !== null);
}

export function parseTechnicianList(root: any): { technicians: Technician[]; hasMore: boolean } {
  const message = errorMessage(root);
  if (message) throw new ManageEngineError(`ManageEngine meldet: ${message}`);
  const items: any[] = root?.technicians ?? root?.users ?? [];
  const technicians = items
    .filter((i) => i.is_technician !== false && str(i.id))
    .map((i) => ({
      id: str(i.id)!, name: i.name ?? str(i.id)!, email: i.email_id ?? null,
      loginName: i.login_name ?? i.login?.name ?? i.user_name ?? null,
    }));
  return { technicians, hasMore: root?.list_info?.has_more_rows === true };
}

export function parseWorklogID(root: any): string | null {
  const message = errorMessage(root);
  if (message) throw new ManageEngineError(`ManageEngine meldet: ${message}`);
  for (const key of ["worklog", "request_worklog", "worklogs"]) {
    const id = str(root?.[key]?.id);
    if (id) return id;
  }
  return null;
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}@.]/gu, "");

/** Techniker zum eigenen Namen, Login oder zur Mail finden (für „Verbindung testen“). */
export function techniciansMatching(query: string, list: Technician[]): Technician[] {
  const key = fold(query);
  if (!key) return [];
  const exact = list.find((t) => t.id === query.trim());
  if (exact) return [exact];
  return list.filter((t) => {
    const parts = t.name.split(/[ ,]/).map(fold).filter(Boolean);
    const candidates = [fold(t.name)];
    if (t.loginName) candidates.push(fold(t.loginName), fold(t.loginName.split("\\").pop() ?? ""));
    if (t.email) candidates.push(fold(t.email.split("@")[0]), fold(t.email));
    if (parts.length > 1) {
      const first = parts[0];
      const last = parts[parts.length - 1];
      candidates.push(first.slice(0, 1) + last, first + last, last);
    }
    return candidates.some((c) => c === key || (key.length >= 4 && c.includes(key)));
  });
}

export const KNOWN_WORKLOG_TYPES = [
  "Change Bearbeitung", "Fehlalarm", "Fehleranalyse, Incident & Problem Bearbeitung", "Incident zur Kenntnis genommen",
  "ServiceCenter", "Ticketbearbeitung", "Wartung",
];

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** Schickt eine Anfrage und liest JSON; Fehlertexte von ManageEngine werden zu verständlichen Meldungen. */
export async function send(fetchImpl: FetchLike, request: HttpRequest): Promise<any> {
  let response;
  try {
    response = await fetchImpl(request.url, { method: request.method, headers: request.headers, body: request.body });
  } catch (error) {
    throw new ManageEngineError(`ManageEngine nicht erreichbar: ${(error as Error).message}`);
  }
  const text = await response.text();
  let root: any = null;
  try {
    root = text ? JSON.parse(text) : {};
  } catch {
    if (!response.ok) throw new ManageEngineError(`ManageEngine antwortet mit HTTP ${response.status}.`);
    throw new ManageEngineError("Unerwartete Antwort von ManageEngine.");
  }
  const message = errorMessage(root);
  if (message) throw new ManageEngineError(`ManageEngine meldet: ${message}`);
  if (!response.ok) throw new ManageEngineError(`ManageEngine antwortet mit HTTP ${response.status}.`);
  return root;
}

export function requestsWithSearchFields(fields: Record<string, string>, config: ManageEngineConfig, token: string, rowCount = 25): HttpRequest {
  return get("/api/v3/requests", { list_info: {
    row_count: rowCount, start_index: 1, sort_field: "created_time", sort_order: "desc", search_fields: fields,
  } }, config, token, false);
}

export function requestsWithTechnicianName(name: string, config: ManageEngineConfig, token: string): HttpRequest {
  return get("/api/v3/requests", { list_info: { row_count: 50, start_index: 1, search_criteria: [{ field: "technician.name", condition: "contains", value: name }] } }, config, token, false);
}

/** Techniker aus den Tickets (Antwort auf eine Ticketliste). */
export function parseTechniciansFromRequests(root: any): Technician[] {
  const byID = new Map<string, Technician>();
  for (const item of root?.requests ?? []) {
    const id = str(item.technician?.id);
    if (!id) continue;
    byID.set(id, { id, name: item.technician.name ?? id, email: item.technician.email_id ?? null, loginName: null });
  }
  return [...byID.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
}

const VARIANTS: WorklogVariant[] = ["standard", "worklogTypeField", "withoutType", "withoutTimeSpent"];
const isPermissionProblem = (message: string) => /http 401|http 403|permission|not authorized|unauthorized|berechtigung/i.test(message);

export interface ClientEnvironment {
  config(): ManageEngineConfig;
  token(): string | null;
  fetch: FetchLike;
  rememberedVariant(): WorklogVariant | null;
  rememberVariant(variant: WorklogVariant): void;
  log?(level: "info" | "warning" | "error", message: string): void;
}

/** Die App-Seite von ManageEngine: Tickets holen und suchen, Worklogs senden (mit Rückfall auf andere Feldnamen). */
export class ManageEngineClient {
  constructor(private env: ClientEnvironment) {}

  get isReady(): boolean {
    return isComplete(this.env.config()) && !!this.env.token();
  }

  private requireToken(): string {
    const token = this.env.token();
    if (!token) throw new ManageEngineError(NOT_CONFIGURED);
    return token;
  }

  async fetchTickets(): Promise<Ticket[]> {
    const config = this.env.config();
    return parseTickets(await send(this.env.fetch, assignedRequests(config, this.requireToken())), config);
  }

  async findTickets(query: string): Promise<{ tickets: Ticket[]; attempts: string[] }> {
    const result = { tickets: [] as Ticket[], attempts: [] as string[] };
    const config = this.env.config();
    let token: string;
    try {
      token = this.requireToken();
    } catch (error) {
      result.attempts.push((error as Error).message);
      return result;
    }
    const clean = query.trim().replace(/^#+|#+$/g, "");
    if (!clean) return result;
    const attempt = async (label: string, build: () => HttpRequest, accept: (t: Ticket[]) => Ticket[]) => {
      try {
        const found = accept(parseTickets(await send(this.env.fetch, build()), config));
        result.attempts.push(`${label}: ${found.length} Treffer`);
        if (found.length) {
          result.tickets = [...found.filter((t) => t.isOpen), ...found.filter((t) => !t.isOpen)];
          return true;
        }
      } catch (error) {
        result.attempts.push(`${label}: ${(error as Error).message}`);
      }
      return false;
    };
    if (/^\d+$/.test(clean)) {
      const byNumber = (tickets: Ticket[]) => {
        const exact = tickets.filter((t) => t.number === clean || t.key === clean);
        return !exact.length && tickets.length === 1 ? tickets : exact;
      };
      if (await attempt("Direkt abgerufen", () => requestWithID(clean, config, token), (t) => t)) return result;
      if (await attempt("Suche nach Nummer", () => requestsWithDisplayID(clean, config, token), byNumber)) return result;
      await attempt("Suchfeld Nummer", () => requestsWithSearchFields({ display_id: clean }, config, token), byNumber);
    } else {
      if (await attempt("Betreff enthält", () => requestsWithSubject(clean, config, token), (t) => t)) return result;
      await attempt("Suchfeld Betreff", () => requestsWithSearchFields({ subject: clean }, config, token), (t) => t);
    }
    return result;
  }

  async addWorklog(requestKey: string, description: string, minutes: number, start: number, worklogType: string | null): Promise<string | null> {
    const remembered = this.env.rememberedVariant();
    const variants = [...(remembered ? [remembered] : []), ...VARIANTS.filter((v) => v !== remembered)];
    let firstError: Error | null = null;
    for (const variant of variants) {
      const request = addWorklog(this.env.config(), this.requireToken(), requestKey, description, minutes, start, worklogType, variant);
      try {
        const root = await send(this.env.fetch, request);
        if (variant !== remembered) {
          this.env.rememberVariant(variant);
          this.env.log?.("info", `Worklog klappt mit Variante ${variant}; wird gemerkt`);
        }
        return parseWorklogID(root);
      } catch (error) {
        const message = (error as Error).message;
        // Nur Ablehnungen des Inhalts neu versuchen, nicht fehlende Rechte oder Verbindung
        if (!message.startsWith("ManageEngine meldet:") || isPermissionProblem(message)) throw error;
        this.env.log?.("warning", `Worklog an Ticket ${requestKey} mit Variante ${variant} abgelehnt: ${message}`);
        firstError ??= error as Error;
      }
    }
    throw firstError ?? new ManageEngineError("Unerwartete Antwort von ManageEngine.");
  }

  async testConnection(): Promise<Technician[]> {
    const root = await send(this.env.fetch, connectionTest(this.env.config(), this.requireToken()));
    return parseTechniciansFromRequests(root);
  }

  async searchTechnicians(query: string): Promise<Technician[]> {
    const text = query.trim();
    if (!text) return [];
    const config = this.env.config();
    const token = this.requireToken();
    let lastError: Error | null = null;
    const list = async (request: HttpRequest) => {
      try {
        return parseTechnicianList(await send(this.env.fetch, request));
      } catch (error) {
        lastError = error as Error;
        return null;
      }
    };
    const matches = (all: Technician[]) => {
      const seen = new Map<string, Technician>();
      for (const t of techniciansMatching(text, all)) seen.set(t.id, t);
      return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
    };
    for (const path of ["/api/v3/technicians", "/api/v3/users"]) {
      const searched = await list(technicianList(config, token, text, 1, 100, path));
      if (searched) {
        const found = matches(searched.technicians);
        if (found.length) return found;
        if (searched.technicians.length && searched.technicians.length <= 25) return searched.technicians;
      }
      let start = 1;
      const collected: Technician[] = [];
      for (let page = 0; page < 10; page++) {
        const result = await list(technicianList(config, token, undefined, start, 100, path));
        if (!result) break;
        collected.push(...result.technicians);
        if (!result.hasMore || !result.technicians.length) break;
        start += result.technicians.length;
      }
      const found = matches(collected);
      if (found.length) return found;
      if (collected.length) break;
    }
    try {
      const technicians = parseTechniciansFromRequests(await send(this.env.fetch, requestsWithTechnicianName(text, config, token)));
      if (technicians.length) {
        const found = matches(technicians);
        return found.length ? found : technicians;
      }
    } catch {
      // dann zählt der letzte Fehler
    }
    if (lastError) throw lastError;
    return [];
  }
}
