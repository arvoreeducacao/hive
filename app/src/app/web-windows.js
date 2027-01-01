import { esc, phrase } from "./core.js";
import { lucide } from "./lucide.js";

const HEAD = 44;
const RIM = 6;
const PAGE_RADIUS = 10;
const LEAST_PAGE = 120;
const LOOK_EVERY = 120;
const SHOT_WAIT = 400;
const LINES_KEPT = 500;
const LOOKS = [.03, .27, .5, .73, .97];

const held = new Map();
const chosen = new Map();
let desk = null;
let looking = null;

const bridge = () => window.seatBrowser || null;

const placeOf = (url) => {
  try {
    const read = new URL(url);
    return { host: read.host || url, safe: read.protocol === "https:" };
  } catch { return { host: url || "about:blank", safe: false }; }
};

function windowSpot(stage, wanted) {
  const gap = stage.width < 440 ? 8 : 16;
  const width = Math.round(Math.min(wanted.width + RIM * 2, stage.width - gap * 2));
  const height = Math.round(Math.min(wanted.height + HEAD + RIM, stage.height - gap * 2));
  const x = Math.round((stage.width - width) / 2);
  const y = Math.round((stage.height - height) / 2);
  return {
    card: { x, y, width, height },
    page: { x: Math.round(stage.left) + x + RIM, y: Math.round(stage.top) + y + HEAD, width: width - RIM * 2, height: height - HEAD - RIM }
  };
}

function frameOf(one) {
  const waiting = new Set();
  one.landed = () => { for (const heard of [...waiting]) heard(); };
  const answered = async (asked) => {
    const done = await asked;
    if (done?.error) throw new Error(done.error);
    return done || {};
  };
  return {
    window: one.id,
    dataset: { get here() { return one.url; } },
    getWebContentsId: () => one.id,
    getURL: () => one.url,
    isLoading: () => !!one.loading,
    canGoBack: () => !!one.back,
    canGoForward: () => !!one.forward,
    goBack: () => { bridge()?.windowStep(one.id, "back"); },
    goForward: () => { bridge()?.windowStep(one.id, "forward"); },
    reload: () => { bridge()?.windowStep(one.id, "reload"); },
    executeJavaScript: async (code) => (await answered(bridge().windowRun(one.id, code))).value,
    capturePage: async () => {
      const shot = await answered(bridge().windowShoot(one.id));
      return { isEmpty: () => !shot.image, getSize: () => ({ width: shot.width, height: shot.height }), toDataURL: () => shot.image };
    },
    addEventListener: (kind, heard) => { if (kind === "did-stop-loading") waiting.add(heard); },
    removeEventListener: (kind, heard) => { if (kind === "did-stop-loading") waiting.delete(heard); }
  };
}

const windowsOn = (name, tab) => [...held.values()].filter((one) => one.name === name && (!tab || one.tab === tab));
const topWindow = (name, tab) => windowsOn(name, tab).at(-1) || null;
const windowOf = (wcId) => held.get(wcId) || null;

function windowTheSeatDrives(name) {
  const one = held.get(chosen.get(name));
  return one && one.name === name && one.tab === desk?.tabDriven(name) ? one : null;
}

function driveWindow(name, id = 0) {
  if (id) chosen.set(name, id);
  else chosen.delete(name);
}

function closeWindow(id) {
  if (held.has(id)) bridge()?.windowClose(id);
}

function escapeWindow(name) {
  const up = [...held.values()].filter((one) => one.name === name && one.up).at(-1);
  if (!up) return false;
  closeWindow(up.id);
  return true;
}

function cardOf(one) {
  if (one.el) return one.el;
  const el = document.createElement("section");
  el.className = "web-win";
  el.setAttribute("role", "dialog");
  el.innerHTML = `<div class="web-win-card"><header class="web-win-head"><span class="web-win-lock"></span><span class="web-win-host"></span><span class="web-win-title"></span><button type="button" class="web-win-shut" title="${esc(phrase("Close this window"))}" aria-label="${esc(phrase("Close this window"))}">${lucide("x")}</button></header><div class="web-win-page"></div></div>`;
  el.addEventListener("click", (event) => event.stopPropagation());
  el.querySelector(".web-win-shut").addEventListener("click", () => closeWindow(one.id));
  el.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".web-win-shut")) return;
    event.preventDefault();
    if (one.at && !one.veiled) bridge()?.windowPlace(one.id, { ...one.at, shown: true, focus: true });
  });
  document.body.appendChild(el);
  one.el = el;
  return el;
}

function wordsOf(one) {
  const el = one.el;
  const { host, safe } = placeOf(one.url);
  const said = `${host}|${safe}|${one.title}|${one.loading}`;
  if (one.said === said) return;
  one.said = said;
  el.setAttribute("aria-label", phrase("Window opened by the page: {host}", { host }));
  el.querySelector(".web-win-lock").innerHTML = lucide(safe ? "lock" : "globe");
  const place = el.querySelector(".web-win-host");
  place.textContent = host;
  place.title = one.url;
  el.querySelector(".web-win-title").textContent = one.title && one.title !== one.url ? one.title : "";
  el.classList.toggle("loading", !!one.loading);
}

