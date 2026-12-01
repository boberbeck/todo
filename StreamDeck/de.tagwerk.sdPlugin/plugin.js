// Tagwerk für das Stream Deck: Tasten lösen Aktionen in Tagwerk aus (lokal, mit Schlüssel),
// Timer, Mittagspause, Pomodoro und Musik zeigen jede Sekunde den Stand.
/* global WebSocket, fetch */

const PREFIX = "de.tagwerk.";
const LIVE = ["timer", "pause", "pomodoro", "musik"];

let socket = null;
let pluginUUID = null;
let settings = { port: 8766, key: "" };
let status = null;
const contexts = {}; // context → Aktion
const shownTitles = {}; // context → zuletzt gesetzter Titel

function send(message) {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(message));
}

function actionName(uuid) {
  return String(uuid || "").replace(PREFIX, "");
}

function base() {
  return "http://127.0.0.1:" + (parseInt(settings.port, 10) || 8766) + "/tagwerk/" + encodeURIComponent(settings.key || "");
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
    const message = JSON.parse(event.data);
    switch (message.event) {
      case "didReceiveGlobalSettings":
        settings = Object.assign({ port: 8766, key: "" }, (message.payload && message.payload.settings) || {});
        poll();
        break;
      case "willAppear":
        contexts[message.context] = message.action;
        delete shownTitles[message.context];
        send({ event: "getGlobalSettings", context: pluginUUID });
        render();
        break;
      case "willDisappear":
        delete contexts[message.context];
        delete shownTitles[message.context];
        break;
      case "keyDown":
        trigger(message.action, message.context);
        break;
      default:
        break;
    }
  };
}

async function trigger(uuid, context) {
  if (!settings.key) {
    send({ event: "showAlert", context: context });
    return;
  }
  try {
    const response = await fetch(base() + "/" + actionName(uuid));
    if (!response.ok) throw new Error(String(response.status));
    send({ event: "showOk", context: context });
    poll();
  } catch (error) {
    send({ event: "showAlert", context: context });
  }
}

async function poll() {
  const visible = Object.values(contexts).some(function (uuid) { return LIVE.indexOf(actionName(uuid)) >= 0; });
  if (!visible) return;
  if (!settings.key) {
    status = null;
  } else {
    try {
      const response = await fetch(base() + "/status");
      status = response.ok ? await response.json() : null;
    } catch (error) {
      status = null;
    }
  }
  render();
}

function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(rest).padStart(2, "0");
  return hours > 0 ? hours + ":" + mm + ":" + ss : minutes + ":" + ss;
}

function short(text, length) {
  if (!text) return "";
  return text.length > length ? text.slice(0, length - 1) + "…" : text;
}

function titleFor(name) {
  if (!status) {
    return name === "timer" ? (settings.key ? "Tagwerk\naus" : "Schlüssel\nfehlt") : null;
  }
  switch (name) {
    case "timer":
      return status.laeuft ? clock(status.sekunden) + "\n" + short(status.aufgabe, 10) : "Start\n" + short(status.fokus || "", 10);
    case "pause":
      return status.mittagspause_sekunden != null ? "Mittag\n" + clock(status.mittagspause_sekunden) : "Mittag";
    case "pomodoro":
      if (!status.pomodoro_an) return "Pomodoro\naus";
      if (!status.pomodoro) return "Pomodoro";
      if (status.pomodoro.phase === "bereit") return "Weiter?";
      return (status.pomodoro.phase === "arbeit" ? "Fokus" : "Pause") + "\n" + clock(status.pomodoro.rest_sekunden);
    case "musik":
      if (status.musik === "spielt") return "▶︎\n" + short(status.titel || "", 9);
      return status.musik === "pausiert" ? "Pause" : "Musik";
    default:
      return null;
  }
}

function render() {
  Object.keys(contexts).forEach(function (context) {
    const name = actionName(contexts[context]);
    if (LIVE.indexOf(name) < 0) return;
    const title = titleFor(name);
    if (title == null || shownTitles[context] === title) return;
    shownTitles[context] = title;
    send({ event: "setTitle", context: context, payload: { title: title, target: 0 } });
  });
}

setInterval(poll, 1000);
