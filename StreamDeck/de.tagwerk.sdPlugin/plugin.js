// Tagwerk für das Stream Deck: Tasten und Drehregler lösen Aktionen in Tagwerk aus (nur lokal, mit Schlüssel).
// Live-Tasten und das Display der Drehregler (Stream Deck +) werden hier gezeichnet und jede Sekunde erneuert.
/* global WebSocket, fetch, document, TAGWERK_CONFIG */

const PREFIX = "de.tagwerk.";
const DEFAULT_PORT = 8766;
const CONFIG = (typeof TAGWERK_CONFIG === "object" && TAGWERK_CONFIG) || {};

// Tasten, die Tagwerk zeichnet (Stand live); alle anderen zeigen ihr festes Symbol.
const DRAWN_KEYS = ["timer", "pause", "pomodoro", "musik", "aufgabe", "heute", "termin"];
// Taste → Aktion in Tagwerk (Adresse)
const KEY_ACTIONS = {
  timer: "timer", stopp: "stopp", pause: "pause", musik: "musik", weiter: "weiter", erfassen: "erfassen",
  fokus: "fokus", erledigt: "erledigt", naechste: "naechste", pomodoro: "pomodoro",
  "pomodoro-weiter": "pomodoro-weiter", nachtragen: "nachtragen", oeffnen: "oeffnen", planen: "planen",
  abschluss: "abschluss", heute: "oeffnen", termin: "oeffnen",
};

const COLOR = {
  bg: "#1b1a19", card: "#26231f", text: "#f2ece4", dim: "#a39b91", faint: "#5f5952", track: "#3a3631",
  accent: "#f7a048", accentBg: "#3a2817", green: "#7cc47f", greenBg: "#1f3220", red: "#ec7a64", blue: "#8db4ea",
};
const FONT = "-apple-system, 'SF Pro Text', 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif";

let socket = null;
let pluginUUID = null;
let globals = {};
let status = null;
let reachable = null; // null: noch nicht gefragt
let tasks = null;
let tasksAt = 0;
const contexts = {}; // context → { name, controller, settings, page, browse, lastImage }
const lastPress = {};

// MARK: Verbindung zur Stream-Deck-App

function send(message) {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(message));
}

function actionName(uuid) {
  return String(uuid || "").replace(PREFIX, "");
}

/** Schlüssel und Port: von Tagwerk eingebaut (config.js), außer jemand hat in der Taste einen anderen eingetragen. */
function connection() {
  if (globals.override && globals.key) return { key: globals.key, port: parseInt(globals.port, 10) || DEFAULT_PORT };
  if (CONFIG.key) return { key: CONFIG.key, port: parseInt(CONFIG.port, 10) || DEFAULT_PORT };
  return { key: globals.key || "", port: parseInt(globals.port, 10) || DEFAULT_PORT };
}

function base() {
  const c = connection();
  return "http://127.0.0.1:" + c.port + "/tagwerk/" + encodeURIComponent(c.key);
}

// Wird von der Stream-Deck-App aufgerufen
// eslint-disable-next-line no-unused-vars
function connectElgatoStreamDeckSocket(inPort, inPluginUUID, inRegisterEvent) {
  pluginUUID = inPluginUUID;
  socket = new WebSocket("ws://127.0.0.1:" + inPort);
  socket.onopen = function () {
    send({ event: inRegisterEvent, uuid: inPluginUUID });
    send({ event: "getGlobalSettings", context: inPluginUUID });
  };
  socket.onmessage = function (event) {
    handle(JSON.parse(event.data));
  };
}

function handle(message) {
  const payload = message.payload || {};
  const context = message.context;
  switch (message.event) {
    case "didReceiveGlobalSettings":
      globals = payload.settings || {};
      poll();
      break;
    case "willAppear":
      contexts[context] = {
        name: actionName(message.action),
        controller: payload.controller === "Encoder" ? "Encoder" : "Keypad",
        settings: payload.settings || {},
        page: 0,
        browse: null,
        lastImage: null,
      };
      poll();
      break;
    case "willDisappear":
      delete contexts[context];
      break;
    case "didReceiveSettings":
      if (contexts[context]) {
        contexts[context].settings = payload.settings || {};
        contexts[context].lastImage = null;
        tasksAt = 0;
        poll();
      }
      break;
    case "keyDown":
      keyDown(context, actionName(message.action), payload.settings || {});
      break;
    case "dialDown":
      press(context);
      break;
    case "dialPress": // ältere Stream-Deck-Fassungen
      if (payload.pressed) press(context);
      break;
    case "dialRotate":
      rotate(context, payload.ticks || 0);
      break;
    case "touchTap":
      touch(context, !!payload.hold);
      break;
    case "sendToPlugin":
      // Einstellungsseite fragt nach den Aufgaben zur Auswahl
      if (payload.request === "aufgaben") answerTaskList(message.action, context);
      break;
    default:
      break;
  }
}

