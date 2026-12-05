// Tagwerk für Windows: Hauptprozess. Ein Fenster, Symbol im Infobereich der Taskleiste, „Schnell erfassen“ von
// überall (Strg+Alt+Leertaste), Mitteilungen für Pomodoro, Claude-Anbindung und die Daten im Ordner %APPDATA%\Tagwerk.
import {
  app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, Notification, powerMonitor,
  session, shell, Tray,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import * as Claude from "./claude";
import { ControlServer, makeToken, type ControlHooks } from "./control";
import * as Outlook from "./outlook";
import { log, setLogFile, tail } from "./log";
import { Model } from "./model";
import { Secrets } from "./secrets";
import * as Spotify from "./spotify";
import * as StreamDeck from "./streamdeck";
import { transcriptText } from "./transcript";
import { meetingPrompt, type MeetingContext } from "../core/meetings";
import { parseYouTube, YOUTUBE_ORIGIN } from "../core/focusSources";
import { Updater } from "./updater";

const isDev = !app.isPackaged;
let mainWindow: BrowserWindow | null = null;
let captureWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let model: Model;
let quitting = false;
let broadcastTimer: NodeJS.Timeout | null = null;
let updater: Updater;
let secretsStore: Secrets;
let control: ControlServer;
// Stand der Fokusmusik, wie ihn das Fenster meldet (für Stream Deck)
let musicInfo: ReturnType<ControlHooks["music"]> = { state: "aus", source: "Keine", title: null, artist: null, canSkip: false };

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showMain());
}

app.setAppUserModelId("de.tagwerk.windows");

function assetPath(name: string): string {
  return path.join(app.getAppPath(), "assets", name);
}

function rendererURL(hash = ""): string {
  if (process.env.TAGWERK_DEV_URL) return `${process.env.TAGWERK_DEV_URL}#${hash}`;
  return `file://${path.join(app.getAppPath(), "dist", "renderer", "index.html").replace(/\\/g, "/")}#${hash}`;
}

function createMainWindow(route = "/") {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: "#161513",
    title: "Tagwerk",
    icon: assetPath("icon.png"),
    autoHideMenuBar: true,
    // Musik, Gong und Uhr laufen auch, wenn das Fenster im Infobereich liegt
    webPreferences: {
      preload: path.join(app.getAppPath(), "dist", "preload.js"), contextIsolation: true, sandbox: false, backgroundThrottling: false,
      // nur für den sichtbaren YouTube-Player im Fokus (eigene Sitzung, ohne Zugriff auf Tagwerk)
      webviewTag: true,
    },
  });
  mainWindow.removeMenu();
  void mainWindow.loadURL(rendererURL(route));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.on("close", (event) => {
    if (!quitting && model.settings.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
}

function showMain(route?: string) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    // Frisch geöffnet: Ziel gleich mitladen („Zeit nachtragen“ öffnet sich auf Start)
    createMainWindow(route && route !== "/logtime" ? route : "/");
    if (route === "/logtime") mainWindow!.webContents.once("did-finish-load", () => mainWindow?.webContents.send("navigate", route));
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (route) mainWindow.webContents.send("navigate", route);
}

// MARK: Steuerung (Stream Deck, Links)

function controlToken(): string {
  let token = secretsStore.get("control");
  if (!token) {
    token = makeToken();
    secretsStore.set("control", token);
  }
  return token;
}

function refreshControlInfo() {
  model.control = {
    enabled: model.settings.controlEnabled,
    status: control?.status ?? null,
    port: model.settings.controlPort,
    pluginInstalled: StreamDeck.isInstalled(),
    pluginBundled: !!StreamDeck.bundledFolder(app.getAppPath(), process.resourcesPath),
  };
  broadcast();
}

function startControl() {
  control.start(model.settings.controlPort);
  try {
    if (StreamDeck.syncInstalledConfig(controlToken(), model.settings.controlPort)) {
      log("info", "Steuerung", "Schlüssel und Port im installierten Stream-Deck-Plugin aktualisiert");
    }
  } catch (error) {
    log("warning", "Steuerung", `Stream-Deck-Plugin nicht aktualisiert: ${(error as Error).message}`);
  }
}

function setControlEnabled(enabled: boolean) {
  model.updateSettings({ controlEnabled: enabled });
  if (enabled) startControl();
  else control.stop();
  refreshControlInfo();
}

async function installStreamDeckPlugin(): Promise<string> {
  const source = StreamDeck.bundledFolder(app.getAppPath(), process.resourcesPath);
  if (!source) return "Das Plugin fehlt in dieser Fassung von Tagwerk.";
  if (!model.settings.controlEnabled) setControlEnabled(true);
  let file: string;
  try {
    file = StreamDeck.makePackage(source, controlToken(), model.settings.controlPort, app.getPath("temp"));
  } catch (error) {
    return `Plugin nicht gepackt: ${(error as Error).message}`;
  }
  const problem = await shell.openPath(file);
  if (problem) return `Die Stream-Deck-App öffnet die Datei nicht (${problem}). Ist sie installiert? Download: elgato.com/downloads`;
  log("info", "Steuerung", "Stream-Deck-Plugin mit Schlüssel zum Installieren geöffnet");
  setTimeout(refreshControlInfo, 15_000);
  return "Stream Deck öffnet sich und installiert das Plugin, mit Schlüssel. Danach die Tagwerk-Aktionen auf Tasten oder Drehregler ziehen, fertig.";
}

/** Musik steuert das Fenster (Klangwelt, Radio und YouTube spielen dort); ohne Fenster Spotify direkt. */
function sendMusic(command: "toggle" | "next") {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("music", command);
  } else if (model.settings.musicSource === "spotify") {
    void (command === "toggle" ? Spotify.playPause() : Spotify.next());
  }
}

