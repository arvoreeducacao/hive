const { contextBridge, ipcRenderer } = require("electron");

const onMac = typeof process !== "undefined" && process.platform === "darwin";

const listeners = new Map();
const page = globalThis.crypto?.randomUUID?.() || `p${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
let nextId = 0;

const tell = (channel, hook) => ipcRenderer.on(channel, (_event, id, payload, from) => {
  if (from === page) listeners.get(id)?.[hook]?.(payload);
});

tell("hive:open", "open");
tell("hive:data", "data");
tell("hive:close", "close");
tell("hive:error", "error");

contextBridge.exposeInMainWorld("hiveAway", {
  hear: (heard) => ipcRenderer.on("hive:away", (_event, away) => heard(!!away))
});

contextBridge.exposeInMainWorld("hiveVisit", {
  home: () => ipcRenderer.send("hive:mac-home")
});

contextBridge.exposeInMainWorld("hiveQuit", {
  hear: (heard) => ipcRenderer.on("hive:quit-hint", (_event, hint) => heard(hint))
});

contextBridge.exposeInMainWorld("hiveMicrophone", {
  ask: () => ipcRenderer.invoke("hive:microphone")
});

contextBridge.exposeInMainWorld("hiveWindow", {
  act: (act) => ipcRenderer.send("hive:window", String(act)),
  placeButtons: (at) => ipcRenderer.send("hive:window-buttons", at),
  ...(onMac ? {
    hold: (by) => ipcRenderer.send("hive:window-hold", "take", { x: Number(by?.x) || 0, y: Number(by?.y) || 0 }),
    drop: () => ipcRenderer.send("hive:window-hold", "drop"),
    twice: () => ipcRenderer.send("hive:window-hold", "twice")
  } : {})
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
