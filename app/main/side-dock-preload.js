const { contextBridge, ipcRenderer } = require("electron");

const send = (what, more) => ipcRenderer.send("side-dock:say", what, more);
const ask = (what, more) => ipcRenderer.invoke("side-dock:ask", what, more);

contextBridge.exposeInMainWorld("hiveSideDock", {
  hear: ({ place, model, away, front }) => {
    ipcRenderer.on("side-dock:place", (_event, said) => place(said));
    ipcRenderer.on("side-dock:model", (_event, said) => model(said));
    ipcRenderer.on("hive:away", (_event, said) => away(!!said));
    ipcRenderer.on("side-dock:front", (_event, said) => front?.(said));
  },
  act: (what) => ask("act", what),
  over: (on) => send("over", !!on),
  drag: (at) => send("drag", at),
  drop: (at) => send("drop", at),
  menu: () => send("menu"),
  ready: () => send("ready")
});
