const WANTED = { width: 520, height: 680 };
const LEAST = { width: 320, height: 320 };
const MOST = { width: 1100, height: 900 };
const MOST_OPEN = 5;

const within = (value, least, most) => Math.min(most, Math.max(least, Math.round(value)));

function wantedSize({ width, height } = {}) {
  return {
    width: within(Number(width) || WANTED.width, LEAST.width, MOST.width),
    height: within(Number(height) || WANTED.height, LEAST.height, MOST.height)
  };
}

function boundsAt(spot, zoom = 1) {
  const left = Math.round(spot.x * zoom);
  const top = Math.round(spot.y * zoom);
  return { x: left, y: top, width: Math.max(1, Math.round((spot.x + spot.width) * zoom) - left), height: Math.max(1, Math.round((spot.y + spot.height) * zoom) - top) };
}

function createPageWindows({ host, makeView, tell }) {
  const held = new Map();

  const zoomNow = () => {
    try { return host().webContents.getZoomFactor() || 1; } catch { return 1; }
  };

  const say = (one, more = {}) => {
    const wc = one.view.webContents;
    if (wc.isDestroyed()) return;
    tell({ id: one.id, root: one.root, opener: one.opener, url: wc.getURL() || one.url, title: wc.getTitle() || "", loading: wc.isLoading(), back: wc.navigationHistory.canGoBack(), forward: wc.navigationHistory.canGoForward(), wanted: one.wanted, ...more });
  };

  function close(id) {
    const one = held.get(id);
    if (!one || one.view.webContents.isDestroyed()) return { error: "that window is already closed" };
    one.view.webContents.close();
    return { ok: true };
  }

  function open({ opener, root, url, options }) {
    const view = makeView(options);
    const wc = view.webContents;
    const one = { id: wc.id, view, opener: opener.id, root, url: String(url || ""), wanted: wantedSize(options), shown: false };
    held.set(one.id, one);
    view.setVisible(false);
    view.setBounds({ x: 0, y: 0, ...one.wanted });
    host().contentView.addChildView(view);
    const shut = () => close(one.id);
    opener.once("destroyed", shut);
    wc.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || input.key !== "Escape") return;
      event.preventDefault();
      close(one.id);
    });
    for (const moved of ["did-navigate", "did-navigate-in-page", "page-title-updated", "did-start-loading", "did-stop-loading"]) wc.on(moved, () => say(one));
    wc.on("console-message", (event) => {
      if (event.frame && event.frame !== wc.mainFrame) return;
      tell({ id: one.id, line: { level: event.level || "log", text: String(event.message || "").slice(0, 2000), line: event.lineNumber || 0, source: String(event.sourceId || "").slice(-80) } });
    });
    wc.once("destroyed", () => {
      held.delete(one.id);
      if (!opener.isDestroyed()) opener.off("destroyed", shut);
      const win = host();
      if (!win || win.isDestroyed()) return;
      win.contentView.removeChildView(view);
      tell({ id: one.id, root: one.root, closed: true });
      if (one.shown) win.webContents.focus();
    });
    say(one);
    return wc;
  }

  function place(id, spot) {
    const one = held.get(id);
    if (!one || one.view.webContents.isDestroyed()) return { error: "that window is already closed" };
    const shown = !!spot?.shown;
    if (shown) {
      const zoom = zoomNow();
      one.view.setBounds(boundsAt(spot, zoom));
      one.view.setBorderRadius?.(Math.round((Number(spot.radius) || 0) * zoom));
      if (Math.abs(one.view.webContents.getZoomFactor() - zoom) > .001) one.view.webContents.setZoomFactor(zoom);
    }
    if (shown !== one.shown) one.view.setVisible(shown);
    one.shown = shown;
    if (shown && spot.focus) one.view.webContents.focus();
    return { ok: true };
  }

  async function shoot(id) {
    const one = held.get(id);
    if (!one || one.view.webContents.isDestroyed()) return { error: "that window is already closed" };
    const image = await one.view.webContents.capturePage(undefined, { stayHidden: false, stayAwake: true });
    if (image.isEmpty()) return { ok: true, image: "", width: 0, height: 0 };
    return { ok: true, image: image.toDataURL(), ...image.getSize() };
  }

  async function run(id, code) {
    const one = held.get(id);
    if (!one || one.view.webContents.isDestroyed()) return { error: "that window is already closed" };
    return { ok: true, value: await one.view.webContents.executeJavaScript(String(code || "")) };
  }

  function step(id, way) {
    const one = held.get(id);
    if (!one || one.view.webContents.isDestroyed()) return { error: "that window is already closed" };
    const wc = one.view.webContents;
    const past = wc.navigationHistory;
    if (way === "back" && !past.canGoBack()) return { error: "there is nothing behind this page in this window" };
    if (way === "forward" && !past.canGoForward()) return { error: "there is nothing ahead of this page in this window" };
    if (way === "back") past.goBack();
    else if (way === "forward") past.goForward();
    else wc.reload();
    return { ok: true };
  }

  const rootOf = (id) => held.get(id)?.root ?? id;
  const full = (id) => [...held.values()].filter((one) => one.root === rootOf(id)).length >= MOST_OPEN;

  return { close, full, open, place, rootOf, run, shoot, step, has: (id) => held.has(id) };
}

module.exports = { boundsAt, createPageWindows, wantedSize };
