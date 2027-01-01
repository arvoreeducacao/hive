import { configSeen, saveConfig } from "./brand-face.js";
import { cellOn } from "./cell-on.js";
import { askForNotices, ensureAudio } from "./chimes-and-notices.js";
import { $, apiGet, apiPost, esc, every, phrase, raycastOn, shelfHidden, solidMounts, st, stopBeat } from "./core.js";
import { driveLearned } from "./chat-and-panes.js";
import { closeWelcome, openWelcome } from "./entrance.js";
import { keyHint } from "./leader-key.js";
import { newsCloses, newsHoldsOpen, newsOpens, paintNews } from "./news-card.js";
import { takeInviteLink } from "./people-place.js";
import { setLanguage, setLook } from "./preferences.js";
import { openPortaria, paintPortaria, portariaOnScreen } from "./pod.js";
import { sentence } from "./sentence.js";
import { openShelf, openShelfPage, paintShelf, pullShelf, shelfVersionsOf } from "./shelf.js";
import { wAllEssential, welcomeOn } from "./welcome.js";
import { DEFAULT_LANGUAGE } from "/assets/i18n.mjs";

const TOUR = [
  {
    el: "#rail", title: "Every session, in one rail",
    get text() {
      return raycastOn()
        ? "Grouped by block, with the key that jumps to it, and what each seat is doing written beside it. Local and remote are a filter at the top, and / searches."
        : "Local and remote together, each with where it runs and the number of the block it sits in. Orange means it needs you.";
    }
  },
  { el: "#blocks", title: "Blocks", text: "The screen holds at most {limit} chats at once — you pick how many in the settings, and 4 is the ceiling of what one person follows. The next one opens a new block; {prev} and {next} move between them, {seat} picks a seat." },
  { el: "#stage", title: "New chat", text: "{new} opens a new chat on the canvas. Write the mission, pick local or remote and a model. The seat appears at once while the session boots, and the AI names it from the mission." },
  { el: "#btn-calls", title: "Next one that needs you", text: "{calls} jumps to the next session waiting on an answer. With the chime on ({sound}), it also beeps once when a tile turns orange, and {answered} adds a desktop notice when a seat finishes answering." },
  { el: "#mode", title: "Who owns the keyboard", text: "By default, hive does. Click inside a terminal (or press Enter on the focused tile) to hand it to that Claude Code — the tile turns blue. {release} takes it back." },
  { el: "#btn-prs", title: "PRs without leaving", text: "{prs}. The app notices when a session opens a PR, and lets you review file by file and merge when CI is green — right here." },
  { el: "#btn-help", title: "That is the hive", text: "{settings} shows every shortcut and lets you rebind them — it is where your face and the little you live too — and it reopens this setup. Now go answer your first chat." }
];

const TOUR_CELL = [
  { el: "#rail", or: "#cell-rail [data-go=chats]", title: "Your chats", text: "The circle says how each chat is. An orange dot means it waits for you." },
  { el: "#rail .rail-new", or: "#cell-rail [data-go=chats]", title: "New chat", text: "{new} opens one. Write what you need, and the chat gets a name by itself." },
  { el: "#rail .rail-ico", or: "#cell-rail [data-go=chats]", title: "Search", text: "{palette} finds a chat, a page or a command." },
  { el: "#cell-rail [data-go=prs]", title: "Pull requests", text: "What the chats sent for review. You read it and merge it here." },
  { el: "#cell-rail [data-go=history]", title: "History", text: "Every chat stays here, also the closed ones. Open one to read it or to go on." },
  { el: "#cell-rail [data-go=help]", title: "Settings", text: "The look, the keys and your accounts. This tour is there too." }
];

const tourStops = () => (cellOn() ? TOUR_CELL : TOUR);

function tourTarget(step) {
  const el = document.querySelector(step.el);
  return step.or && !el?.getBoundingClientRect().width ? document.querySelector(step.or) : el;
}

st.tourAt = -1;

const tourSaid = new Map();

function sayHelpful(helpful) {
  const step = tourStops()[st.tourAt];
  if (!step || tourSaid.has(st.tourAt)) return;
  tourSaid.set(st.tourAt, helpful);
  paintTour();
  fetch("/api/tour-feedback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ stop: st.tourAt + 1, el: step.el, title: step.title, helpful: helpful === "yes" })
  }).catch(() => {});
}

function startTour() {
  if (welcomeOn()) closeWelcome();
  st.tourAt = 0;
  $("coach").hidden = false;
  paintTour();
}