const controlHooks: ControlHooks = {
  music: () => musicInfo,
  musicToggle: () => sendMusic("toggle"),
  musicNext: () => sendMusic("next"),
  showMain: (route) => showMain(route),
  showCapture: () => showCapture(),
  logTime: () => showMain("/logtime"),
};

function showCapture() {
  if (captureWindow && !captureWindow.isDestroyed()) {
    captureWindow.show();
    captureWindow.focus();
    return;
  }
  captureWindow = new BrowserWindow({
    width: 560,
    height: 150,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: "#1c1a18",
    webPreferences: { preload: path.join(app.getAppPath(), "dist", "preload.js"), contextIsolation: true, sandbox: false },
  });
  void captureWindow.loadURL(rendererURL("/capture"));
  captureWindow.on("blur", () => captureWindow?.close());
}

/** Zustand an alle Fenster (gebündelt, höchstens alle 80 ms). */
function broadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    const state = model.state();
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send("state", state);
    }
    updateTray();
  }, 80);
}

function updateTray() {
  if (!tray) return;
  tray.setToolTip(model.trayTitle());
  const running = model.runningEntry;
  const standing = model.data.tasks.filter((t) => t.isStanding && t.parentID === null);
  const today = model.todayTasks.filter((t) => t.status !== "done").slice(0, 8);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: model.trayTitle(), enabled: false },
    { type: "separator" },
    running
      ? { label: "Timer stoppen", click: () => model.stopTimer() }
      : { label: model.focusTask ? `Starten: ${model.focusTask.title}` : "Keine Aufgabe für heute", enabled: !!model.focusTask, click: () => model.toggleTimerForFocus() },
    model.runningBreak
      ? { label: "Mittagspause beenden", click: () => model.endBreak(true) }
      : { label: "Mittagspause", click: () => model.startBreak() },
    { label: "Erledigt", enabled: !!model.focusTask, click: () => model.focusTask && model.complete(model.focusTask.id) },
    {
      label: "Andere Aufgabe starten",
      submenu: [
        ...today.map((t) => ({ label: t.title, click: () => model.startTimer(t.id) })),
        ...(standing.length ? [{ type: "separator" as const }] : []),
        ...standing.map((t) => ({ label: t.title, click: () => model.startTimer(t.id) })),
      ],
    },
    { type: "separator" },
    { label: "Schnell erfassen …", accelerator: model.settings.quickCaptureShortcut, click: () => showCapture() },
    { label: "Tagwerk öffnen", click: () => showMain() },
    { type: "separator" },
    { label: "Beenden", click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  const image = nativeImage.createFromPath(assetPath("tray.png"));
  tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);
  tray.on("click", () => showMain());
  updateTray();
}