function covered(one) {
  if (typeof document.elementFromPoint !== "function" || !one.at) return false;
  return LOOKS.some((across) => LOOKS.some((down) => {
    const top = document.elementFromPoint(one.at.x + one.at.width * across, one.at.y + one.at.height * down);
    return !!top && !one.el.contains(top);
  }));
}

async function veil(one) {
  one.veiled = true;
  const late = new Promise((done) => setTimeout(done, SHOT_WAIT));
  const shot = await Promise.race([bridge()?.windowShoot(one.id).catch(() => null), late]);
  if (!one.veiled || !held.has(one.id)) return;
  if (shot?.image) one.el.querySelector(".web-win-page").style.backgroundImage = `url("${shot.image}")`;
  put(one, false);
}

function unveil(one) {
  one.veiled = false;
  put(one, true);
  setTimeout(() => { if (!one.veiled && one.el) one.el.querySelector(".web-win-page").style.backgroundImage = ""; }, LOOK_EVERY * 2);
}

function put(one, shown, focus = false) {
  const said = JSON.stringify([shown, shown ? one.at : 0]);
  if (one.put === said && !focus) return;
  one.put = said;
  bridge()?.windowPlace(one.id, shown ? { ...one.at, radius: PAGE_RADIUS, shown: true, focus } : { shown: false });
}

function lookAround() {
  paintWebWindows();
  let anyUp = false;
  for (const one of held.values()) {
    if (!one.up) continue;
    anyUp = true;
    const under = covered(one);
    if (under && !one.veiled) veil(one);
    else if (!under && one.veiled) unveil(one);
  }
  if (anyUp) return;
  clearInterval(looking);
  looking = null;
}

function raise(one, stage) {
  const spot = windowSpot(stage, one.wanted);
  if (spot.page.height < LEAST_PAGE || spot.page.width < LEAST_PAGE) return lower(one);
  const el = cardOf(one);
  const arrives = !one.up;
  one.up = true;
  one.at = spot.page;
  el.hidden = false;
  el.classList.toggle("lift", !!stage.lift);
  el.style.left = `${Math.round(stage.left)}px`;
  el.style.top = `${Math.round(stage.top)}px`;
  el.style.width = `${Math.round(stage.width)}px`;
  el.style.height = `${Math.round(stage.height)}px`;
  const card = el.querySelector(".web-win-card").style;
  card.left = `${spot.card.x}px`;
  card.top = `${spot.card.y}px`;
  card.width = `${spot.card.width}px`;
  card.height = `${spot.card.height}px`;
  wordsOf(one);
  if (one.veiled) return;
  put(one, true, arrives && desk.mayFocus(one.name));
  if (!looking) looking = setInterval(lookAround, LOOK_EVERY);
}

function lower(one) {
  if (one.el) one.el.hidden = true;
  one.up = false;
  one.veiled = false;
  put(one, false);
}

function paintWebWindows() {
  if (!held.size || !desk) return;
  for (const name of new Set([...held.values()].map((one) => one.name))) {
    const stage = desk.stageOf(name);
    const up = stage ? topWindow(name, stage.tab) : null;
    for (const one of windowsOn(name)) {
      if (one === up) raise(one, stage);
      else lower(one);
    }
  }
}

function bornWindow(said) {
  const page = desk.pageOf(said.root);
  if (!page) return bridge()?.windowClose(said.id);
  const one = { name: page.name, tab: page.tab.id, logs: [], up: false, veiled: false, put: "", at: null, el: null, ...said };
  one.frame = frameOf(one);
  held.set(one.id, one);
  if (desk.tabDriven(one.name) === one.tab) {
    chosen.set(one.name, one.id);
    desk.tell(one.name, () => (held.has(one.id) ? `the page opened a window on top of it (${placeOf(one.url).host}) — your browser tools now act on that window, and go back to the page when it closes` : ""));
  }
  paintWebWindows();
}

function goneWindow(id) {
  const one = held.get(id);
  if (!one) return;
  held.delete(id);
  one.el?.remove();
  one.el = null;
  if (chosen.get(one.name) === id) {
    const under = topWindow(one.name, one.tab);
    driveWindow(one.name, under?.id || 0);
    desk.tell(one.name, () => `the window on top of the page closed — your browser tools are back on ${under ? placeOf(under.url).host : "the page"}`);
  }
  one.landed();
  paintWebWindows();
}

function windowSaid(said) {
  if (!said?.id) return;
  if (said.closed) return goneWindow(said.id);
  const one = held.get(said.id);
  if (said.line) {
    one?.logs.push(said.line);
    if (one && one.logs.length > LINES_KEPT) one.logs.splice(0, one.logs.length - LINES_KEPT);
    return;
  }
  if (!one) return bornWindow(said);
  const was = one.loading;
  Object.assign(one, said);
  if (!was && one.loading) one.logs = [];
  if (was && !one.loading) one.landed();
  if (one.el) wordsOf(one);
}

function startWebWindows(deps) {
  desk = deps;
  bridge()?.onWindow?.(windowSaid);
}

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !document.activeElement?.closest?.(".web-win")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const one = [...held.values()].find((two) => two.el?.contains(document.activeElement));
  if (one) closeWindow(one.id);
}, true);

export { closeWindow, driveWindow, escapeWindow, paintWebWindows, startWebWindows, topWindow, windowOf, windowSaid, windowSpot, windowTheSeatDrives, windowsOn };