// MARK: Aktionen

async function call(path) {
  if (!connection().key) throw new Error("Schlüssel fehlt");
  const response = await fetch(base() + "/" + path);
  if (!response.ok) throw new Error(String(response.status));
  const body = await response.json();
  if (body && body.ok === false) throw new Error(body.meldung || "abgelehnt");
  return body;
}

async function run(context, path, quiet) {
  try {
    await call(path);
    if (!quiet) send({ event: "showOk", context: context });
  } catch (error) {
    send({ event: "showAlert", context: context });
  }
  tasksAt = 0;
  setTimeout(poll, 150);
}

function keyDown(context, name, settings) {
  if (name === "aufgabe") {
    if (!settings.taskID) {
      send({ event: "showAlert", context: context });
      return;
    }
    run(context, "starten/" + encodeURIComponent(settings.taskID), true);
    return;
  }
  const action = KEY_ACTIONS[name];
  if (action) run(context, action, DRAWN_KEYS.indexOf(name) >= 0);
}

/** Drücken des Drehreglers (dialDown und dialPress kommen je nach Fassung, daher nur einmal je 250 ms). */
function press(context) {
  const now = Date.now();
  if (lastPress[context] && now - lastPress[context] < 250) return;
  lastPress[context] = now;
  const entry = contexts[context];
  if (!entry) return;
  switch (entry.name) {
    case "dial-fokus":
      if (entry.browse && tasks && tasks[entry.browse.index]) {
        const chosen = tasks[entry.browse.index];
        entry.browse = null;
        run(context, "starten/" + encodeURIComponent(chosen.id), true);
      } else {
        run(context, "timer", true);
      }
      break;
    case "dial-pomodoro":
      if (!status || !status.pomodoro_an) run(context, "pomodoro", true);
      else if (status.pomodoro && status.pomodoro.phase !== "arbeit") run(context, "pomodoro-weiter", true);
      else run(context, "timer", true);
      break;
    case "dial-heute":
      run(context, "oeffnen", true);
      break;
    case "dial-musik":
      run(context, "musik", true);
      break;
    default:
      break;
  }
}

async function rotate(context, ticks) {
  const entry = contexts[context];
  if (!entry || !ticks) return;
  switch (entry.name) {
    case "dial-fokus": {
      // Drehen: Aufgabe wählen, Drücken startet sie
      await loadTasks(!entry.browse);
      if (!tasks || tasks.length === 0) return;
      if (!entry.browse) {
        const current = status && (status.aufgabe_id || status.fokus_id);
        const start = Math.max(0, tasks.findIndex(function (task) { return task.id === current; }));
        entry.browse = { index: start, until: 0 };
      }
      const count = tasks.length;
      entry.browse.index = (((entry.browse.index + ticks) % count) + count) % count;
      entry.browse.until = Date.now() + 6000;
      draw(context);
      break;
    }
    case "dial-heute":
      entry.page = entry.page === 0 ? 1 : 0;
      draw(context);
      break;
    case "dial-musik": {
      if (ticks < 0) return;
      const now = Date.now();
      if (entry.lastSkip && now - entry.lastSkip < 800) return;
      entry.lastSkip = now;
      run(context, "weiter", true);
      break;
    }
    default:
      break;
  }
}

function touch(context, hold) {
  const entry = contexts[context];
  if (!entry) return;
  switch (entry.name) {
    case "dial-fokus":
      if (entry.browse) {
        entry.browse = null;
        draw(context);
      } else {
        run(context, hold ? "nachtragen" : "fokus", true);
      }
      break;
    case "dial-pomodoro":
      run(context, hold ? "pomodoro" : "fokus", true);
      break;
    case "dial-heute":
      if (hold) {
        run(context, "abschluss", true);
      } else {
        entry.page = entry.page === 0 ? 1 : 0;
        draw(context);
      }
      break;
    case "dial-musik":
      run(context, hold ? "fokus" : "musik", true);
      break;
    default:
      break;
  }
}

// MARK: Stand holen

async function loadTasks(force) {
  if (!force && tasks && Date.now() - tasksAt < 15000) return;
  if (!connection().key) return;
  try {
    const response = await fetch(base() + "/aufgaben");
    if (response.ok) {
      const body = await response.json();
      tasks = body.aufgaben || [];
      tasksAt = Date.now();
    }
  } catch (error) {
    // Tagwerk gerade nicht erreichbar
  }
}

