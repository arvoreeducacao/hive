const { contextBridge, ipcRenderer } = require("electron");

const send = (what, more) => ipcRenderer.send("quick-chat:say", what, more);

contextBridge.exposeInMainWorld("hiveQuickField", {
  hear: ({ face, enter, leave }) => {
    ipcRenderer.on("quick-chat:face", (_event, said) => face(said));
    ipcRenderer.on("quick-chat:enter", (_event, visit) => enter(visit));
    ipcRenderer.on("quick-chat:leave", () => leave());
  },
  ready: () => send("ready"),
  gone: (visit) => send("gone", visit),
  leave: () => send("leave"),
  picking: (on) => send("picking", !!on),
  send: (said) => ipcRenderer.invoke("quick-chat:ask", "send", said)
});
