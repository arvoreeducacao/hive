import { render } from "./arrange.js";
import { saveAvatar } from "./avatars.js";
import { openOutside, pillLabel } from "./chat-and-panes.js";
import { $, apiGet, apiPost, every, phrase, solidMounts, stopBeat } from "./core.js";
import { newChatPick, startChatWith } from "./draft-seat.js";
import { agentName, talkOf } from "./entrance-talk.js";
import { releaseKeyboard } from "./focus-navigation.js";
import { folderSaid } from "./host-folders.js";
import { attachLoginTerminal, pullProviders, teardownLoginTerminal } from "./providers.js";
import { connectMac, openMac, opensMacs } from "./other-macs.js";
import { closePrs, exitReview, prsOnScreen } from "./thread.js";
import { hostOf, nameSlug } from "./pure-helpers.js";
import { toClipboard } from "./terminal-history.js";
import { startTour } from "./tour.js";
import { closeUsage, usageOnScreen } from "./usage.js";
import { wb, welcomeOn } from "./welcome.js";
import { closeWorktrees, worktreesOnScreen } from "./worktrees.js";
import { spokenNow } from "/assets/i18n.mjs";

const DEV_NAME = /^[a-z][a-z0-9-]{1,29}$/;
const GITHUB_ADDRESS = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/|git@github\.com:)?([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9][A-Za-z0-9._-]*?)(?:\.git)?\/?$/i;
const WHOLE_PATH = /^(?:[/~]|[A-Za-z]:[\\/])/;
const BEAT = 1000;
const SERVER_BEAT = 4000;
const READ_THE_CODE_MS = 1200;
const COPIED_MS = 1600;
const DAY = 86400000;
const WAITS = { "agent-wait": "agent", "github-wait": "github", "cloning": "clone" };
const SERVER_WAITS = ["missing", "server", "server-key"];
const BACKS = { "agent-wait": "agent-cancel", "github-wait": "github-cancel", "cloning": "clone-cancel", "agents": "agent-claude", "server-code": "back", "project-folder": "back", "mac": "back", "mac-code": "back" };

const blank = () => ({
  at: "name", name: "", first: "", dev: "", nameError: "", s: null, live: {}, had: { agent: false, github: false },
  agent: "claude", other: false, agentAsked: false, agentOk: false, agentEmail: "", bare: false,
  githubAsked: false, githubOk: false, githubSkipped: false, githubLogin: "", copied: false,
  projects: null, projectsError: "", found: null, offer: null, browsed: false, answer: "", project: null, rows: [], find: "", pointed: 0, typed: "", folderError: "", setupError: "",
  missing: [], missingPassed: false, serverPassed: false, serverSeen: false, serverShown: "", serverUrl: "", serverError: "",
  opensMacs: opensMacs(), mac: null, macTyped: "", macShown: "", macAsked: false, macError: "",
  model: { value: "", options: [] }, busy: false, pastesAlone: !!window.hiveSignInCode?.read
});

let en = blank();
let solid = null;
let turn = 0;
let asking = false;
let starting = false;
let round = 0;
let staleCode = null;
let pastedCode = "";
let openedFor = "";
let replyShown = "";

solidMounts.push((hive) => { solid = hive.mountEntrance($("welcome")); });

const act = (action, more = {}) => apiPost("/api/entrance", { action, ...more }).catch((wrong) => ({ error: wrong.message }));

async function begin(action, more) {
  const mine = ++round;
  starting = true;
  const seen = await act(action, more);
  if (mine !== round) return;
  starting = false;
  hear(seen);
}

function giveUp(action) {
  round += 1;
  starting = false;
  act(action);
}

const onboard = (action, more = {}) => apiPost("/api/onboarding/action", { action, ...more }).catch((wrong) => ({ error: wrong.message }));

const stage = () => $("welcome").querySelector(".en-scroll");

const talked = () => stage()?.firstElementChild.childElementCount || 0;

function paint() {
  if (!welcomeOn()) return;
  const talk = talkOf(en);
  const before = talked();
  solid.show(talk);
  const moved = talk.reply.key !== replyShown;
  const box = stage();
  if (box && (moved || talked() !== before)) box.scrollTop = box.scrollHeight;
  if (!moved) return;
  replyShown = talk.reply.key;
  settleFocus();
}

