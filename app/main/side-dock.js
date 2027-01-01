const SIDES = ["top", "bottom", "left", "right"];
const ACROSS = { left: "right", right: "left", top: "bottom", bottom: "top" };
const HOME = { side: "right", share: 0.5 };
const WIDE = 400;
const HIGH = 640;
const STAYS_BY = 0.06;
const DOCK_ROOM = 26;
const NOTCH_BAR = 32;
const OVER_THE_MENU_BAR = "status";
const OVER_THE_WINDOWS = "floating";
const TILE_DEFAULT = 64;
const FALLS_MAX = 4;
const FALLS_WITHIN = 10 * 60 * 1000;
const LEFT_ALONE = 800;
const DRAWS_IN = 700;
const BOTH_SHOWN = 150;
const NEXT_WITHIN = 10_000;

const sideOf = (raw) => (SIDES.includes(raw) ? raw : HOME.side);

function shareOf(raw) {
  const share = Number(raw);
  return raw !== null && raw !== undefined && Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : HOME.share;
}

function readPlaces(text) {
  const kept = { display: "", places: {} };
  try {
    const raw = JSON.parse(text);
    kept.display = String(raw?.display || "");
    for (const [id, one] of Object.entries(raw?.places || {})) kept.places[id] = { side: sideOf(one?.side), share: shareOf(one?.share) };
  } catch {}
  return kept;
}

function macDockOf(plist) {
  const text = String(plist || "");
  const said = (key, kind) => text.match(new RegExp(`<key>${key}</key>\\s*<(?:${kind})>([^<]*)<`))?.[1] || "";
  const yes = (key) => new RegExp(`<key>${key}</key>\\s*<true/>`).test(text);
  const tile = Number(said("tilesize", "real|integer")) || TILE_DEFAULT;
  const large = yes("magnification") ? Number(said("largesize", "real|integer")) || 0 : 0;
  return { hides: yes("autohide"), edge: said("orientation", "string") || "bottom", size: Math.round(Math.max(tile, large) + DOCK_ROOM) };
}

const takenSide = (macDock) => (macDock?.hides && SIDES.includes(macDock.edge) ? macDock.edge : "");

function freeSide(side, macDock) {
  return takenSide(macDock) === side ? ACROSS[side] : side;
}

function displayFor(kept, displays, primary) {
  return displays.find((one) => String(one.id) === kept.display) || primary || displays[0];
}

function placeOn(display, kept, macDock) {
  const own = kept.places[String(display.id)] || HOME;
  return {
    spot: String(display.id),
    side: freeSide(own.side, macDock),
    share: own.share,
    foot: macDock?.hides && macDock.edge === "bottom" ? macDock.size : 0
  };
}

function ceilingOf({ workArea, bounds, internal }) {
  if (!bounds) return workArea.y;
  return internal && workArea.y - bounds.y >= NOTCH_BAR ? workArea.y : bounds.y;
}

function boundsOn(display, side) {
  const { x, y, width, height } = display.workArea;
  if (side === "top") {
    const ceiling = ceilingOf(display);
    return { x, y: ceiling, width, height: Math.min(HIGH, y + height - ceiling) };
  }
  if (side === "bottom") {
    const high = Math.min(HIGH, height);
    return { x, y: y + height - high, width, height: high };
  }
  const wide = Math.min(WIDE, width);
  return { x: side === "left" ? x : x + width - wide, y, width: wide, height };
}

const levelOn = (side) => (side === "top" ? OVER_THE_MENU_BAR : OVER_THE_WINDOWS);

function sideUnder(point, display, now = "") {
  const { x, y, width, height } = display.workArea;
  const right = (x + width - point.x) / width;
  const bottom = (y + height - point.y) / height;
  const far = { top: 1 - bottom, bottom, left: 1 - right, right };
  const nearest = SIDES.reduce((one, other) => (far[other] < far[one] ? other : one));
  return now && far[now] - far[nearest] < STAYS_BY ? now : nearest;
}

function shareAt(point, display, side) {
  const { x, y, width, height } = display.workArea;
  return shareOf(side === "top" || side === "bottom" ? (point.x - x) / width : (point.y - y) / height);
}