function registerShortcut() {
  globalShortcut.unregisterAll();
  mediaKeysOn = false;
  updateMediaKeys();
  const accelerator = model.settings.quickCaptureShortcut;
  if (!accelerator) return;
  try {
    if (!globalShortcut.register(accelerator, () => showCapture())) {
      log("warning", "Kürzel", `${accelerator} ist schon belegt`);
    }
  } catch (error) {
    log("warning", "Kürzel", `${accelerator}: ${(error as Error).message}`);
  }
}

// Medientasten (Play/Pause, Weiter) steuern Musik, die in Tagwerk spielt (Klangwelt, Radio, YouTube): solange sie spielt
// und eine Viertelstunde nach dem Anhalten. Danach gehören die Tasten wieder anderen Apps; Spotify steuert sie ohnehin selbst.
let mediaKeysOn = false;
let mediaKeysUntil = 0;
const IN_APP_SOURCES = ["Klangwelt", "Internetradio", "YouTube"];

function updateMediaKeys() {
  const inApp = IN_APP_SOURCES.includes(musicInfo.source);
  if (inApp && musicInfo.state === "spielt") mediaKeysUntil = Date.now() + 15 * 60_000;
  const want = inApp && musicInfo.state !== "aus" && Date.now() < mediaKeysUntil;
  if (want === mediaKeysOn) return;
  if (want) {
    try {
      const playPause = globalShortcut.register("MediaPlayPause", () => sendMusic("toggle"));
      const next = globalShortcut.register("MediaNextTrack", () => sendMusic("next"));
      mediaKeysOn = playPause || next;
      if (!mediaKeysOn) log("warning", "Medientasten", "Play/Pause ist von einer anderen App belegt");
    } catch (error) {
      log("warning", "Medientasten", (error as Error).message);
    }
  } else {
    globalShortcut.unregister("MediaPlayPause");
    globalShortcut.unregister("MediaNextTrack");
    mediaKeysOn = false;
  }
}

