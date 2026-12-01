// Einstellungsseite der Tagwerk-Aktionen: Schlüssel und Port (gemeinsam für alle Tasten).
/* global WebSocket, fetch, document */

let socket = null;
let uuid = null;
let globals = {};
let pending = null;

// Wird von der Stream-Deck-App aufgerufen
// eslint-disable-next-line no-unused-vars
function connectElgatoStreamDeckSocket(inPort, inUUID, inRegisterEvent) {
  uuid = inUUID;
  socket = new WebSocket("ws://127.0.0.1:" + inPort);
  socket.onopen = function () {
    socket.send(JSON.stringify({ event: inRegisterEvent, uuid: inUUID }));
    socket.send(JSON.stringify({ event: "getGlobalSettings", context: inUUID }));
  };
  socket.onmessage = function (event) {
    const message = JSON.parse(event.data);
    if (message.event === "didReceiveGlobalSettings") {
      globals = (message.payload && message.payload.settings) || {};
      document.getElementById("key").value = globals.key || "";
      document.getElementById("port").value = globals.port || 8766;
      check();
    }
  };
}

// eslint-disable-next-line no-unused-vars
function save() {
  globals = {
    key: document.getElementById("key").value.trim(),
    port: parseInt(document.getElementById("port").value, 10) || 8766,
  };
  if (socket && socket.readyState === 1) {
    socket.send(JSON.stringify({ event: "setGlobalSettings", context: uuid, payload: globals }));
  }
  clearTimeout(pending);
  pending = setTimeout(check, 400);
}

async function check() {
  const out = document.getElementById("state");
  out.classList.remove("ok");
  if (!globals.key) {
    out.textContent = "Schlüssel fehlt: in Tagwerk unter Einstellungen › Allgemein › Stream Deck kopieren und hier einfügen.";
    return;
  }
  try {
    const response = await fetch("http://127.0.0.1:" + (globals.port || 8766) + "/tagwerk/" + encodeURIComponent(globals.key) + "/status");
    if (response.ok) {
      out.textContent = "Verbunden mit Tagwerk ✓";
      out.classList.add("ok");
    } else {
      out.textContent = "Tagwerk antwortet, aber der Schlüssel passt nicht.";
    }
  } catch (error) {
    out.textContent = "Tagwerk nicht erreichbar: läuft Tagwerk, und ist die Steuerung eingeschaltet?";
  }
}