function endTour() {
  st.tourAt = -1;
  $("coach").hidden = true;
  localStorage.setItem("hive.toured", "1");
}

function paintTour() {
  const step = tourStops()[st.tourAt];
  if (!step) return endTour();
  const el = tourTarget(step);
  const r = el ? el.getBoundingClientRect() : { left: 20, top: 20, width: 0, height: 0 };
  const pad = 6;
  const hole = $("coach-hole");
  hole.style.left = `${r.left - pad}px`; hole.style.top = `${r.top - pad}px`;
  hole.style.width = `${r.width + pad * 2}px`; hole.style.height = `${r.height + pad * 2}px`;
  const pop = $("coach-pop");
  tourSolid.show(tourViewModel());
  const h = pop.offsetHeight || 180;
  let left, top;
  if (cellOn() && r.left < 100 && r.width < 100) {
    left = r.left + r.width + 18;
    top = Math.max(12, Math.min(window.innerHeight - h - 16, r.top - 8));
  } else if (r.height > 300) {
    left = Math.min(window.innerWidth - 352, r.left + r.width + 14);
    top = Math.max(12, r.top + 14);
  } else {
    left = Math.max(12, Math.min(window.innerWidth - 352, r.left + r.width / 2 - 170));
    const below = r.top + r.height + 14;
    top = below + h + 12 > window.innerHeight ? Math.max(12, r.top - 14 - h) : below;
  }
  pop.style.left = `${r.width === 0 ? 20 : left}px`;
  pop.style.top = `${top}px`;
}

let tourSolid = null;

function tourViewModel() {
  const step = tourStops()[st.tourAt];
  const last = st.tourAt === tourStops().length - 1;
  const said = cellOn() ? (text) => sentence(phrase(text)) : phrase;
  const answered = tourSaid.get(st.tourAt);
  return {
    count: cellOn() ? phrase("{n} of {m}", { n: st.tourAt + 1, m: tourStops().length }) : `${st.tourAt + 1} / ${TOUR.length}`,
    title: phrase(step.title),
    text: phrase(step.text, { limit: st.LIMIT, settings: keyHint("help"), prev: keyHint("prevBlock"), next: keyHint("nextBlock"), seat: keyHint("seat"), new: keyHint("new"), calls: keyHint("calls"), sound: keyHint("sound"), answered: keyHint("answered"), palette: keyHint("palette"), release: keyHint("release"), prs: keyHint("prs") }),
    thanks: answered ? (answered === "yes" ? said("glad it helped") : cellOn() ? phrase("Thank you. This one gets written again.") : phrase("noted — this one gets rewritten")) : "",
    asking: said("was this helpful?"),
    yes: phrase("yes, it helped"),
    no: phrase("no, it did not help"),
    back: st.tourAt ? said("back") : "",
    skip: cellOn() && last ? "" : said("skip the tour"),
    next: cellOn() ? (last ? phrase("Got it") : phrase("Next")) : last ? phrase("done") : phrase("next")
  };
}

solidMounts.push((hive) => {
  const pop = $("coach-pop");
  if (pop) tourSolid = hive.mountTourPop(pop);
});

$("coach").addEventListener("click", (e) => {
  const say = e.target.closest("[data-helpful]");
  if (say) return sayHelpful(say.dataset.helpful);
  const b = e.target.closest("[data-tour]");
  if (!b) return;
  if (b.dataset.tour === "end") return endTour();
  st.tourAt += b.dataset.tour === "back" ? -1 : 1;
  paintTour();
});

window.addEventListener("resize", () => { if (st.tourAt >= 0) paintTour(); });

function tourKeys(e) {
  if (e.key === "Escape") { e.preventDefault(); return endTour(); }
  if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); st.tourAt += 1; return paintTour(); }
  if (e.key === "ArrowLeft") { e.preventDefault(); st.tourAt = Math.max(0, st.tourAt - 1); return paintTour(); }
}

const CONFIG_PATIENCE = 3000;

const languageHere = () => (/^pt\b/i.test(navigator.language || "") ? "pt-BR" : DEFAULT_LANGUAGE);

async function dressFirstTime() {
  await Promise.race([configSeen, new Promise((go) => setTimeout(go, CONFIG_PATIENCE))]);
  const { has = {} } = await apiGet("/api/config");
  const wanted = {};
  if (!has.look) wanted.look = "cell";
  if (!has.language) wanted.language = languageHere();
  if (wanted.look) setLook(wanted.look, true);
  if (wanted.language) setLanguage(wanted.language, true);
  if (Object.keys(wanted).length) await saveConfig(wanted).catch(() => {});
}