async function answerTaskList(action, context) {
  await loadTasks(true);
  send({ event: "sendToPropertyInspector", action: action, context: context, payload: { aufgaben: tasks || [], erreichbar: reachable !== false, schluessel: !!connection().key } });
}

async function poll() {
  const names = Object.keys(contexts).map(function (context) { return contexts[context].name; });
  if (names.length === 0) return;
  if (!connection().key) {
    status = null;
    reachable = null;
  } else {
    try {
      const response = await fetch(base() + "/status");
      if (response.ok) {
        status = await response.json();
        reachable = true;
      } else {
        status = null;
        reachable = response.status === 404 ? "schluessel" : false;
      }
    } catch (error) {
      status = null;
      reachable = false;
    }
    if (reachable === true && names.indexOf("aufgabe") >= 0) await loadTasks(false);
  }
  Object.keys(contexts).forEach(draw);
}

// MARK: Zeichnen

function clock(seconds, withSeconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(rest).padStart(2, "0");
  if (withSeconds === false) return hours + ":" + mm;
  return hours > 0 ? hours + ":" + mm + ":" + ss : minutes + ":" + ss;
}

function canvas(width, height) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const ctx = element.getContext("2d");
  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "alphabetic";
  return { element: element, ctx: ctx };
}

function font(ctx, weight, size) {
  ctx.font = weight + " " + size + "px " + FONT;
}

function fit(ctx, text, width) {
  text = String(text || "");
  if (ctx.measureText(text).width <= width) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (ctx.measureText(text.slice(0, middle) + "…").width <= width) low = middle;
    else high = middle - 1;
  }
  return text.slice(0, low).trimEnd() + "…";
}

/** Wörter für den Umbruch; zu lange Wörter dürfen am Bindestrich umbrechen („Ingress-“ „Zertifikate“). */
function tokens(ctx, value, width) {
  const out = [];
  String(value || "").split(/\s+/).filter(Boolean).forEach(function (word) {
    const parts = ctx.measureText(word).width <= width ? [word] : word.split(/(?<=-)/);
    parts.forEach(function (part, index) { out.push({ text: part, glue: index > 0 }); });
  });
  return out;
}

/** Bricht Text auf höchstens `maxLines` Zeilen um, die letzte mit „…“. */
function wrap(ctx, value, width, maxLines) {
  const list = tokens(ctx, value, width);
  const result = [];
  let line = "";
  for (let i = 0; i < list.length; i += 1) {
    const token = list[i];
    const candidate = line ? line + (token.glue ? "" : " ") + token.text : token.text;
    if (!line || ctx.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    result.push(fit(ctx, line, width));
    if (result.length === maxLines - 1) {
      let rest = "";
      list.slice(i).forEach(function (t, j) { rest += (j > 0 && !t.glue ? " " : "") + t.text; });
      result.push(fit(ctx, rest, width));
      return result;
    }
    line = token.text;
  }
  if (line) result.push(fit(ctx, line, width));
  return result.slice(0, maxLines);
}

function text(ctx, value, x, y, options) {
  const o = options || {};
  font(ctx, o.weight || 500, o.size || 14);
  ctx.fillStyle = o.color || COLOR.text;
  ctx.textAlign = o.align || "left";
  ctx.fillText(o.width ? fit(ctx, value, o.width) : value, x, y);
}

function lines(ctx, value, x, y, options) {
  const o = options || {};
  const weight = o.weight || 600;
  const largest = o.size || 16;
  // Etwas kleiner schreiben, bis das längste Wort in die Zeile passt
  let size = largest;
  const smallest = o.minSize || Math.max(11, largest - 4);
  for (; size > smallest; size -= 1) {
    font(ctx, weight, size);
    const fits = tokens(ctx, value, o.width).every(function (t) { return ctx.measureText(t.text).width <= o.width; });
    if (fits) break;
  }
  font(ctx, weight, size);
  ctx.fillStyle = o.color || COLOR.text;
  ctx.textAlign = o.align || "left";
  const rows = wrap(ctx, value, o.width, o.lines || 2);
  const height = (o.lineHeight || largest * 1.2) * size / largest;
  rows.forEach(function (row, index) { ctx.fillText(row, x, y + index * height); });
  return rows.length;
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function bar(ctx, x, y, width, height, fraction, color) {
  ctx.fillStyle = COLOR.track;
  roundRect(ctx, x, y, width, height, height / 2);
  ctx.fill();
  const value = Math.max(0, Math.min(1, fraction || 0));
  if (value <= 0) return;
  ctx.fillStyle = color;
  roundRect(ctx, x, y, Math.max(height, width * value), height, height / 2);
  ctx.fill();
}

function ring(ctx, cx, cy, radius, width, fraction, color) {
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.strokeStyle = COLOR.track;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  const value = Math.max(0, Math.min(1, fraction || 0));
  if (value <= 0) return;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * value);
  ctx.stroke();
}

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function playIcon(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + size * 0.9, y + size / 2);
  ctx.lineTo(x, y + size);
  ctx.closePath();
  ctx.fill();
}

