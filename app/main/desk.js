const { keepAppBehind } = require("./mac-window.js");
const { createSideDock } = require("./side-dock.js");
const { createMenuBar, menuBarTemplate, sideDockTemplate } = require("./menu-bar.js");

const LOST_AFTER = 6000;

function createDesk({ electron, files, macDockSaid, page, preload, picture, headers, openHive, tellPage }) {
  const { BrowserWindow, Menu, Tray, screen, systemPreferences } = electron;
  let said = null;
  let written = "";
  let listening = false;
  let wish = null;
  let going = 0;

  const dockNow = () => ({ on: wish ?? !!said?.dock, side: dock.side(), shut: dock.shut() });

  function act(what) {
    const kind = String(what?.do || "");
    if (kind === "side") {
      dock.moveTo(what.side);
      bar.show(said?.model);
    } else if (kind === "dock") {
      if (listening && tellPage(what)) return { ok: true };
      wish = !!what.on;
      dock.wear(wish);
      bar.show(said?.model);
    } else {
      openHive(kind === "open" ? String(what.chat || "") : "");
      if (kind === "new" || kind === "usage") tellPage(what);
    }
    return { ok: true };
  }

  const dock = createSideDock({
    BrowserWindow, Menu, screen, systemPreferences, files, macDockSaid, page, preload, act, keepAppBehind,
    menu: () => sideDockTemplate({ said: said?.model, dock: dockNow(), act }),
    moved: () => bar.show(said?.model)
  });
  const bar = createMenuBar({ Tray, Menu, picture, template: () => menuBarTemplate({ said: said?.model, dock: dockNow(), headers, act }) });

  return {
    take(next) {
      clearTimeout(going);
      listening = true;
      const text = JSON.stringify(next || null);
      const asks = wish !== null && wish !== !!next?.dock;
      dock.turnPage();
      if (text === written && !asks) return;
      written = text;
      said = asks ? { ...next, dock: wish } : next || null;
      if (asks) tellPage({ do: "dock", on: wish });
      wish = null;
      dock.captures(!!said?.inCaptures);
      dock.wear(!!said?.dock);
      bar.wear(!!said?.menuBar);
      dock.show(said?.model || null);
      bar.show(said?.model || null);
    },
    lost() {
      listening = false;
      clearTimeout(going);
      going = setTimeout(() => {
        if (!said?.model) return;
        written = "";
        said = { ...said, model: { ...said.model, chats: [], rest: [] } };
        dock.show(said.model);
        bar.show(said.model);
      }, LOST_AFTER);
    },
    away: (on) => dock.away(on),
    front: (bounds) => dock.front(bounds),
    said: dock.said,
    owns: dock.owns,
    stop() {
      clearTimeout(going);
      dock.close();
      bar.wear(false);
    }
  };
}

module.exports = { LOST_AFTER, createDesk };