const GREETED = "hive.greeted";

const arrived = () => document.body.classList.remove("arriving");

function alreadyGreeted() {
  try { localStorage.setItem(GREETED, "1"); } catch {}
  arrived();
}

async function bootWelcome() {
  const late = setTimeout(arrived, CONFIG_PATIENCE * 2);
  try {
    const { finished, fresh } = await apiGet("/api/entrance");
    if (finished) return alreadyGreeted();
    if (fresh) await dressFirstTime().catch(() => {});
    else if (wAllEssential(await apiGet("/api/onboarding"))) {
      alreadyGreeted();
      return void (await apiPost("/api/onboarding/action", { action: "finish" }));
    }
    openWelcome();
  } catch {} finally {
    clearTimeout(late);
    arrived();
  }
}

window.hiveOpenShelf = async (asked) => {
  const slug = String(asked?.slug || "");
  if (!slug) return;
  await driveLearned;
  if (shelfHidden()) return window.hiveOpenPage?.(asked);
  st.shelfAt = String(asked?.at || "");
  openShelf();
  await pullShelf(true);
  const page = (st.shelf?.pages || []).find((one) => one.slug === slug);
  if (!page) {
    st.shelfQuery = slug;
    $("sh-search").value = slug;
    return paintShelf();
  }
  openShelfPage(page, String(asked?.tab || ""));
  const wanted = Number(asked?.version) || 0;
  if (wanted && shelfVersionsOf(page, st.shelfTab).some((v) => v.n === wanted)) {
    st.shelfVersion = wanted;
    paintShelf();
  }
};

window.hiveOpenJoin = (asked) => {
  const link = String(asked?.link || "");
  if (!link) return;
  if (cellOn()) return takeInviteLink(link, String(asked?.at || ""));
  st.portariaLink = link;
  st.portariaSaid = phrase("an invite came in from {where} — go in when you know who sent it", { where: String(asked?.at || "") });
  if (portariaOnScreen()) paintPortaria(); else openPortaria();
  $("pt-link")?.focus();
};

document.addEventListener("click", () => { ensureAudio(); askForNotices(); }, { once: true });

st.updating = false;

st.updateState = {};

st.updateWork = null;

const tellUpdate = () => document.dispatchEvent(new CustomEvent("hive:update"));

st.showAllNotes = false;

st.held = null;

const releasesUrl = () => (st.updateState.releaseRepo ? `https://github.com/${st.updateState.releaseRepo}/releases` : "");

const NOTE_TAG = { new: "new", fixed: "fix", faster: "fast", changed: "changed" };

const changesSaid = (n) => (n === 1 ? phrase("1 change") : phrase("{n} changes", { n }));

const housekeepingSaid = (n) => (n === 1 ? phrase("1 housekeeping commit") : phrase("{n} housekeeping commits", { n }));

function versionOf(tag, number) {
  if (number > 0) return `#${number}`;
  const found = /^hive-([\d.]+)-([0-9a-f]+)$/.exec(String(tag || ""));
  return found ? `${found[1]} · ${found[2].slice(0, 7)}` : String(tag || "");
}

const megabytes = (bytes) => (bytes > 0 ? `${(bytes / 1048576).toFixed(0)} MB` : "");

const notesIn = (state) => (state.notes || []).length
  ? state.notes
  : (state.commits || []).map((text) => ({ kind: "", text, pr: "" }));

function paintRunning(mine) {
  const el = $("ver");
  const running = mine || {};
  const numbered = running.number > 0;
  const label = numbered || running.tag ? versionOf(running.tag, running.number) : (running.sha || "").slice(0, 7);
  el.hidden = !label;
  const row = el.closest(".set-row");
  if (row) row.hidden = !label;
  el.textContent = label;
  el.classList.toggle("nightly", /^hive-nightly-/.test(running.tag || ""));
  const where = releasesUrl();
  if (running.tag && where) el.href = `${where}/tag/${encodeURIComponent(running.tag)}`;
  else el.removeAttribute("href");
  el.title = numbered
    ? phrase("release {n}, the one this app is running — click to read it on GitHub", { n: running.number })
    : running.tag
      ? phrase("the release this app is running — click to read it on GitHub")
      : phrase("running from your checkout on {branch}, never from a release", { branch: running.branch || "a detached head" });
}