function pauseIcon(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, size * 0.32, size);
  ctx.fillRect(x + size * 0.58, y, size * 0.32, size);
}

/** Was die Zeitanzeige zeigt (Einstellung je Taste): ganze Aufgabe wie im Fokus, seit dem Start oder heute. */
function taskSeconds(settings) {
  if (!status) return 0;
  if (settings.zeit === "eintrag") return status.eintrag_sekunden;
  if (settings.zeit === "heute") return status.aufgabe_heute_sekunden;
  return status.sekunden;
}

/** Fortschritt für den Balken: Pomodoro-Runde, sonst geplante Zeit der Aufgabe. */
function taskProgress() {
  if (!status) return null;
  const p = status.pomodoro;
  if (p && p.phase === "arbeit" && p.dauer_sekunden) return { value: 1 - p.rest_sekunden / p.dauer_sekunden, color: COLOR.accent };
  if (status.geplant_sekunden) {
    const value = status.sekunden / status.geplant_sekunden;
    return { value: value, color: value > 1 ? COLOR.red : COLOR.accent };
  }
  return null;
}

function problemText() {
  if (!connection().key) return ["Schlüssel fehlt", "In Tagwerk Plugin neu installieren"];
  if (reachable === "schluessel") return ["Schlüssel passt nicht", "In Tagwerk Plugin neu installieren"];
  if (reachable === false) return ["Tagwerk aus", "Steuerung in Tagwerk einschalten"];
  return null;
}

// Tasten (144 × 144)

function drawProblemKey(ctx, problem) {
  lines(ctx, problem[0], 72, 64, { size: 20, weight: 600, align: "center", width: 128, color: COLOR.dim, lines: 2 });
}

function keyTimer(ctx, settings) {
  if (status.mittagspause_sekunden != null) {
    text(ctx, "Mittagspause", 72, 40, { size: 17, color: COLOR.green, align: "center", width: 130 });
    text(ctx, clock(status.mittagspause_sekunden), 72, 90, { size: 38, weight: 700, align: "center", color: COLOR.text });
    return;
  }
  if (status.laeuft) {
    lines(ctx, status.aufgabe || "Läuft", 10, 30, { size: 18, minSize: 13, weight: 600, width: 124, lines: 2, color: COLOR.text, lineHeight: 21 });
    text(ctx, clock(taskSeconds(settings)), 72, 106, { size: 36, weight: 700, align: "center", color: COLOR.accent });
    const progress = taskProgress();
    if (progress) bar(ctx, 12, 122, 120, 8, progress.value, progress.color);
    return;
  }
  playIcon(ctx, 58, 18, 32, COLOR.accent);
  text(ctx, "Starten", 72, 80, { size: 18, weight: 600, align: "center", color: COLOR.text });
  lines(ctx, status.fokus || "", 72, 106, { size: 15, weight: 500, align: "center", width: 124, lines: 2, color: COLOR.dim, lineHeight: 18 });
}

function keyPause(ctx) {
  const running = status.mittagspause_sekunden != null;
  text(ctx, "Mittag", 72, 54, { size: 22, weight: 600, align: "center", color: running ? COLOR.green : COLOR.text });
  text(ctx, running ? clock(status.mittagspause_sekunden) : "Pause starten", 72, running ? 102 : 92, { size: running ? 34 : 16, weight: running ? 700 : 500, align: "center", color: running ? COLOR.text : COLOR.dim });
}

