// Einstellungsseite der Tagwerk-Aktionen: Aufgabe für „Aufgabe starten“, Zeitanzeige, Verbindung.
/* global WebSocket, fetch, document, TAGWERK_CONFIG */

const DEFAULT_PORT = 8766;
const CONFIG = (typeof TAGWERK_CONFIG === "object" && TAGWERK_CONFIG) || {};

let socket = null;
let uuid = null;
let action = "";
let settings = {};
let globals = {};
let pending = null;

const HELP = {
  "de.tagwerk.timer": "Drücken startet oder stoppt die Fokus-Aufgabe. Die Taste zeigt die laufende Zeit.",
  "de.tagwerk.dial-fokus": "<b>Drehen</b>: Aufgabe wählen · <b>Drücken</b>: starten/stoppen · <b>Tippen</b>: Fokus öffnen · <b>Lange tippen</b>: Zeit nachtragen",
  "de.tagwerk.dial-pomodoro": "<b>Drücken</b>: einschalten, Pause überspringen oder weiter · <b>Tippen</b>: Fokus öffnen · <b>Lange tippen</b>: Pomodoro an/aus",
  "de.tagwerk.dial-heute": "<b>Drehen</b> oder <b>Tippen</b>: Heute ↔ nächster Termin · <b>Drücken</b>: Tagwerk öffnen · <b>Lange tippen</b>: Tag abschließen",
  "de.tagwerk.dial-musik": "<b>Drücken</b> oder <b>Tippen</b>: Wiedergabe/Pause · <b>Drehen</b> nach rechts: nächster Titel",
  "de.tagwerk.heute": "Zeigt die erfasste Zeit gegen das Tagesziel. Drücken öffnet Tagwerk.",
  "de.tagwerk.termin": "Zeigt den nächsten Termin von heute. Drücken öffnet Tagwerk.",
};

function connection() {
  if (globals.override && globals.key) return { key: globals.key, port: parseInt(globals.port, 10) || DEFAULT_PORT };
  if (CONFIG.key) return { key: CONFIG.key, port: parseInt(CONFIG.port, 10) || DEFAULT_PORT };
  return { key: globals.key || "", port: parseInt(globals.port, 10) || DEFAULT_PORT };
}

function base() {
  const c = connection();
  return "http://127.0.0.1:" + c.port + "/tagwerk/" + encodeURIComponent(c.key);
}

function sendJSON(message) {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(message));
}

// Wird von der Stream-Deck-App aufgerufen
// eslint-disable-next-line no-unused-vars
function connectElgatoStreamDeckSocket(inPort, inUUID, inRegisterEvent, inInfo, inActionInfo) {
  uuid = inUUID;
  try {
    const info = JSON.parse(inActionInfo || "{}");
    action = info.action || "";
    settings = (info.payload && info.payload.settings) || {};
  } catch (error) {
    settings = {};
  }
  setUp();
  socket = new WebSocket("ws://127.0.0.1:" + inPort);
  socket.onopen = function () {
    sendJSON({ event: inRegisterEvent, uuid: inUUID });
    sendJSON({ event: "getGlobalSettings", context: inUUID });
  };
  socket.onmessage = function (event) {
    const message = JSON.parse(event.data);
    if (message.event === "didReceiveGlobalSettings") {
      globals = (message.payload && message.payload.settings) || {};
      document.getElementById("key").value = globals.override ? globals.key || "" : "";
      document.getElementById("port").value = globals.override ? globals.port || "" : "";
      check();
      if (action === "de.tagwerk.aufgabe") loadTasks();
    } else if (message.event === "didReceiveSettings") {
      settings = (message.payload && message.payload.settings) || {};
    }
  };
}

function setUp() {
  const show = function (id, visible) { document.getElementById(id).classList.toggle("hidden", !visible); };
  show("task-section", action === "de.tagwerk.aufgabe");
  show("time-section", action === "de.tagwerk.timer" || action === "de.tagwerk.dial-fokus");
  document.getElementById("zeit").value = settings.zeit || "";
  document.getElementById("help").innerHTML = HELP[action] || "";
}

// eslint-disable-next-line no-unused-vars
function saveTime() {
  settings.zeit = document.getElementById("zeit").value;
  sendJSON({ event: "setSettings", context: uuid, payload: settings });
}

// eslint-disable-next-line no-unused-vars
function saveTask() {
  const select = document.getElementById("task");
  settings.taskID = select.value;
  settings.title = select.value ? select.options[select.selectedIndex].dataset.title : "";
  sendJSON({ event: "setSettings", context: uuid, payload: settings });
}

async function loadTasks() {
  const select = document.getElementById("task");
  let list = [];
  try {
    const response = await fetch(base() + "/aufgaben");
    if (response.ok) list = (await response.json()).aufgaben || [];
  } catch (error) {
    list = [];
  }
  select.innerHTML = "";
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = list.length ? "Bitte wählen" : "Keine Aufgaben (läuft Tagwerk?)";
  select.appendChild(empty);
  const groups = { laeuft: "Läuft gerade", heute: "Heute", standard: "Standardaufgaben" };
  Object.keys(groups).forEach(function (kind) {
    const items = list.filter(function (task) { return task.art === kind; });
    if (!items.length) return;
    const group = document.createElement("optgroup");
    group.label = groups[kind];
    items.forEach(function (task) {
      const option = document.createElement("option");
      option.value = task.id;
      option.dataset.title = task.titel;
      option.textContent = task.titel + (task.kunde ? " · " + task.kunde : "");
      group.appendChild(option);
    });
    select.appendChild(group);
  });
  // Gewählte Aufgabe ist heute nicht (mehr) in der Liste: trotzdem anzeigen
  if (settings.taskID && !list.some(function (task) { return task.id === settings.taskID; })) {
    const option = document.createElement("option");
    option.value = settings.taskID;
    option.dataset.title = settings.title || "Aufgabe";
    option.textContent = (settings.title || "Aufgabe") + " (gewählt)";
    select.appendChild(option);
  }
  select.value = settings.taskID || "";
}

// eslint-disable-next-line no-unused-vars
function saveConnection() {
  const key = document.getElementById("key").value.trim();
  globals = { key: key, port: parseInt(document.getElementById("port").value, 10) || DEFAULT_PORT, override: key.length > 0 };
  sendJSON({ event: "setGlobalSettings", context: uuid, payload: globals });
  clearTimeout(pending);
  pending = setTimeout(check, 400);
}

async function check() {
  const out = document.getElementById("state");
  out.classList.remove("ok");
  const source = globals.override && globals.key ? "eigener Schlüssel" : (CONFIG.key ? "Schlüssel von Tagwerk" : "");
  if (!connection().key) {
    out.textContent = "Schlüssel fehlt: in Tagwerk unter Einstellungen › Allgemein › Stream Deck das Plugin installieren.";
    document.getElementById("manual").open = true;
    return;
  }
  try {
    const response = await fetch(base() + "/status");
    if (response.ok) {
      out.textContent = "Verbunden mit Tagwerk ✓ (" + source + ")";
      out.classList.add("ok");
    } else {
      out.textContent = "Tagwerk antwortet, aber der Schlüssel passt nicht. In Tagwerk das Plugin neu installieren.";
    }
  } catch (error) {
    out.textContent = "Tagwerk nicht erreichbar: läuft Tagwerk, und ist die Steuerung eingeschaltet?";
  }
}