function settleFocus() {
  const host = $("welcome");
  const target = host.querySelector("[data-first]") || host.querySelector(".en-reply .en-bt.main") || host.querySelector(".en-reply");
  target?.focus({ preventScroll: true });
}

function go(at, more = {}) {
  if (en.at === "agent-wait" && at !== "agent-wait") teardownLoginTerminal();
  en = { ...en, ...more, at };
  paint();
}

function set(more) {
  en = { ...en, ...more };
  paint();
}

async function look(hub = "") {
  const asked = new URLSearchParams({ force: "1" });
  if (en.dev) asked.set("dev", en.dev);
  if (hub || en.project?.path) asked.set("hub", hub || en.project.path);
  const mine = turn;
  const seen = await apiGet(`/api/onboarding?${asked}`).catch(() => null);
  if (mine !== turn || !seen) return null;
  if (!hub) {
    en.s = seen;
    wb.s = seen;
  }
  return seen;
}

function devFor(name) {
  const own = nameSlug(name);
  if (DEV_NAME.test(own)) return own;
  return DEV_NAME.test(en.s?.dev || "") ? en.s.dev : "me";
}

const nameFrom = (dev) => String(dev || "").split("-").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");

async function takeName(text) {
  const name = String(text || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name) return set({ nameError: phrase("Write your name to go on.") });
  en.name = name;
  en.first = name.split(" ")[0];
  en.nameError = "";
  if (!en.s) {
    go("look");
    await firstLook;
    if (en.at !== "look") return;
  }
  en.dev = en.s?.setup?.config ? en.s.dev : devFor(name);
  wb.dev = en.dev;
  const { claude, gh } = en.s?.machine || {};
  en.had = { agent: !!claude?.loggedIn, github: !!gh?.ok };
  if (en.had.agent) Object.assign(en, { agentOk: true, agentEmail: claude.email || "" });
  if (en.had.github) Object.assign(en, { githubOk: true, githubLogin: gh.detail || "" });
  advance();
}

function advance() {
  if (!en.agentOk && !en.bare) return go("agent");
  if (!en.githubOk && !en.githubSkipped) return go("github");
  if (!en.project?.ready) return lookForProject();
  return afterProject();
}

async function signInAgent(id) {
  openedFor = "";
  pastedCode = "";
  staleCode = null;
  window.hiveSignInCode?.read?.().then((held) => { staleCode = held?.code || ""; }, () => { staleCode = ""; });
  go("agent-wait", { agent: id, other: en.other && id !== "claude", agentAsked: true, live: { ...en.live, agent: { id, state: "opening" } } });
  await begin("agent-sign-in", { agent: id });
}

async function signInGithub() {
  openedFor = "";
  go("github-wait", { githubAsked: true, copied: false, live: { ...en.live, github: { state: "opening" } } });
  await begin("github-sign-in");
}

async function showCode({ code, url }) {
  openedFor = code;
  const copied = await toClipboard(code);
  if (en.live.github?.code !== code) return;
  set({ copied });
  setTimeout(() => { if (en.at === "github-wait" && en.live.github?.code === code) openOutside(url); }, READ_THE_CODE_MS);
}

function hear(seen) {
  const kind = WAITS[en.at];
  if (!kind) return;
  if (seen?.error) return fail(kind, { state: "failed", at: "sign-in", reason: "other", why: seen.error });
  if (!seen || !(kind in seen)) return;
  const live = seen[kind];
  if (!live) return fail(kind, { state: "failed", at: "sign-in", reason: "closed", why: "" });
  if (live.state === "failed") return fail(kind, live);
  en.live = { ...en.live, [kind]: live };
  if (live.state === "done") return done(kind, live);
  paint();
  if (kind === "github" && live.code && openedFor !== live.code) showCode(live);
  if (kind === "agent" && live.state === "waiting" && en.agent !== "claude") {
    const slot = $("en-term");
    if (slot && !slot.childElementCount) attachLoginTerminal(en.agent, slot);
    if (live.url && openedFor !== live.url) {
      openedFor = live.url;
      openOutside(live.url);
    }
  }
}

