const SETTLES_AFTER = 120;
const MOVES = ["move", "resize", "show", "hide", "minimize", "restore", "closed"];

function followFront({ app, BrowserWindow, mine, over = () => false, tell }) {
  const watched = new WeakSet();
  let waiting = 0;
  let said = "null";

  function look() {
    const win = BrowserWindow.getFocusedWindow();
    if (over(win)) return;
    const inFront = win && !win.isDestroyed() && !mine(win) && win.isVisible() && !win.isMinimized();
    const bounds = inFront ? win.getBounds() : null;
    const text = JSON.stringify(bounds);
    if (text === said) return;
    said = text;
    tell(bounds);
  }

  function soon() {
    clearTimeout(waiting);
    waiting = setTimeout(look, SETTLES_AFTER);
  }

  function focused(_event, win) {
    soon();
    if (!win || mine(win) || over(win) || watched.has(win)) return;
    watched.add(win);
    for (const name of MOVES) win.on(name, soon);
  }

  app.on("browser-window-focus", focused);
  app.on("browser-window-blur", soon);
  return {
    stop() {
      clearTimeout(waiting);
      app.off("browser-window-focus", focused);
      app.off("browser-window-blur", soon);
    }
  };
}

module.exports = { SETTLES_AFTER, followFront };
