const { contextBridge, ipcRenderer, webUtils } = require("electron");

const onMac = typeof process !== "undefined" && process.platform === "darwin";

const listeners = new Map();
const page = globalThis.crypto?.randomUUID?.() || `p${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
let nextId = 0;

const tell = (channel, hook) => ipcRenderer.on(channel, (_event, id, payload, from) => {
  if (from !== page) return;
  const heard = listeners.get(id);
  if (heard) heard[hook]?.(payload);
});

tell("hive:open", "open");
tell("hive:data", "data");
tell("hive:close", "close");
tell("hive:error", "error");

contextBridge.exposeInMainWorld("seatBrowser", {
  emulate: (wcId, params) => ipcRenderer.invoke("seat-browser:emulate", wcId, params),
  profile: (arg) => ipcRenderer.invoke("seat-browser:profile", arg),
  cookies: (arg) => ipcRenderer.invoke("seat-browser:cookies", arg),
  setCookie: (arg) => ipcRenderer.invoke("seat-browser:setcookie", arg),
  input: (wcId, act) => ipcRenderer.invoke("seat-browser:input", wcId, act),
  aim: (wcId, spot) => ipcRenderer.invoke("seat-browser:aim", wcId, spot),
  fill: (job) => ipcRenderer.invoke("seat-browser:fill", job),
  network: (wcId) => ipcRenderer.invoke("seat-browser:network", wcId),
  upload: (wcId, files, at) => ipcRenderer.invoke("seat-browser:upload", wcId, files, at),
  picture: (wcId, wanted) => ipcRenderer.invoke("seat-browser:picture", wcId, wanted),
  pdf: (wcId, named) => ipcRenderer.invoke("seat-browser:pdf", wcId, named),
  leave: (wcId) => ipcRenderer.invoke("seat-browser:leave", wcId),
  answer: (id, said) => ipcRenderer.invoke("seat-browser:answer", id, said),
  downloadAct: (id, what) => ipcRenderer.invoke("seat-browser:download-act", id, what),
  openExternal: (url) => ipcRenderer.invoke("seat-browser:external", url),
  onPopup: (heard) => ipcRenderer.on("seat-browser:popup", (_event, wcId, url) => heard(wcId, url)),
  onDownload: (heard) => ipcRenderer.on("seat-browser:download", (_event, said) => heard(said)),
  onQuestion: (heard) => ipcRenderer.on("seat-browser:question", (_event, said) => heard(said)),
  onWindow: (heard) => ipcRenderer.on("seat-browser:window", (_event, said) => heard(said)),
  windowPlace: (wcId, spot) => ipcRenderer.invoke("seat-browser:window-place", wcId, spot),
  windowClose: (wcId) => ipcRenderer.invoke("seat-browser:window-close", wcId),
  windowShoot: (wcId) => ipcRenderer.invoke("seat-browser:window-shoot", wcId),
  windowRun: (wcId, code) => ipcRenderer.invoke("seat-browser:window-run", wcId, code),
  windowStep: (wcId, way) => ipcRenderer.invoke("seat-browser:window-step", wcId, way)
});

/* the cursor as the screen knows it. a window only hears pointermove over itself, so a face that
   should follow you into somebody else's window has to be told from out here. */
contextBridge.exposeInMainWorld("hiveGaze", {
  watch: (on) => ipcRenderer.send("hive:gaze", !!on),
  hear: (heard) => ipcRenderer.on("hive:gaze-at", (_event, point) => heard(point))
});

contextBridge.exposeInMainWorld("hiveAway", {
  hear: (heard) => ipcRenderer.on("hive:away", (_event, away) => heard(!!away))
});

contextBridge.exposeInMainWorld("hiveDock", {
  badge: (count) => ipcRenderer.send("hive:badge", Math.max(0, Math.floor(Number(count)) || 0)),
  reveal: () => ipcRenderer.send("hive:reveal")
});

if (onMac) {
  contextBridge.exposeInMainWorld("hiveFinder", {
    now: () => ipcRenderer.invoke("hive:finder"),
    set: (what, on, label) => ipcRenderer.invoke("hive:finder-set", String(what), on === true, String(label || ""))
  });
  contextBridge.exposeInMainWorld("hiveDesk", {
    show: (said) => ipcRenderer.send("hive:desk", said),
    does: (heard) => ipcRenderer.on("hive:desk-do", (_event, what) => heard(what))
  });
  contextBridge.exposeInMainWorld("hiveQuickChat", {
    tell: (said) => ipcRenderer.invoke("hive:quick-chat", said),
    open: () => ipcRenderer.send("hive:quick-chat-open"),
    answer: (id, said) => ipcRenderer.send("hive:quick-chat-answer", id, said)
  });
}

contextBridge.exposeInMainWorld("hiveBootAgain", () => ipcRenderer.send("hive:boot-again"));

contextBridge.exposeInMainWorld("hiveQuit", {
  hear: (heard) => ipcRenderer.on("hive:quit-hint", (_event, hint) => heard(hint))
});

contextBridge.exposeInMainWorld("hiveMenu", {
  words: (said) => ipcRenderer.send("hive:menu-words", said),
  hear: (heard) => ipcRenderer.on("hive:menu", (_event, what) => heard(String(what)))
});

contextBridge.exposeInMainWorld("hiveFiles", {
  pathOf: (file) => {
    try { return webUtils.getPathForFile(file) || ""; } catch { return ""; }
  },
  pickFolder: () => ipcRenderer.invoke("hive:pick-folder"),
  opened: (id) => ipcRenderer.invoke("hive:opened-file", String(id || "")),
  drag: (ask) => ipcRenderer.invoke("hive:file-drag", { name: String(ask?.name || ""), path: String(ask?.path || "") })
});

contextBridge.exposeInMainWorld("hiveSystemSound", {
  arm: () => ipcRenderer.invoke("hive:system-sound")
});

contextBridge.exposeInMainWorld("hiveMicrophone", {
  ask: () => ipcRenderer.invoke("hive:microphone")
});

contextBridge.exposeInMainWorld("hiveSignInCode", {
  read: () => ipcRenderer.invoke("hive:sign-in-code")
});

contextBridge.exposeInMainWorld("hiveMacPermissions", {
  now: () => ipcRenderer.invoke("hive:permissions"),
  open: (kind) => ipcRenderer.invoke("hive:permission-open", String(kind)),
  hear: (heard) => ipcRenderer.on("hive:permission-changed", (_event, kind, status) => heard(kind, status))
});

contextBridge.exposeInMainWorld("hiveWindow", {
  act: (act) => ipcRenderer.send("hive:window", String(act)),
  placeButtons: (at) => ipcRenderer.send("hive:window-buttons", at),
  keepEntry: (said) => ipcRenderer.send("hive:entry", said),
  ...(onMac ? {
    glass: (on, tone) => ipcRenderer.send("hive:window-glass", !!on, String(tone || "system")),
    hold: (by) => ipcRenderer.send("hive:window-hold", "take", { x: Number(by?.x) || 0, y: Number(by?.y) || 0 }),
    drop: () => ipcRenderer.send("hive:window-hold", "drop"),
    twice: () => ipcRenderer.send("hive:window-hold", "twice")
  } : {}),
  readingAlone: (on) => ipcRenderer.send("hive:reading-alone", !!on),
  onLeaveReading: (heard) => ipcRenderer.on("hive:leave-reading", () => heard())
});

contextBridge.exposeInMainWorld("hiveOtherMac", {
  open: (id) => ipcRenderer.invoke("hive:mac-open", String(id))
});

contextBridge.exposeInMainWorld("hiveSeatWindow", {
  detach: (name) => ipcRenderer.send("hive:detach", name),
  close: (name) => ipcRenderer.send("hive:seat-close", name),
  giveBack: (name) => ipcRenderer.send("hive:seat-give-back", name),
  onBack: (heard) => ipcRenderer.on("hive:seat-back", (_event, name) => heard(name))
});

contextBridge.exposeInMainWorld("hiveLink", {
  open(path, heard) {
    const id = ++nextId;
    listeners.set(id, heard);
    ipcRenderer.send("hive:open", id, path, page);
    return {
      send: (text) => ipcRenderer.send("hive:send", id, text, page),
      close: () => { listeners.delete(id); ipcRenderer.send("hive:close", id, page); }
    };
  }
});