function fail(kind, live) {
  go(kind === "clone" ? "clone-failed" : `${kind}-failed`, { live: { ...en.live, [kind]: live } });
}

function done(kind, live) {
  if (kind === "clone") return useFolder(live.folder, live.name);
  if (kind === "agent") Object.assign(en, { agentOk: true, agentEmail: live.email || "" });
  else Object.assign(en, { githubOk: true, githubLogin: live.login || "" });
  advance();
}

async function beat() {
  if (asking || starting || !welcomeOn()) return;
  asking = true;
  const [mine, at, held] = [turn, en.at, round];
  try {
    if (WAITS[at]) {
      const seen = await apiGet("/api/entrance").catch(() => null);
      if (mine === turn && at === en.at && held === round && seen) hear(seen);
    } else if (SERVER_WAITS.includes(at) && Date.now() - lookedAt > SERVER_BEAT) {
      lookedAt = Date.now();
      if (await look() && mine === turn && at === en.at) afterProject();
    }
  } finally {
    asking = false;
  }
}

let lookedAt = 0;
let firstLook = Promise.resolve();

const nameOf = (path) => String(path || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;

function homeOf(path) {
  return /^(\/(?:Users|home)\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/.exec(String(path || ""))?.[1] || "";
}

const placed = (path, name = nameOf(path)) => ({ path, name, shown: folderSaid(path, homeOf(path)) });

async function lookForProject() {
  const { hub, hubLooks, configHub } = en.s || {};
  const here = hub && hubLooks?.ok && (configHub || hubLooks.instructions) ? placed(hub) : null;
  if (here) go("project-found", { found: here });
  else if (!en.githubOk) return go("project-none");
  else go("project-look", { projectsError: "" });
  if (!en.githubOk) return;
  const mine = turn;
  const seen = await act("projects");
  if (mine !== turn) return;
  const projects = seen.projects || null;
  if (here || en.at !== "project-look") return set({ projects });
  if (!projects) return go("project-none", { projectsError: seen.reason || "other" });
  const team = projects.find((one) => one.team && one.here) || projects.find((one) => one.team);
  if (team?.here) return go("project-found", { projects, found: placed(team.here, team.name) });
  if (team) return go("project-offer", { projects, offer: team });
  if (!projects.length) return go("project-none", { projects });
  en.projects = projects;
  browse();
}

function pushedSay(at, now = Date.now()) {
  const when = Date.parse(at);
  if (!when) return "";
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(when).setHours(0, 0, 0, 0)) / DAY);
  if (days < 7) return new Intl.RelativeTimeFormat(spokenNow(), { numeric: "auto" }).format(-Math.max(days, 0), "day");
  const year = new Date(when).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" };
  return new Date(when).toLocaleDateString(spokenNow(), { day: "numeric", month: "long", ...year });
}

const plain = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function rowsFor(find) {
  const asked = plain(find.trim());
  const list = en.projects || [];
  const twice = new Set(list.map((one) => one.name).filter((name, at, all) => all.indexOf(name) !== at));
  const rows = list
    .filter((one) => !asked || plain(`${one.owner}/${one.name}`).includes(asked))
    .map((one) => ({ key: `${one.owner}/${one.name}`, name: twice.has(one.name) ? `${one.owner}/${one.name}` : one.name, note: one.here ? phrase("already on this computer") : one.team ? phrase("of your team") : pushedSay(one.pushedAt) }));
  const typed = GITHUB_ADDRESS.exec(find.trim());
  if (!rows.length && typed) rows.push({ key: `${typed[1]}/${typed[2]}`, name: `${typed[1]}/${typed[2]}`, note: phrase("Download from GitHub") });
  return rows;
}

function browse() {
  go("project-list", { browsed: true, answer: "", find: "", pointed: 0, rows: rowsFor("") });
}

function choose(key) {
  const [owner, name] = key.split("/");
  const one = (en.projects || []).find((held) => held.owner === owner && held.name === name) || { owner, name };
  if (one.here) return useFolder(one.here, one.name, one.name);
  download(one, one.name);
}

async function download(project, answer = phrase("Download {project}", { project: project.name })) {
  go("cloning", { project: { ...project, ready: false }, answer, live: { ...en.live, clone: { state: "running", percent: 0 } } });
  await begin("clone", { owner: project.owner, name: project.name });
}