function paintUpdate(d) {
  st.updateState = d || {};
  paintRunning(st.updateState.mine);
  if (st.updating) return;
  if (st.held && st.held.tag !== (st.updateState.tag || "")) clearHeld();
  const b = $("btn-update");
  const behind = st.updateState.behind || 0;
  b.hidden = !behind && !st.held;
  const offer = behind ? `${phrase("Update Hive")} · ${phrase("{what} since your build — click to read them", { what: changesSaid(behind) })}` : "";
  $("upd-said").textContent = offer;
  b.title = st.held ? st.held.why : offer;
  if (!behind && !st.held && !newsHoldsOpen()) closeRelnotes();
  else if (!$("relnotes").hidden) paintRelnotes();
  tellUpdate();
}

function paintRelnotes() {
  const said = relnotesViewModel();
  $("rp-ver").textContent = said.ver;
  $("rp-count").textContent = said.count;
  $("rp-sub").textContent = said.sub;
  relnotesSolid.show({ notes: said.notes });
  $("rp-more").hidden = !said.more;
  $("rp-more").textContent = said.more;
  $("rp-size").textContent = said.size;
  $("rp-why").hidden = !said.why;
  if (said.why) $("rp-why").innerHTML = `<b>${esc(said.why.lead)}</b><span>${esc(said.why.said)}</span>`;
  $("rp-go").textContent = said.go;
  $("rp-go").disabled = said.busy;
  $("rp-later").hidden = said.busy;
  paintNews(said);
}

let relnotesSolid = null;

function howCell(d) {
  if (d.via === "pack") return phrase("Your chats keep running.");
  if (d.via === "release") return phrase("The Hive closes and opens again by itself.");
  return d.packaged ? phrase("Your machine rebuilds the app, which takes a few minutes.") : phrase("The checkout pulls and installs.");
}

function workSaid() {
  const { step, share } = st.updateWork || {};
  if (step === "downloading") return phrase("Downloading, {n}%", { n: share });
  return step === "restarting" ? phrase("Opening again…") : phrase("Getting ready…");
}

function relnotesViewModel() {
  const d = st.updateState;
  const busy = st.updating && cellOn();
  const all = notesIn(d);
  const shown = st.showAllNotes ? all : all.slice(0, 3);
  const rest = all.length - shown.length;
  const said = (text) => (cellOn() ? sentence(phrase(text)) : phrase(text));
  const how = d.via === "pack"
    ? phrase("Just the javascript — the app stays where it is and your seats keep running.")
    : d.via === "release"
    ? phrase("Straight out of CI — nothing rebuilds on this machine.")
    : d.packaged ? phrase("Your machine rebuilds the app, which takes a few minutes.") : phrase("The checkout pulls and installs.");
  return {
    ver: versionOf(d.tag, d.number),
    count: changesSaid(d.behind || all.length),
    busy,
    sub: cellOn() ? howCell(d) : d.quiet ? `${how} ${phrase("{what} stayed out of this list.", { what: housekeepingSaid(d.quiet) })}` : how,
    notes: shown.map((note, at) => ({
      key: `${at}:${note.text}`, kind: note.kind || "", tag: phrase(NOTE_TAG[note.kind] || "·"),
      text: note.text, delay: `${40 + at * 45}ms`
    })),
    more: rest > 0 ? phrase("+{n} more", { n: rest }) : "",
    size: megabytes(d.assetSize),
    why: st.held ? { lead: st.held.lead, said: st.held.why } : null,
    go: busy ? workSaid()
      : st.held ? said("try again")
      : d.via === "pack" ? phrase("Update")
      : d.via === "release" || !d.packaged ? phrase("Update and restart")
      : phrase("Rebuild and restart")
  };
}

solidMounts.push((hive) => {
  const list = $("rp-list");
  if (list) relnotesSolid = hive.mountRelnotes(list);
});

function openRelnotes(asked) {
  st.showAllNotes = false;
  newsOpens(asked);
  $("relnotes").hidden = false;
  paintRelnotes();
  $("btn-update").setAttribute("aria-expanded", "true");
  tellUpdate();
}

function closeRelnotes() {
  if ($("relnotes").hidden) return;
  $("relnotes").hidden = true;
  newsCloses();
  $("btn-update").setAttribute("aria-expanded", "false");
  tellUpdate();
}