function keyPomodoro(ctx) {
  const p = status.pomodoro;
  if (!status.pomodoro_an) {
    ring(ctx, 72, 72, 50, 9, 0, COLOR.accent);
    text(ctx, "Pomodoro", 72, 70, { size: 17, weight: 600, align: "center", color: COLOR.dim });
    text(ctx, "aus", 72, 92, { size: 16, align: "center", color: COLOR.faint });
    return;
  }
  if (!p) {
    ring(ctx, 72, 72, 50, 9, 0, COLOR.accent);
    text(ctx, "Pomodoro", 72, 70, { size: 17, weight: 600, align: "center" });
    text(ctx, "bereit", 72, 92, { size: 16, align: "center", color: COLOR.dim });
    return;
  }
  const work = p.phase === "arbeit";
  const color = work ? COLOR.accent : COLOR.green;
  if (p.phase === "bereit") {
    ring(ctx, 72, 72, 50, 9, 1, COLOR.green);
    text(ctx, "Weiter?", 72, 80, { size: 22, weight: 700, align: "center", color: COLOR.green });
    return;
  }
  const fraction = p.dauer_sekunden ? 1 - p.rest_sekunden / p.dauer_sekunden : 0;
  ring(ctx, 72, 72, 50, 9, fraction, color);
  text(ctx, clock(p.rest_sekunden), 72, 80, { size: 30, weight: 700, align: "center" });
  text(ctx, work ? "Runde " + p.runde + "/" + p.runden : (p.lang ? "Lange Pause" : "Pause"), 72, 102, { size: 13, align: "center", color: COLOR.dim, width: 92 });
}

function keyMusic(ctx) {
  const playing = status.musik === "spielt";
  if (playing) {
    [10, 26, 18, 30].forEach(function (height, index) {
      ctx.fillStyle = COLOR.accent;
      roundRect(ctx, 50 + index * 12, 52 - height, 8, height, 3);
      ctx.fill();
    });
  } else {
    pauseIcon(ctx, 60, 22, 26, status.musik === "pausiert" ? COLOR.dim : COLOR.faint);
  }
  const title = status.titel || (status.musik === "aus" ? "Musik" : status.musik_quelle || "Musik");
  lines(ctx, title, 72, 84, { size: 16, weight: 600, align: "center", width: 128, lines: 2, color: playing ? COLOR.text : COLOR.dim, lineHeight: 19 });
}

function findTask(id) {
  if (!tasks) return null;
  for (let i = 0; i < tasks.length; i += 1) if (tasks[i].id === id) return tasks[i];
  return null;
}

function keyTask(ctx, settings) {
  if (!settings.taskID) {
    text(ctx, "Aufgabe", 72, 66, { size: 18, weight: 600, align: "center", color: COLOR.dim });
    text(ctx, "wählen", 72, 88, { size: 16, align: "center", color: COLOR.faint });
    return;
  }
  const info = findTask(settings.taskID);
  const title = (info && info.titel) || settings.title || "Aufgabe";
  const running = status.aufgabe_id === settings.taskID;
  if (running) {
    ctx.fillStyle = COLOR.accentBg;
    ctx.fillRect(0, 0, 144, 144);
    lines(ctx, title, 10, 30, { size: 18, minSize: 13, weight: 600, width: 124, lines: 2, lineHeight: 21 });
    text(ctx, clock(status.aufgabe_heute_sekunden), 72, 104, { size: 34, weight: 700, align: "center", color: COLOR.accent });
    text(ctx, "läuft · heute", 72, 128, { size: 13, align: "center", color: COLOR.dim });
    return;
  }
  lines(ctx, title, 10, 32, { size: 19, minSize: 12, weight: 600, width: 124, lines: 3, lineHeight: 23 });
  const today = info ? info.heute_sekunden : 0;
  text(ctx, today > 0 ? "heute " + clock(today, false) + " h" : "noch nichts heute", 12, 128, { size: 14, color: COLOR.dim, width: 120 });
  if (info && info.ueber) text(ctx, info.ueber, 12, 108, { size: 13, color: COLOR.faint, width: 120 });
}

function keyToday(ctx) {
  const goal = status.heute_ziel_sekunden || 1;
  const done = status.heute_sekunden;
  ring(ctx, 72, 72, 50, 9, done / goal, done >= goal ? COLOR.green : COLOR.accent);
  text(ctx, clock(done, false), 72, 78, { size: 30, weight: 700, align: "center" });
  text(ctx, "von " + clock(goal, false), 72, 100, { size: 14, align: "center", color: COLOR.dim });
}

/** Countdown zum Termin („in 12 min“, „in 2:05 h“) oder Restzeit, wenn er läuft. */
function eventLine(event) {
  if (event.laeuft) return event.rest_minuten != null ? "noch " + event.rest_minuten + " min" : "bis " + event.ende;
  if (event.in_minuten < 60) return "in " + event.in_minuten + " min";
  return "in " + clock(event.in_minuten * 60, false) + " h";
}