async function pickFolder() {
  if (!window.hiveFiles?.pickFolder) return go("project-folder", { typed: "", folderError: "" });
  const { path } = (await window.hiveFiles.pickFolder().catch(() => null)) || {};
  if (path) useFolder(path, nameOf(path), phrase("Use a folder of mine"));
}

async function takeFolder(text) {
  const path = String(text || "").trim();
  if (!WHOLE_PATH.test(path)) return set({ typed: path, folderError: phrase("Write the whole path of the folder.") });
  set({ busy: true, typed: path, folderError: "" });
  const seen = await look(path);
  en.busy = false;
  if (!seen?.hubLooks?.ok) return set({ folderError: phrase(seen?.hubLooks?.why || "the app did not answer — try again in a moment") });
  useFolder(seen.hub, nameOf(seen.hub), path);
}

const useFound = () => useFolder(en.found.path, en.found.name, phrase("Use {project}", { project: en.found.name }));

async function useFolder(path, name, answer = en.answer) {
  go("setup", { project: { path, name, ready: false }, answer, setupError: "" });
  const mine = turn;
  const seen = await look();
  if (mine !== turn) return;
  await saveAvatar({ quiet: true });
  if (!seen?.setup?.ok || seen.configHub !== seen.hub) {
    const made = await onboard("setup", { name: en.dev, hub: path });
    if (mine !== turn) return;
    if (!made?.ok) return go("setup-failed", { setupError: made?.error ? phrase(made.error) : "" });
    document.dispatchEvent(new Event("hive:machine-changed"));
    await look();
    if (mine !== turn) return;
  }
  en.project = { ...en.project, ready: true };
  afterProject();
}

function missingOf(machine) {
  if (!machine) return [];
  const rows = (machine.deps || []).filter((one) => !one.ok && one.needed !== false && !["claude", "gh"].includes(one.name)).map((one) => ({ name: one.name, says: one.name === "aws" ? phrase("signs in to the cluster of your team") : phrase(one.why || ""), command: one.install || "" }));
  if (machine.wantsCluster && !machine.aws?.ok) rows.push({ name: "aws", says: machine.aws?.detail || "", command: machine.aws?.profile ? `aws sso login --profile ${machine.aws.profile}` : "" });
  if (machine.wantsCluster && !machine.cluster?.ok) rows.push({ name: "cluster", says: machine.cluster?.detail || "", command: "" });
  return rows;
}

function serverPart(s) {
  if (!s || s.wantsServer === false || en.serverPassed) return "";
  if (!s.server?.answers) return "server";
  if (!s.signature?.ok) return "server-key";
  return s.claudeOnServer?.loggedIn ? "" : "server-claude";
}

function afterProject() {
  const s = en.s;
  const missing = en.missingPassed ? [] : missingOf(s?.machine);
  if (missing.length) return go("missing", { missing, serverSeen: true });
  const part = serverPart(s);
  if (!part) return finish();
  const address = s.server?.ssh ? s.server.ssh.target || s.server.ssh.label : hostOf(s.server?.url) || s.server?.url || "";
  go(part, { serverSeen: true, serverShown: [address, phrase(s.server?.error || "")].filter(Boolean).join(" · ") });
}

async function finish() {
  go("ready", { model: { value: "", options: [] } });
  onboard("finish");
  const mine = turn;
  await pullProviders(true);
  if (mine !== turn || en.bare) return;
  const pick = newChatPick();
  const said = await apiGet(`/api/catalog?agent=${encodeURIComponent(en.agent)}`).catch(() => null);
  if (mine !== turn) return;
  const options = (said?.models || []).filter((one) => !one.needsVersion).map((one) => ({ value: one.value, label: one.isDefault ? phrase("Default model") : pillLabel(one.label) || one.value }));
  const value = pick.agent === en.agent && options.some((one) => one.value === pick.model) ? pick.model : options[0]?.value || "";
  set({ model: { value, options } });
}

function firstMessage(text) {
  const said = String(text || "").trim();
  if (!said) return;
  const model = $("en-model")?.value || en.model.value;
  closeWelcome();
  startChatWith({ text: said, pick: { agent: en.agent, model } });
}