async function pullUpdate(force = false) {
  try { paintUpdate(await apiGet(force ? "/api/update?force=1" : "/api/update")); } catch {}
}

const CHANNELS = ["stable", "nightly"];

st.channel = "stable";

function paintChannel() {
  document.body.classList.toggle("on-nightly", st.channel === "nightly");
}

function adoptChannel(r) {
  st.channel = r.config?.channel === "nightly" ? "nightly" : "stable";
  paintChannel();
}

async function setChannel(channel) {
  if (!CHANNELS.includes(channel) || channel === st.channel) return;
  st.channel = channel;
  paintChannel();
  try {
    await fetch("/api/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ config: { channel } }) });
  } catch {}
  await pullUpdate(true);
}

function channelPaletteRows() {
  return CHANNELS.map((id) => ({
    id: `channel:${id}`,
    icon: "i-clock",
    name: phrase(id === "nightly" ? "Hive Nightly" : "Hive Stable"),
    on: id === st.channel,
    ctx: phrase(id === "nightly" ? "updates from the nightly branch: what is being built comes first, rough edges included" : "the updates everyone is on"),
    search: "channel canal nightly stable estavel estável beta update atualização versão",
    go: () => setChannel(id)
  }));
}

function stopPhase() { stopBeat("phases"); }

function showWork(work) {
  st.updateWork = work;
  if (!cellOn()) return;
  if (!$("relnotes").hidden) paintRelnotes();
  tellUpdate();
}

function startPhase() {
  stopPhase();
  every("phases", 700, async () => {
    try {
      const p = await apiGet("/api/update/phase");
      if (!p || !p.step) return;
      $("upd-step").textContent = p.step;
      const share = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 100;
      $("upd-fill").style.width = `${p.step === "downloading" ? share : 100}%`;
      showWork({ step: p.step, share });
    } catch {}
  });
}

function clearHeld() {
  st.held = null;
  $("btn-update").classList.remove("held");
  $("rp-why").hidden = true;
}

function holdUpdate(lead, why) {
  st.updating = false;
  st.updateWork = null;
  stopPhase();
  st.held = { lead, why, tag: st.updateState.tag || "" };
  const b = $("btn-update");
  b.classList.remove("busy");
  b.classList.add("held");
  b.hidden = false;
  $("upd-step").textContent = lead;
  openRelnotes();
  pullUpdate();
}

async function applyUpdate() {
  if (st.updating) return;
  st.updating = true;
  clearHeld();
  if (!cellOn()) closeRelnotes();
  $("btn-update").classList.add("busy");
  $("upd-step").textContent = phrase("starting");
  $("upd-fill").style.width = "0%";
  showWork({ step: "", share: 0 });
  startPhase();
  try {
    const r = await fetch("/api/update/apply", { method: "POST" });
    const d = await r.json();
    if (d.error) return holdUpdate(phrase("update failed"), d.error);
    if (d.note) return holdUpdate(phrase("your turn"), d.note);
    if (!d.ok) return holdUpdate(phrase("update failed"), phrase("the update stopped without saying why"));
  } catch {
    holdUpdate(phrase("update failed"), phrase("the app lost the server while it was updating — nothing was replaced"));
  }
}

$("btn-update").addEventListener("click", (e) => {
  e.stopPropagation();
  if (st.updating) return;
  if ($("relnotes").hidden) openRelnotes(); else closeRelnotes();
});

$("rp-more").addEventListener("click", () => { st.showAllNotes = true; paintRelnotes(); });

$("rp-later").addEventListener("click", closeRelnotes);

$("rp-go").addEventListener("click", applyUpdate);

document.addEventListener("click", (e) => {
  const card = $("relnotes");
  if (card.hidden || e.composedPath().includes(card) || e.target.closest?.('[data-go="update"]')) return;
  closeRelnotes();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("relnotes").hidden) { e.preventDefault(); e.stopPropagation(); closeRelnotes(); }
}, true);

export { CHANNELS, NOTE_TAG, TOUR, adoptChannel, applyUpdate, channelPaletteRows, setChannel, bootWelcome, clearHeld, closeRelnotes, endTour, holdUpdate, megabytes, notesIn, openRelnotes, paintRelnotes, paintRunning, paintTour, paintUpdate, pullUpdate, releasesUrl, relnotesSolid, relnotesViewModel, sayHelpful, startPhase, startTour, stopPhase, tourKeys, tourSaid, tourSolid, tourViewModel, versionOf };