function keyEvent(ctx) {
  const event = status.termin;
  if (!event) {
    text(ctx, "Keine", 72, 66, { size: 18, weight: 600, align: "center", color: COLOR.dim });
    text(ctx, "Termine mehr", 72, 88, { size: 16, align: "center", color: COLOR.faint });
    return;
  }
  const soon = !event.laeuft && event.in_minuten <= 10;
  text(ctx, event.beginn, 12, 38, { size: 28, weight: 700, color: event.laeuft ? COLOR.green : (soon ? COLOR.red : COLOR.accent) });
  lines(ctx, event.titel, 12, 66, { size: 16, weight: 600, width: 120, lines: 2, lineHeight: 19 });
  text(ctx, eventLine(event), 12, 128, { size: 14, color: COLOR.dim, width: 120 });
}

const KEY_PAINTERS = { timer: keyTimer, pause: keyPause, pomodoro: keyPomodoro, musik: keyMusic, aufgabe: keyTask, heute: keyToday, termin: keyEvent };

// Display der Drehregler (200 × 100 je Regler): Kopfzeile mit Symbol, große Zahl, Zeile darunter, Balken.

const ICONS = {
  fokus: function (ctx, x, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(x + 7, y + 7, 6.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 7, y + 7, 3, 0, Math.PI * 2); ctx.stroke();
    dot(ctx, x + 7, y + 7, 1.2, color);
  },
  uhr: function (ctx, x, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(x + 7, y + 7, 6.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 7, y + 3.5); ctx.lineTo(x + 7, y + 7); ctx.lineTo(x + 9.8, y + 8.6); ctx.stroke();
  },
  tomate: function (ctx, x, y, color) {
    dot(ctx, x + 7, y + 8, 5.8, color);
    ctx.fillStyle = COLOR.green;
    ctx.beginPath(); ctx.moveTo(x + 7, y + 3.2); ctx.lineTo(x + 3.6, y + 0.8); ctx.lineTo(x + 7, y + 2); ctx.lineTo(x + 10.4, y + 0.8); ctx.closePath(); ctx.fill();
  },
  kalender: function (ctx, x, y, color) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.6;
    roundRect(ctx, x + 1, y + 2, 12, 11, 2); ctx.stroke();
    ctx.fillRect(x + 1, y + 2, 12, 3.4);
    ctx.fillRect(x + 3.5, y, 1.6, 3); ctx.fillRect(x + 8.9, y, 1.6, 3);
  },
  note: function (ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    dot(ctx, x + 4.5, y + 11, 3, color);
    ctx.beginPath(); ctx.moveTo(x + 7.2, y + 11); ctx.lineTo(x + 7.2, y + 1); ctx.lineTo(x + 12, y + 3.2); ctx.stroke();
  },
  tasse: function (ctx, x, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    roundRect(ctx, x + 1, y + 5, 9, 8, 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 10.5, y + 8.5, 2.4, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 4, y + 3.5); ctx.lineTo(x + 4, y + 0.5); ctx.moveTo(x + 7, y + 3.5); ctx.lineTo(x + 7, y + 0.5); ctx.stroke();
  },
};

/** Kopfzeile: Symbol, Bezeichnung in Farbe, rechts eine Angabe. */
function header(ctx, icon, label, color, right) {
  ICONS[icon](ctx, 12, 7, color);
  let room = 156;
  if (right) {
    font(ctx, 500, 13);
    const width = Math.min(80, ctx.measureText(right).width);
    text(ctx, right, 189, 19, { size: 13, weight: 500, color: COLOR.dim, align: "right", width: 80 });
    room = 156 - width - 8;
  }
  text(ctx, label, 32, 19, { size: 14, weight: 600, color: color, width: room });
}

function hint(ctx, value) {
  text(ctx, value, 12, 94, { size: 12, color: COLOR.faint, width: 176 });
}

/** Pegel, die sich bewegen, solange Musik läuft. */
function equalizer(ctx, x, y, color) {
  const now = Date.now() / 1000;
  for (let i = 0; i < 4; i += 1) {
    const height = 5 + Math.abs(Math.sin(now * (1.3 + i * 0.37) + i * 1.7)) * 13;
    ctx.fillStyle = color;
    roundRect(ctx, x + i * 6, y - height, 4, height, 1.5);
    ctx.fill();
  }
}

function dialProblem(ctx, problem) {
  header(ctx, "fokus", "Tagwerk", COLOR.dim);
  text(ctx, problem[0], 12, 56, { size: 20, weight: 700, color: COLOR.text, width: 176 });
  lines(ctx, problem[1], 12, 78, { size: 13, color: COLOR.dim, width: 176, lines: 2, lineHeight: 16 });
}