async function serverSignIn() {
  set({ busy: true, serverError: "" });
  const said = await onboard("login-start");
  en.busy = false;
  if (!said?.url) return set({ serverError: phrase(said?.error || "the app did not answer — try again in a moment") });
  go("server-code", { serverUrl: said.url });
  openOutside(said.url);
}

async function serverCode(text) {
  const code = String(text || "").trim();
  if (!code) return;
  set({ busy: true, serverError: "" });
  const said = await onboard("login-code", { code });
  en.busy = false;
  if (!said?.ok) return set({ serverError: phrase(said?.error || "the app did not answer — try again in a moment") });
  await look();
  afterProject();
}

async function recheck() {
  set({ busy: true });
  await look();
  en.busy = false;
  afterProject();
}

const shownLink = (text) => text.replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "");

async function takeMac({ link, code = "" }) {
  if (!link || en.busy) return;
  set({ busy: true, macError: "" });
  const mine = turn;
  const said = await connectMac({ link, code });
  if (mine !== turn) return;
  en.busy = false;
  const known = { macTyped: link, macShown: shownLink(link) };
  if (said.mac) {
    go("mac-open", { ...known, mac: said.mac });
    return showMac();
  }
  if (said.asksCode) return go("mac-code", { ...known, macAsked: true });
  set({ macTyped: link, macError: said.why });
}

async function showMac() {
  const mine = turn;
  const opened = await openMac(en.mac.id);
  if (mine === turn && en.at === "mac-open") set({ macError: opened ? "" : phrase("Its window did not open. Try again.") });
}

function back() {
  if (en.at === "mac") return go("name", { macError: "" });
  if (en.at === "mac-code") return go("mac", { macAsked: false, macError: "" });
  if (en.at === "server-code") {
    onboard("login-cancel");
    return go("server-claude", { serverError: "" });
  }
  if (en.found) return go("project-found");
  if (en.browsed) return browse();
  return go(en.offer ? "project-offer" : "project-none");
}

const DOES = {
  "agent-sign-in": (id) => signInAgent(id || "claude"),
  "agents": () => go("agents", { other: true, agentAsked: false }),
  "agent-claude": () => go("agent", { other: false, agentAsked: false, agent: "claude" }),
  "agent-open": () => openOutside(en.live.agent?.url),
  "agent-cancel": () => { giveUp("agent-cancel"); go(en.other ? "agents" : "agent", { agentAsked: false }); },
  "agent-code": () => sendCode($("en-code")?.value),
  "bare": () => { Object.assign(en, { bare: true }); advance(); },
  "github-sign-in": () => signInGithub(),
  "github-open": () => openOutside(en.live.github?.url),
  "github-cancel": () => { giveUp("github-cancel"); go("github", { githubAsked: false }); },
  "github-skip": () => { Object.assign(en, { githubSkipped: true, githubAsked: false }); advance(); },
  "projects": () => lookForProject(),
  "use-found": () => useFound(),
  "download": () => download(en.offer),
  "browse": () => browse(),
  "choose": (key) => choose(key),
  "folder": () => pickFolder(),
  "folder-typed": () => takeFolder($("en-folder")?.value),
  "clone-cancel": () => { giveUp("clone-cancel"); if (en.browsed) return browse(); go(en.offer ? "project-offer" : "project-none", { answer: "", project: null }); },
  "clone-again": () => download(en.project, en.answer),
  "setup-again": () => useFolder(en.project.path, en.project.name),
  "recheck": () => recheck(),
  "pass-missing": () => { Object.assign(en, { missingPassed: true }); afterProject(); },
  "pass-server": () => { Object.assign(en, { serverPassed: true }); afterProject(); },
  "guide": () => openOutside(en.s?.serverGuide),
  "server-sign-in": () => serverSignIn(),
  "server-code": () => serverCode($("en-server-code")?.value),
  "server-open": () => openOutside(en.serverUrl),
  "back": () => back(),
  "mac": () => go("mac"),
  "mac-link": () => takeMac({ link: String($("en-mac")?.value || "").trim() }),
  "mac-code": () => takeMac({ link: en.macTyped, code: $("en-mac-code")?.value }),
  "mac-show": () => showMac(),
  "mac-leave": () => go("name", { mac: null, macTyped: "", macAsked: false, macError: "" }),
  "name": () => takeName($("en-name")?.value),
  "first": () => firstMessage($("en-first")?.value),
  "leave": () => closeWelcome(),
  "tour": () => { closeWelcome(); startTour(); },
  "skip": () => closeWelcome()
};