function seenFrom(bounds, own) {
  return bounds ? { x: bounds.x - own.x, y: bounds.y - own.y, width: bounds.width, height: bounds.height } : null;
}

function createSideDock({ BrowserWindow, Menu, screen, systemPreferences, files, macDockSaid, page, preload, act, menu, keepAppBehind, moved = () => {} }) {
  let win = null;
  let ready = false;
  let model = null;
  let macDock = null;
  let place = null;
  let away = false;
  let heard = 0;
  let falls = [];
  let rising = 0;
  let worn = "";
  let next = null;
  let under = false;
  let turning = 0;
  let refused = "";
  let front = null;
  let inCaptures = false;
  let kept = readPlaces(files.read());

  const alive = () => !!win && !win.isDestroyed();
  const tell = (channel, said) => { if (alive() && ready) win.webContents.send(channel, said); };
  const displayNow = () => displayFor(kept, screen.getAllDisplays(), screen.getPrimaryDisplay());

  function fit(from = displayNow()) {
    if (!alive()) return;
    const spot = placeOn(from, kept, macDock);
    const want = boundsOn(from, spot.side);
    const have = win.getBounds();
    const goes = ["x", "y", "width", "height"].some((key) => want[key] !== have[key]);
    const same = JSON.stringify(spot) === JSON.stringify(place);
    if (spot.side !== place?.side) win.setAlwaysOnTop(true, levelOn(spot.side));
    if (goes) win.setBounds(want, false);
    if (front && (goes || !same)) tell("side-dock:front", seenFrom(front, want));
    if (same) return;
    place = spot;
    tell("side-dock:place", place);
    moved();
  }

  function keep(display, patch) {
    const id = String(display.id);
    kept = { display: id, places: { ...kept.places, [id]: { ...(kept.places[id] || HOME), ...patch } } };
  }

  const save = () => files.write(JSON.stringify(kept, null, 2));

  function lookAtMacDock() {
    macDockSaid().then((plist) => {
      macDock = macDockOf(plist);
      fit();
    }, () => {});
  }

  function screensMoved() {
    fit();
    lookAtMacDock();
  }

  function comeBack() {
    const now = Date.now();
    falls = [...falls.filter((at) => now - at < FALLS_WITHIN), now];
    if (falls.length > FALLS_MAX) return;
    rising = setTimeout(open, 2000 * falls.length);
  }

  function open() {
    clearTimeout(rising);
    if (alive()) return;
    ready = false;
    place = null;
    under = false;
    worn = page();
    win = born(worn);
    for (const name of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(name, screensMoved);
    heard = systemPreferences.subscribeNotification("com.apple.dock.prefchanged", lookAtMacDock);
    lookAtMacDock();
  }

  function born(file) {
    const display = displayNow();
    const { side } = placeOn(display, kept, macDock);
    const made = new BrowserWindow({
      ...boundsOn(display, side),
      type: "panel",
      title: "Hive",
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      acceptFirstMouse: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      hiddenInMissionControl: true,
      enableLargerThanScreen: true,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false }
    });
    made.excludedFromShownWindowsMenu = true;
    made.setContentProtection(!inCaptures);
    made.setAlwaysOnTop(true, levelOn(side));
    made.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false, skipTransformProcessType: true });
    try { keepAppBehind(made); } catch (wrong) { console.log(`hive: a click on the side dock brings the app forward (${wrong.message})`); }
    made.setIgnoreMouseEvents(true, { forward: true });
    made.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    made.webContents.on("will-navigate", (event) => event.preventDefault());
    made.webContents.on("render-process-gone", () => fell(made));
    made.on("closed", () => { if (win === made) win = null; });
    made.loadFile(file);
    return made;
  }

  function fell(one) {
    if (one === next?.win) return refuseNext();
    if (one !== win) return;
    const again = alive();
    close();
    if (again) comeBack();
  }

  function dropNext() {
    if (!next) return;
    const gone = next;
    next = null;
    clearTimeout(gone.timer);
    if (!gone.win.isDestroyed()) gone.win.destroy();
    if (model) tell("side-dock:model", model);
  }

  function refuseNext() {
    refused = next.file;
    console.log(`hive: the side dock stays on the page it has, ${refused} did not open`);
    dropNext();
  }

  function turnPage() {
    clearTimeout(turning);
    const file = page();
    if (next && next.file !== file) dropNext();
    if (next || !alive() || !ready || under || file === worn || file === refused) return;
    next = { file, win: born(file), ready: false, timer: setTimeout(refuseNext, NEXT_WITHIN) };
  }

  function nextIsReady() {
    clearTimeout(next.timer);
    next.ready = true;
    if (front) next.win.webContents.send("side-dock:front", seenFrom(front, win.getBounds()));
    next.win.webContents.send("side-dock:place", placeOn(displayNow(), kept, macDock));
    next.win.webContents.send("hive:away", away);
    if (model) next.win.webContents.send("side-dock:model", model);
    next.timer = setTimeout(wearNext, DRAWS_IN);
  }

  function wearNext() {
    if (under) return dropNext();
    const old = win;
    win = next.win;
    worn = next.file;
    next = null;
    place = null;
    fit();
    win.showInactive();
    setTimeout(() => { if (!old.isDestroyed()) old.destroy(); }, BOTH_SHOWN);
  }

  function close() {
    clearTimeout(rising);
    clearTimeout(turning);
    if (!win) return;
    const gone = win;
    win = null;
    ready = false;
    for (const name of ["display-added", "display-removed", "display-metrics-changed"]) screen.off(name, screensMoved);
    if (heard) systemPreferences.unsubscribeNotification(heard);
    heard = 0;
    if (!gone.isDestroyed()) gone.destroy();
    dropNext();
  }

  function moveTo(side) {
    const display = displayNow();
    keep(display, { side: sideOf(side) });
    save();
    fit();
  }

  const does = {
    ready() {
      ready = true;
      place = null;
      fit();
      tell("hive:away", away);
      if (model) tell("side-dock:model", model);
      win.showInactive();
      turnPage();
    },
    over(on) {
      under = !!on;
      clearTimeout(turning);
      if (!on) turning = setTimeout(turnPage, LEFT_ALONE);
      if (on) win.setIgnoreMouseEvents(false);
      else win.setIgnoreMouseEvents(true, { forward: true });
    },
    drag(at) {
      const point = { x: Math.round(Number(at?.x) || 0), y: Math.round(Number(at?.y) || 0) };
      const display = screen.getDisplayNearestPoint(point);
      const here = place?.spot === String(display.id) ? place.side : "";
      const side = freeSide(sideUnder(point, display, here), macDock);
      if (here === side) return;
      keep(display, { side, share: shareAt(point, display, side) });
      fit(display);
    },
    drop(at) {
      const display = displayNow();
      keep(display, { share: shareOf(at?.share) });
      place = { ...place, share: kept.places[String(display.id)].share };
      save();
    },
    menu() { Menu.buildFromTemplate(menu()).popup({ window: win }); },
    act
  };

  return {
    wear(on) { return on ? open() : close(); },
    show(said) {
      model = said;
      if (!next) tell("side-dock:model", model);
      else if (next.ready) next.win.webContents.send("side-dock:model", model);
    },
    turnPage,
    away(on) { away = !!on; },
    captures(on) {
      if (inCaptures === !!on) return;
      inCaptures = !!on;
      for (const one of [win, next?.win]) if (one && !one.isDestroyed()) one.setContentProtection(!inCaptures);
    },
    front(bounds) {
      front = bounds || null;
      if (!alive()) return;
      const said = seenFrom(front, win.getBounds());
      tell("side-dock:front", said);
      if (next?.ready) next.win.webContents.send("side-dock:front", said);
    },
    said(sender, what, more) {
      if (next && sender === next.win.webContents) return what === "ready" ? nextIsReady() : undefined;
      if (!alive() || sender !== win.webContents || !Object.hasOwn(does, what)) return undefined;
      return does[what](more);
    },
    owns: (one) => !!one && (one === win || one === next?.win),
    side: () => place?.side || placeOn(displayNow(), kept, macDock).side,
    shut: () => takenSide(macDock),
    moveTo,
    close
  };
}

module.exports = { HIGH, SIDES, WIDE, boundsOn, createSideDock, displayFor, freeSide, macDockOf, placeOn, readPlaces, sideUnder, takenSide };