function dialFocus(ctx, entry) {
  if (entry.browse && tasks && tasks[entry.browse.index]) {
    const task = tasks[entry.browse.index];
    header(ctx, "fokus", "Aufgabe wählen", COLOR.accent, (entry.browse.index + 1) + " / " + tasks.length);
    lines(ctx, task.titel, 12, 46, { size: 19, minSize: 15, weight: 700, width: 176, lines: 2, lineHeight: 22 });
    hint(ctx, (task.kunde ? task.kunde + " · " : "") + (task.laeuft ? "Drücken: stoppen" : "Drücken: starten"));
    return;
  }
  if (status.mittagspause_sekunden != null) {
    header(ctx, "tasse", "Mittagspause", COLOR.green);
    text(ctx, clock(status.mittagspause_sekunden), 12, 66, { size: 40, weight: 700 });
    hint(ctx, "Drücken: weiterarbeiten");
    return;
  }
  if (!status.laeuft) {
    header(ctx, "fokus", "Fokus", COLOR.dim, "heute " + clock(status.heute_sekunden, false));
    lines(ctx, status.fokus || "Keine Aufgabe", 12, 46, { size: 18, minSize: 14, weight: 700, width: 176, lines: 2, lineHeight: 21 });
    playIcon(ctx, 12, 81, 13, COLOR.accent);
    text(ctx, "Drücken: starten", 30, 93, { size: 12, color: COLOR.dim, width: 160 });
    return;
  }
  ctx.fillStyle = COLOR.accentBg;
  ctx.fillRect(0, 0, 200, 100);
  header(ctx, "fokus", status.kunde || "Läuft", COLOR.accent, "heute " + clock(status.aufgabe_heute_sekunden, false));
  text(ctx, status.aufgabe, 12, 42, { size: 16, weight: 600, width: 176 });
  text(ctx, clock(taskSeconds(entry.settings)), 12, 80, { size: 38, weight: 700 });
  const progress = taskProgress();
  if (progress) bar(ctx, 12, 88, 176, 6, progress.value, progress.color);
}

function dialPomodoro(ctx) {
  const p = status.pomodoro;
  if (!status.pomodoro_an) {
    header(ctx, "tomate", "Pomodoro", COLOR.faint);
    text(ctx, "Aus", 12, 64, { size: 34, weight: 700, color: COLOR.dim });
    hint(ctx, "Drücken: einschalten");
    return;
  }
  if (!p) {
    header(ctx, "tomate", "Pomodoro", COLOR.accent);
    text(ctx, "Bereit", 12, 64, { size: 34, weight: 700 });
    hint(ctx, "Drücken: Timer starten");
    return;
  }
  if (p.phase === "bereit") {
    ctx.fillStyle = COLOR.greenBg;
    ctx.fillRect(0, 0, 200, 100);
    header(ctx, "tomate", "Pause vorbei", COLOR.green);
    text(ctx, "Weiter?", 12, 64, { size: 34, weight: 700, color: COLOR.green });
    hint(ctx, "Drücken: nächste Runde");
    return;
  }
  const work = p.phase === "arbeit";
  const color = work ? COLOR.accent : COLOR.green;
  if (!work) {
    ctx.fillStyle = COLOR.greenBg;
    ctx.fillRect(0, 0, 200, 100);
  }
  header(ctx, "tomate", work ? "Runde " + p.runde + " von " + p.runden : (p.lang ? "Lange Pause" : "Kurze Pause"), color);
  text(ctx, clock(p.rest_sekunden), 12, 66, { size: 40, weight: 700 });
  bar(ctx, 12, 76, 176, 6, p.dauer_sekunden ? 1 - p.rest_sekunden / p.dauer_sekunden : 0, color);
  text(ctx, work ? (status.laeuft ? status.aufgabe || "" : "Timer steht · drücken: weiter") : "Drücken: überspringen", 12, 95, { size: 12, color: COLOR.dim, width: 176 });
}

function pageDots(ctx, page) {
  dot(ctx, 178, 13, 2.6, page === 0 ? COLOR.text : COLOR.faint);
  dot(ctx, 187, 13, 2.6, page === 1 ? COLOR.text : COLOR.faint);
}