// Befehle aus dem Fenster: Name → Funktion. Nur was hier steht, ist erlaubt.
function commands(): Record<string, (...args: any[]) => unknown> {
  const m = model;
  return {
    addTask: (title, options) => m.addTask(title, options)?.id ?? null,
    updateTask: (id, patch) => m.updateTask(id, patch),
    deleteTask: (id) => m.deleteTask(id),
    complete: (id) => m.complete(id),
    reopen: (id) => m.reopen(id),
    plan: (id, day) => m.plan(id, day),
    reorderDay: (day, ids) => m.reorderDay(day, ids),
    reorderSubtasks: (parent, ids) => m.reorderSubtasks(parent, ids),
    focus: (id) => m.focus(id),
    focusNext: () => m.focusNext(),
    startTimer: (id) => m.startTimer(id),
    startTimerSince: (id, since) => m.startTimerSince(id, since),
    stopTimer: () => m.stopTimer(),
    toggleTimer: (id) => m.toggleTimer(id),
    toggleTimerForFocus: () => m.toggleTimerForFocus(),
    switchTask: (id) => m.switchTask(id),
    addEntry: (taskID, start, end, note) => m.addEntry(taskID, start, end, note),
    addEntryWithNewTask: (title, start, end, customerID) => m.addEntryWithNewTask(title, start, end, customerID),
    updateEntry: (id, patch) => m.updateEntry(id, patch),
    deleteEntry: (id) => m.deleteEntry(id),
    startBreak: () => m.startBreak(),
    endBreak: (resume) => m.endBreak(resume),
    addBreak: (start, end) => m.addBreak(start, end),
    deleteBreak: (id) => m.deleteBreak(id),
    addCustomer: (name) => m.addCustomer(name)?.id ?? null,
    updateCustomer: (id, patch) => m.updateCustomer(id, patch),
    deleteCustomer: (id) => m.deleteCustomer(id),
    skipPomodoroBreak: () => m.skipPomodoroBreak(),
    continuePomodoro: () => m.continuePomodoro(),
    endPomodoro: () => m.endPomodoro(),
    updateSettings: (patch) => {
      const before = m.settings.quickCaptureShortcut;
      const port = m.settings.controlPort;
      m.updateSettings(patch);
      if (patch.quickCaptureShortcut !== undefined && patch.quickCaptureShortcut !== before) registerShortcut();
      if (patch.controlPort !== undefined && patch.controlPort !== port && m.settings.controlEnabled) {
        startControl();
        refreshControlInfo();
      }
    },
    setReflection: (day, text) => m.setReflection(day, text),
    setMEToken: (value) => m.setMEToken(value),
    testManageEngine: () => m.testManageEngine(),
    searchTechnicians: (query) => m.searchTechnicians(query),
    importTickets: () => m.importTickets(),
    findTickets: (query) => m.findTickets(query),
    assignTicket: (id, ticket) => m.assignTicket(id, ticket),
    bookDay: (day, overrides) => m.bookDay(day, overrides),
    retryManageEngine: () => m.retryManageEngine(),
    skipLine: (day, id, minutes) => m.skipLine(day, id, minutes),
    unskipLine: (day, id) => m.unskipLine(day, id),
    skipOpenWorklogs: (day) => m.skipOpenWorklogs(day),
    ignoreOpenDays: (days) => m.ignoreOpenDays(days),
    resolveIdle: (choice) => m.resolveIdle(choice),
    schedule: (id, start) => m.schedule(id, start),
    autoScheduleToday: () => m.autoScheduleToday(),
    finishPlanning: () => m.finishPlanning(),
    addAbsence: (kind, from, through, half, note) => m.addAbsence(kind, from, through, half, note),
    removeAbsence: (day) => m.removeAbsence(day),
    moveOpenTasks: (day) => m.moveOpenTasks(day),
    addLongGoal: (title, due, target, customer) => m.addLongGoal(title, due, target, customer),
    updateLongGoal: (id, patch) => m.updateLongGoal(id, patch),
    deleteLongGoal: (id) => m.deleteLongGoal(id),
    addWeeklyGoal: (week, title, customer) => m.addWeeklyGoal(week, title, customer),
    toggleWeeklyGoal: (id) => m.toggleWeeklyGoal(id),
    deleteWeeklyGoal: (id) => m.deleteWeeklyGoal(id),
    saveFile: async (name, content) => {
      const result = await dialog.showSaveDialog(mainWindow!, { defaultPath: String(name) });
      if (result.canceled || !result.filePath) return null;
      fs.writeFileSync(result.filePath, String(content), "utf8");
      return result.filePath;
    },
    dismissToast: () => { m.toast = null; broadcast(); },
    // Fenster und System
    copy: (text) => clipboard.writeText(String(text)),
    openExternal: (url) => (/^(https?|spotify|mailto):/i.test(String(url)) ? shell.openExternal(String(url)) : undefined),
    openDataFolder: () => shell.openPath(app.getPath("userData")),
    showCapture: () => showCapture(),
    closeCapture: () => captureWindow?.close(),
    showMain: (route) => showMain(route),
    log: () => tail(300),
    chooseDatabase: async () => {
      const result = await dialog.showOpenDialog(mainWindow!, {
        title: "Mac-Datenbank wählen (tagwerk.sqlite)",
        filters: [{ name: "Tagwerk-Datenbank", extensions: ["sqlite", "db"] }],
        properties: ["openFile"],
      });
      return result.canceled ? null : result.filePaths[0];
    },
    importDatabase: (file) => m.importDatabase(String(file)),
    backupNow: () => { m.backup(true); return path.join(app.getPath("userData"), "Sicherungen"); },
    claudeInstall: () => { const r = Claude.install(); broadcast(); return r; },
    claudeSnippet: () => Claude.snippet(),
    claudeCodeCommand: () => Claude.claudeCodeCommand(),
    claudeConfigFile: () => Claude.configFile(),
    // Spotify im Fokus
    spotifyURI: (text) => Spotify.spotifyURI(String(text)),
    spotifyOpen: (uri) => Spotify.open(String(uri)),
    spotifyStatus: () => Spotify.nowPlaying(),
    spotifyPlayPause: () => Spotify.playPause(),
    spotifyPlay: () => Spotify.play(),
    spotifyPause: () => Spotify.pause(),
    spotifyNext: () => Spotify.next(),
    setAutoStart: (enabled) => app.setLoginItemSettings({ openAtLogin: !!enabled }),
    checkUpdate: () => updater.check(),
    loadCalendar: (from, through) => m.loadCalendar(from, through),
    logEvent: (id, title, customer) => m.logEvent(id, title, customer),
    importOutlookMails: () => m.importOutlookMails(),
    importSelectedMails: (today) => m.importSelectedMails(!!today),
    openMail: (id) => Outlook.openMail(String(id)),
    installUpdate: () => updater.install(() => { quitting = true; }),
    setGitHubToken: (value) => { secretsStore.set("github", String(value).trim()); void updater.check(); broadcast(); },
    autoStart: () => app.getLoginItemSettings().openAtLogin,
    // Meetings und Kundenordner
    meetingContextForTask: (taskID) => m.meetingContextForTask(taskID),
    meetingSuggestedCustomer: (context: MeetingContext) => m.suggestedMeetingCustomer(context),
    meetingSave: (context: MeetingContext, customerID) => m.saveMeeting(context, customerID ?? null),
    meetingProcessed: (context: MeetingContext) => m.markMeetingProcessed(context),
    meetingStoreText: (context: MeetingContext, customerID, text) => m.storeTranscript(context, customerID ?? null, String(text ?? "")),
    meetingStoreClipboard: async (context: MeetingContext, customerID) => {
      const text = await clipboard.readText();
      if (!text.trim()) throw new Error("In der Zwischenablage ist kein Text.");
      return m.storeTranscript(context, customerID ?? null, text);
    },
    meetingStoreBytes: (context: MeetingContext, customerID, name, bytes) =>
      m.storeTranscript(context, customerID ?? null, transcriptText(String(name), Buffer.from(bytes as Uint8Array))),
    meetingChooseFile: async (context: MeetingContext, customerID) => {
      const result = await dialog.showOpenDialog(mainWindow!, {
        title: "Transkript wählen (Teams .vtt oder .docx, Text)",
        filters: [{ name: "Transkript", extensions: ["vtt", "docx", "txt", "md", "srt", "html", "htm"] }, { name: "Alle Dateien", extensions: ["*"] }],
        properties: ["openFile"],
      });
      if (result.canceled || !result.filePaths[0]) return null;
      const file = result.filePaths[0];
      return m.storeTranscript(context, customerID ?? null, transcriptText(path.basename(file), fs.readFileSync(file)));
    },
    customerEnsureFolder: (customerID) => m.ensureFolder(customerID),
    customerChooseFolder: async (customerID) => {
      const result = await dialog.showOpenDialog(mainWindow!, { title: "Ordner für den Kunden wählen", properties: ["openDirectory", "createDirectory"] });
      if (result.canceled || !result.filePaths[0]) return null;
      m.setCustomerFolder(customerID, result.filePaths[0]);
      return result.filePaths[0];
    },
    customerClearFolder: (customerID) => m.setCustomerFolder(customerID, null),
    chooseCustomerFoldersBase: async () => {
      const result = await dialog.showOpenDialog(mainWindow!, { title: "Basisordner für Kundenordner", properties: ["openDirectory", "createDirectory"] });
      if (result.canceled || !result.filePaths[0]) return null;
      m.updateSettings({ customerFoldersBase: result.filePaths[0] });
      return result.filePaths[0];
    },
    customerFoldersBase: () => m.customerFoldersBase,
    showInFolder: (target) => {
      const file = String(target);
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) void shell.openPath(file);
      else shell.showItemInFolder(file);
    },
    openClaudeCode: async (customerID, meetingID) => {
      const folder = customerID ? m.ensureFolder(customerID) : app.getPath("home");
      const meeting = m.meeting(meetingID);
      const how = await Claude.openClaudeCode(folder, meeting?.transcriptPath ? meetingPrompt(meeting) : null);
      log("info", "Claude Code", meeting ? "Für ein Meeting geöffnet" : "Im Kundenordner geöffnet");
      return how === "app"
        ? "Claude öffnet eine neue Code-Sitzung im Ordner; die Bitte steht schon da (mit Enter senden)."
        : "Claude Code startet in einem PowerShell-Fenster im Ordner.";
    },
    // Stream Deck
    controlEnable: (enabled) => setControlEnabled(!!enabled),
    controlInstallPlugin: () => installStreamDeckPlugin(),
    controlToken: () => controlToken(),
    controlURL: (action) => `http://127.0.0.1:${m.settings.controlPort}/tagwerk/${controlToken()}/${String(action)}`,
    controlRefresh: () => refreshControlInfo(),
    // Klangwelt: Sekunden seit der letzten Eingabe (Tippen macht sie lebendiger)
    inputIdleSeconds: () => powerMonitor.getSystemIdleTime(),
    // YouTube im Fokus: Link aus der Zwischenablage vorschlagen, wenn dort einer liegt
    youtubeFromClipboard: async () => {
      const text = (await clipboard.readText()).trim();
      return text.length <= 500 && parseYouTube(text) ? text : null;
    },
    musicReport: (info) => {
      if (info && typeof info === "object") musicInfo = { ...musicInfo, ...info };
      updateMediaKeys();
    },
  };
}