function sendCode(code) {
  const said = String(code || "").trim();
  if (!said || said === pastedCode) return;
  pastedCode = said;
  act("agent-code", { code: said });
}

async function pasteSignInCode() {
  if (en.at !== "agent-wait" || en.agent !== "claude" || en.live.agent?.state !== "waiting" || staleCode === null || !welcomeOn()) return;
  const { code = "" } = (await window.hiveSignInCode?.read?.().catch(() => null)) || {};
  if (code && code !== staleCode && en.at === "agent-wait") sendCode(code);
}

function openWelcome() {
  releaseKeyboard();
  exitReview?.();
  if (prsOnScreen()) closePrs();
  if (usageOnScreen()) closeUsage();
  if (worktreesOnScreen()) closeWorktrees();
  const mine = ++turn;
  en = blank();
  replyShown = "";
  $("welcome").hidden = false;
  paint();
  firstLook = look().then((seen) => {
    if (mine !== turn || !seen?.setup?.ok || en.at !== "name" || $("en-name")?.value) return;
    set({ name: nameFrom(seen.dev) });
  });
  every("welcome", BEAT, beat);
}

function closeWelcome() {
  if (!welcomeOn()) return;
  const waiting = { "agent-wait": "agent-cancel", "github-wait": "github-cancel", "cloning": "clone-cancel" }[en.at];
  if (waiting) giveUp(waiting);
  turn += 1;
  teardownLoginTerminal();
  $("welcome").hidden = true;
  stopBeat("welcome");
  render();
}

function sayCopied(button) {
  button.textContent = button.dataset.said;
  setTimeout(() => { if (button.isConnected) button.textContent = button.dataset.label; }, COPIED_MS);
}

$("welcome").addEventListener("click", async (event) => {
  const copy = event.target.closest("[data-copy]");
  if (copy) return void (await toClipboard(copy.dataset.copy) && sayCopied(copy));
  const button = event.target.closest("[data-en]");
  if (button && !button.disabled) DOES[button.dataset.en]?.(button.dataset.value);
});

$("welcome").addEventListener("input", (event) => {
  if (event.target.id === "en-find") set({ find: event.target.value, pointed: 0, rows: rowsFor(event.target.value) });
  if (event.target.id === "en-name" && en.nameError) set({ nameError: "" });
  if (event.target.id === "en-folder" && en.folderError) set({ folderError: "" });
  if (["en-mac", "en-mac-code"].includes(event.target.id) && en.macError) set({ macError: "" });
});

$("welcome").addEventListener("submit", (event) => {
  event.preventDefault();
  DOES[event.target.dataset.act]?.();
});

window.addEventListener("focus", () => { pasteSignInCode(); });

window.addEventListener("resize", () => { if (welcomeOn() && stage()) stage().scrollTop = stage().scrollHeight; });

function pointAt(step) {
  const { rows, pointed } = en;
  if (!rows.length) return;
  set({ pointed: (pointed + step + rows.length) % rows.length });
  $("welcome").querySelector(".en-it[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
}

function welcomeKeys(event) {
  const on = event.target;
  if ($("en-term")?.contains(on)) return;
  if (event.key === "Escape") {
    event.preventDefault();
    return void DOES[BACKS[en.at]]?.();
  }
  if (on?.id === "en-find") {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      return pointAt(event.key === "ArrowDown" ? 1 : -1);
    }
    if (event.key === "Enter" && !event.isComposing && en.rows[en.pointed]) {
      event.preventDefault();
      return void choose(en.rows[en.pointed].key);
    }
  }
  if (on?.id === "en-first" && event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    firstMessage(on.value);
  }
}

const entranceNow = () => en;

export { agentName, closeWelcome, entranceNow, openWelcome, pushedSay, rowsFor, welcomeKeys };