function dialToday(ctx, entry) {
  if (entry.page === 1) {
    const event = status.termin;
    if (!event) {
      header(ctx, "kalender", "Termine", COLOR.dim);
      pageDots(ctx, entry.page);
      text(ctx, "Heute keine mehr", 12, 62, { size: 20, weight: 700, color: COLOR.dim });
      return;
    }
    const soon = !event.laeuft && event.in_minuten <= 10;
    const color = event.laeuft ? COLOR.green : (soon ? COLOR.red : COLOR.accent);
    if (soon) {
      ctx.fillStyle = "#3a1f1a";
      ctx.fillRect(0, 0, 200, 100);
    }
    header(ctx, "kalender", event.laeuft ? "Jetzt" : "Nächster Termin", color);
    pageDots(ctx, entry.page);
    text(ctx, event.beginn, 12, 60, { size: 34, weight: 700, color: event.laeuft ? COLOR.text : (soon ? COLOR.red : COLOR.text) });
    text(ctx, eventLine(event), 188, 60, { size: 12, weight: 600, color: color, align: "right", width: 80 });
    text(ctx, event.titel, 12, event.laeuft ? 82 : 88, { size: 15, weight: 600, width: 176 });
    if (event.laeuft && event.dauer_minuten) bar(ctx, 12, 89, 176, 5, 1 - event.rest_minuten / event.dauer_minuten, COLOR.green);
    return;
  }
  const goal = status.heute_ziel_sekunden || 1;
  const done = status.heute_sekunden;
  const reached = done >= goal;
  header(ctx, "uhr", "Heute", reached ? COLOR.green : COLOR.accent);
  pageDots(ctx, entry.page);
  text(ctx, clock(done, false), 12, 62, { size: 38, weight: 700 });
  text(ctx, Math.round((done / goal) * 100) + " %", 188, 62, { size: 16, weight: 600, color: reached ? COLOR.green : COLOR.accent, align: "right" });
  bar(ctx, 12, 72, 176, 6, done / goal, reached ? COLOR.green : COLOR.accent);
  text(ctx, "Ziel " + clock(goal, false) + " · " + status.offen_heute + " offen · " + status.erledigt_heute + " erledigt", 12, 94, { size: 12, color: COLOR.dim, width: 176 });
}

function dialMusic(ctx) {
  const playing = status.musik === "spielt";
  header(ctx, "note", status.musik_quelle || "Fokusmusik", playing ? COLOR.accent : COLOR.dim);
  if (playing) equalizer(ctx, 166, 22, COLOR.accent);
  else pauseIcon(ctx, 176, 7, 12, COLOR.dim);
  if (status.musik === "aus" || !status.titel) {
    text(ctx, playing ? "Läuft" : "Stille", 12, 60, { size: 26, weight: 700, color: playing ? COLOR.text : COLOR.dim });
    hint(ctx, "Drücken: abspielen");
    return;
  }
  lines(ctx, status.titel, 12, 46, { size: 19, minSize: 15, weight: 700, width: 176, lines: status.kuenstler ? 1 : 2, lineHeight: 22, color: playing ? COLOR.text : COLOR.dim });
  if (status.kuenstler) text(ctx, status.kuenstler, 12, 68, { size: 14, color: COLOR.dim, width: 176 });
  hint(ctx, status.musik_weiter ? "Drehen: nächster Titel" : (playing ? "Drücken: Pause" : "Drücken: weiter"));
}

const DIAL_PAINTERS = { "dial-fokus": dialFocus, "dial-pomodoro": dialPomodoro, "dial-heute": dialToday, "dial-musik": dialMusic };

function draw(context) {
  const entry = contexts[context];
  if (!entry) return;
  if (entry.browse && Date.now() > entry.browse.until) entry.browse = null;
  const problem = problemText() || (status ? null : ["Verbindet …", ""]);
  if (entry.controller === "Encoder") {
    const painter = DIAL_PAINTERS[entry.name];
    if (!painter) return;
    const c = canvas(200, 100);
    if (problem && !(entry.browse && tasks)) dialProblem(c.ctx, problem);
    else painter(c.ctx, entry);
    publish(context, entry, "setFeedback", { canvas: c.element.toDataURL("image/png") });
    return;
  }
  const painter = KEY_PAINTERS[entry.name];
  if (!painter) return;
  const c = canvas(144, 144);
  if (problem) drawProblemKey(c.ctx, problem);
  else painter(c.ctx, entry.settings || {});
  publish(context, entry, "setImage", { image: c.element.toDataURL("image/png"), target: 0 });
}

function publish(context, entry, event, payload) {
  const key = payload.canvas || payload.image;
  if (entry.lastImage === key) return;
  entry.lastImage = key;
  send({ event: event, context: context, payload: payload });
}

setInterval(poll, 1000);