function notify(title: string, body: string, sound?: string) {
  if (Notification.isSupported()) new Notification({ title, body, icon: assetPath("icon.png"), silent: true }).show();
  // Den Gong spielt das Fenster (eigene Töne, Lautstärke aus den Einstellungen)
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send("chime", sound ?? "resume");
}

/** YouTube-Player im Fokus: eigene Sitzung, eingeschränkte Gast-Seite, Links öffnen im Browser. */
const YOUTUBE_PARTITION = "persist:youtube";

function guardWebviews() {
  const youtube = session.fromPartition(YOUTUBE_PARTITION);
  youtube.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  // Der Player meldet sich mit der Herkunft von Tagwerk (YouTube verlangt eine, sonst Fehler 153)
  youtube.webRequest.onBeforeSendHeaders(
    { urls: ["https://www.youtube.com/*", "https://www.youtube-nocookie.com/*"] },
    (details, callback) => {
      const headers = details.requestHeaders;
      if (!headers.Referer && !headers.referer) headers.Referer = `${YOUTUBE_ORIGIN}/`;
      callback({ requestHeaders: headers });
    },
  );
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (event, webPreferences, params) => {
      // Nur der leere Player in der YouTube-Sitzung, ohne Node und ohne eigenes preload
      delete webPreferences.preload;
      webPreferences.nodeIntegration = false;
      webPreferences.nodeIntegrationInSubFrames = false;
      webPreferences.contextIsolation = true;
      webPreferences.sandbox = true;
      if (params.partition !== YOUTUBE_PARTITION || (params.src && params.src !== "about:blank")) event.preventDefault();
    });
    if (contents.getType() !== "webview") return;
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//.test(url)) void shell.openExternal(url);
      return { action: "deny" };
    });
    contents.on("will-navigate", (event, url) => {
      event.preventDefault();
      if (/^https:\/\//.test(url)) void shell.openExternal(url);
    });
  });
}

app.whenReady().then(() => {
  guardWebviews();
  const dataDir = process.env.TAGWERK_DATA || app.getPath("userData");
  setLogFile(dataDir);
  const secrets = new Secrets(path.join(dataDir, "zugang.bin"));
  secretsStore = secrets;
  model = new Model({
    dataDir,
    version: app.getVersion(),
    fetch: (url, init) => net.fetch(url, init as RequestInit) as any,
    getSecret: (name) => secrets.get(name),
    setSecret: (name, value) => secrets.set(name, value),
    notify,
    log,
    changed: () => broadcast(),
    claudeConfigured: () => Claude.isConfigured(),
    outlook: { events: Outlook.events, flaggedMails: Outlook.flaggedMails, selectedMails: Outlook.selectedMails },
  });
  updater = new Updater(() => secrets.get("github"), () => { model.update = updater.state; broadcast(); }, (level, message) => log(level, "Update", message));
  model.update = updater.state;
  control = new ControlServer(model, controlHooks, controlToken, (level, message) => {
    log(level, "Steuerung", message);
    refreshControlInfo();
  });
  if (model.settings.controlEnabled) startControl();
  refreshControlInfo();
  log("info", "Start", `Tagwerk ${app.getVersion()} (${updater.state.current}) für Windows, Daten: ${model.store.file}`);

  ipcMain.handle("state", () => model.state());
  ipcMain.handle("call", async (_event, name: string, args: unknown[]) => {
    const table = commands();
    const fn = table[name];
    if (!fn) throw new Error(`Unbekannter Befehl: ${name}`);
    try {
      return await fn(...(args ?? []));
    } catch (error) {
      log("error", "Befehl", `${name}: ${(error as Error).message}`);
      throw error;
    }
  });

  createMainWindow();
  createTray();
  registerShortcut();

  setInterval(() => {
    try {
      model.tick();
    } catch (error) {
      log("error", "Takt", (error as Error).message);
    }
  }, 1000);
  setInterval(() => model.idleDetected(powerMonitor.getSystemIdleTime()), 30_000);
  // Updates: beim Start (nach einer Minute) und dann stündlich; installiert wird still, wenn gerade nichts los ist
  const checkUpdates = () => { if (model.settings.updateAuto && app.isPackaged) void updater.check(); };
  setTimeout(checkUpdates, 60_000);
  setInterval(checkUpdates, 3_600_000);
  setInterval(() => {
    const quiet = powerMonitor.getSystemIdleTime() >= 180 && !model.pomodoro && !model.idlePrompt;
    if (model.settings.updateAuto && model.settings.updateAutoInstall && updater.state.available && !updater.state.installing && quiet) {
      void updater.install(() => { quitting = true; });
    }
  }, 30_000);
  setInterval(updateTray, 30_000);
  setInterval(updateMediaKeys, 60_000);
  powerMonitor.on("resume", () => model.idleDetected(powerMonitor.getSystemIdleTime()));

  if (isDev && process.env.TAGWERK_OPEN_DEVTOOLS) mainWindow?.webContents.openDevTools({ mode: "detach" });
  fs.mkdirSync(dataDir, { recursive: true });
});

app.on("before-quit", () => {
  quitting = true;
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  try {
    model?.store.close();
  } catch {
    // egal
  }
});

app.on("window-all-closed", () => {
  // Bleibt im Infobereich, bis „Beenden“
});
