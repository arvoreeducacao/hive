import { BACKGROUND_DEFAULT, BACKGROUND_MODES, CONFIRM_ACTIONS, EFFORT_STYLE_DEFAULT, EFFORT_STYLES, PROVIDER_CHECK_DEFAULT, PROVIDER_CHECKS, TEXT_WRITER_DEFAULT, TEXT_WRITERS, pacedMs, providerBeatMs } from "/assets/behavior-defaults.mjs";
import { setPace } from "/assets/pollers.mjs";
import { saveConfig } from "./brand-face.js";
import { paintPills } from "./chat-and-panes.js";
import { adoptConfirm, confirmBefore } from "./confirmations.js";
import { $, esc, phrase, solidMounts, st, svgIcon } from "./core.js";
import { lucide } from "./lucide.js";
import { macPermissionsHere, openMacPermissions } from "./mac-permissions.js";
import { structPool } from "./structured-seats.js";
import { setSmartSteerOn } from "./composer-modes.js";

st.effortStyle = EFFORT_STYLE_DEFAULT;
st.slashSkills = true;
st.routing = true;
st.devicesOn = true;
st.deviceAgents = true;
st.background = BACKGROUND_DEFAULT;
st.providerCheck = PROVIDER_CHECK_DEFAULT;
st.textWriter = TEXT_WRITER_DEFAULT;

const EFFORT_STYLE_NAMES = { word: "Word", bars: "Bars" };
const BACKGROUND_NAMES = { economy: "Economy", balanced: "Balanced", performance: "Performance" };
const BACKGROUND_SAYS = {
  economy: "Economy checks a third as often and waits for the charger while the computer is on battery.",
  balanced: "Balanced checks at the pace the hive always did.",
  performance: "Performance checks twice as often, for a busy machine plugged into the wall."
};
const PROVIDER_CHECK_NAMES = { auto: "With the mode above", "30s": "Every 30 s", "1m": "Every minute", "5m": "Every 5 min", "15m": "Every 15 min", off: "Off" };
const CONFIRM_ROWS = { unpin: "t-confirm-unpin", archive: "t-confirm-archive", closeChat: "t-confirm-close-chat", closeTerminal: "t-confirm-close-terminal" };
const FLIPS = { slashSkills: "t-slash-skills", devicesOn: "t-devices", deviceAgents: "t-device-agents", routing: "t-routing" };
const FLIP_KEYS = { slashSkills: "slashSkills", devicesOn: "devices", deviceAgents: "deviceAgents", routing: "routing" };

const ROUTER_MODELS = ["default", "opus", "sonnet", "haiku"];
const ROUTER_MODEL_NAMES = { default: "account default", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };
const STEER_ROUTER_MODELS = ["typesafe-ai/jev", "google/gemini-2.5-flash-lite", "openai/gpt-4.1-nano", "anthropic/claude-haiku-4.5", "off"];
const STEER_ROUTER_MODEL_NAMES = {
  "typesafe-ai/jev": "Jev (fast decision model)",
  "google/gemini-2.5-flash-lite": "Gemini 2.5 Flash Lite",
  "openai/gpt-4.1-nano": "GPT-4.1 Nano",
  "anthropic/claude-haiku-4.5": "Claude Haiku 4.5",
  off: "Off (keep in queue)"
};
const ROUTER_EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const ROUTER_FROM = { you: "yours", team: "team", default: "default" };
const CERTAINTY_RANGE = [50, 99];

st.router = {};
st.routerDefaults = null;

let onBattery = false;

const WRITER_NAMES = { claude: "Claude · Haiku", codex: "Codex · GPT-5.6 Luna", gemini: "Gemini · Flash", kiro: "Kiro · Claude Haiku 4.5", kimi: "Kimi", cursor: "Cursor", antigravity: "Antigravity" };

const writerSaid = (id) => (id ? WRITER_NAMES[id] || id : phrase("The chat's own agent, on its cheapest model"));

const writersOffered = () => TEXT_WRITERS.filter((id) => !id || id === st.textWriter || (st.providers || []).some((one) => one.id === id && one.installed && one.enabled !== false));

function applyPace() {
  setPace((name, ms) => (name === "providers" ? providerBeatMs(st.providerCheck, st.background) : pacedMs(st.background, name, ms, { onBattery })));
}

function watchBattery() {
  navigator.getBattery?.().then((battery) => {
    const heard = () => {
      const now = !battery.charging;
      if (now === onBattery) return;
      onBattery = now;
      applyPace();
    };
    battery.addEventListener("chargingchange", heard);
    heard();
  }).catch(() => {});
}

function fillSelect(el, values, names) {
  if (!el) return;
  const wanted = values.map((value) => `${value}\u0000${names(value)}`).join("\u0001");
  if (el.dataset.filled !== wanted) {
    el.innerHTML = values.map((value) => `<option value="${esc(value)}">${esc(names(value))}</option>`).join("");
    el.dataset.filled = wanted;
  }
}

function paintFlip(id, on) {
  const flip = $(id);
  if (!flip) return;
  flip.textContent = phrase(on ? "on" : "off");
  flip.classList.toggle("on", on);
  flip.setAttribute(flip.getAttribute("role") === "switch" ? "aria-checked" : "aria-pressed", on ? "true" : "false");
}

function paintSegments(host, values, worn, names) {
  if (!host) return;
  if (host.dataset.filled !== values.join(",")) {
    host.innerHTML = values.map((value) => `<button type="button" role="radio" data-value="${esc(value)}"></button>`).join("");
    host.dataset.filled = values.join(",");
  }
  for (const button of host.querySelectorAll("button[data-value]")) {
    const on = button.dataset.value === worn;
    button.textContent = names(button.dataset.value);
    button.setAttribute("aria-checked", on ? "true" : "false");
    button.tabIndex = on ? 0 : -1;
    button.classList.toggle("on", on);
  }
}

function paintBehavior() {
  paintRouter();
  paintSegments($("f-effort-style"), EFFORT_STYLES, st.effortStyle, (value) => phrase(EFFORT_STYLE_NAMES[value]));
  paintSegments($("f-background"), BACKGROUND_MODES, st.background, (value) => phrase(BACKGROUND_NAMES[value]));
  for (const button of $("f-background")?.querySelectorAll("button[data-value]") || []) button.title = phrase(BACKGROUND_SAYS[button.dataset.value]);
  fillSelect($("f-provider-check"), PROVIDER_CHECKS, (value) => phrase(PROVIDER_CHECK_NAMES[value]));
  if ($("f-provider-check")) $("f-provider-check").value = st.providerCheck;
  fillSelect($("f-text-writer"), writersOffered(), writerSaid);
  if ($("f-text-writer")) $("f-text-writer").value = st.textWriter;
  for (const [field, id] of Object.entries(FLIPS)) paintFlip(id, st[field] !== false);
  for (const [action, id] of Object.entries(CONFIRM_ROWS)) paintFlip(id, confirmBefore(action));
  const agents = $("t-device-agents");
  if (agents) agents.disabled = st.devicesOn === false;
}

const DEVICE_ROWS = [
  { key: "android", name: "Android", icon: "i-phone" },
  { key: "ios", name: "iOS", icon: "i-phone" }
];

const PLATFORM_NAMES = { android: "Android", ios: "iOS" };

const devicesOn = { stopping: new Set(), trouble: "" };

function bootedRow(one) {
  const key = `${one.platform}:${one.serial}`;
  const stopping = devicesOn.stopping.has(key) || devicesOn.stopping.has("all");
  const where = one.seat ? phrase("In use by the chat {name}", { name: one.seat }) : phrase("No chat is using it");
  const off = phrase("Turn off {name}", { name: one.name });
  return `<li title="${esc(`${one.serial} · ${where}`)}"><span class="dh-ico" aria-hidden="true">${svgIcon("i-phone")}</span><span class="dh-name"><b>${esc(one.name)}</b><span class="dh-sub">${esc(PLATFORM_NAMES[one.platform] || one.platform)}</span></span><button type="button" class="dh-stop" data-act="device-off" data-platform="${esc(one.platform)}" data-serial="${esc(one.serial)}" aria-label="${esc(off)}" title="${esc(off)}"${stopping ? " disabled" : ""}>${lucide("stop")}</button></li>`;
}

function paintDevicesOn(booted) {
  const group = $("devices-on-group");
  const list = $("devices-on");
  if (!group || !list) return;
  group.hidden = !booted.length && !devicesOn.trouble;
  const all = booted.length > 1 ? `<li class="dh-all"><button type="button" class="dh-all-btn" data-act="devices-off-all"${devicesOn.stopping.size ? " disabled" : ""}>${esc(phrase("turn off all"))}</button></li>` : "";
  const trouble = devicesOn.trouble ? `<li class="dh-trouble" role="alert">${esc(devicesOn.trouble)}</li>` : "";
  list.innerHTML = booted.map(bootedRow).join("") + all + trouble;
}

async function turnDevicesOff(asked, key) {
  devicesOn.stopping.add(key);
  devicesOn.trouble = "";
  paintDevicesHere();
  const said = await fetch("/api/device/stop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(asked) })
    .then((r) => r.json())
    .catch(() => ({ error: phrase("no connection") }));
  devicesOn.stopping.delete(key);
  const failed = said.error || (said.stopped || []).find((one) => one.error)?.error || "";
  devicesOn.trouble = failed ? phrase("Could not turn it off: {why}", { why: failed }) : "";
  paintDevicesHere();
}

function devicesOnClick(event) {
  const hit = event.target.closest?.("button[data-act]");
  if (!hit || hit.disabled) return;
  if (hit.dataset.act === "devices-off-all") turnDevicesOff({ all: true }, "all");
  else if (hit.dataset.act === "device-off") turnDevicesOff({ platform: hit.dataset.platform, serial: hit.dataset.serial }, `${hit.dataset.platform}:${hit.dataset.serial}`);
}

async function paintDevicesHere() {
  const list = $("devices-here");
  if (!list) return;
  const perm = $("perm-row");
  if (perm) perm.hidden = !macPermissionsHere();
  const said = await fetch("/api/device/list").then((r) => r.json()).catch(() => null);
  const found = {
    android: said && !said.android ? phrase("SDK found · {n} phones", { n: (said.avds || []).length }) : "",
    ios: said && !said.ios ? phrase("Xcode found · {n} simulators", { n: (said.sims || []).length }) : ""
  };
  const missing = { android: phrase("no Android SDK on this computer"), ios: phrase("no Xcode on this computer") };
  list.innerHTML = DEVICE_ROWS.map((row) => {
    const ready = !!found[row.key];
    const why = ready ? found[row.key] : missing[row.key];
    const state = phrase(ready ? "ready" : "not found");
    return `<li title="${esc(why)}"><span class="dh-ico" aria-hidden="true">${svgIcon(row.icon)}</span><b>${esc(row.name)}</b><span class="dh-state${ready ? " ready" : ""}" role="img" aria-label="${esc(`${state} · ${why}`)}">${svgIcon(ready ? "i-check" : "i-minus")}</span></li>`;
  }).join("");
  paintDevicesOn(said?.booted || []);
}

function repaintPills() {
  for (const e of structPool.values()) if (e.host) paintPills(e);
}

function adoptBehavior(r) {
  const config = r?.config || {};
  const effortWas = st.effortStyle;
  const paceWas = `${st.background}:${st.providerCheck}`;
  st.effortStyle = EFFORT_STYLES.includes(config.effortStyle) ? config.effortStyle : EFFORT_STYLE_DEFAULT;
  st.slashSkills = config.slashSkills !== false;
  st.routing = config.routing !== false;
  st.router = config.router && typeof config.router === "object" ? JSON.parse(JSON.stringify(config.router)) : {};
  if (r?.defaults?.router) st.routerDefaults = r.defaults.router;
  st.devicesOn = config.devices !== false;
  st.deviceAgents = config.deviceAgents !== false;
  st.background = BACKGROUND_MODES.includes(config.background) ? config.background : BACKGROUND_DEFAULT;
  st.providerCheck = PROVIDER_CHECKS.includes(config.providerCheck) ? config.providerCheck : PROVIDER_CHECK_DEFAULT;
  st.textWriter = TEXT_WRITERS.includes(config.textWriter) ? config.textWriter : TEXT_WRITER_DEFAULT;
  adoptConfirm(r);
  if (effortWas !== st.effortStyle) repaintPills();
  if (paceWas !== `${st.background}:${st.providerCheck}`) applyPace();
  paintBehavior();
}

function saveBehavior(patch) {
  return saveConfig(patch).then((r) => { if (r?.config) adoptBehavior(r); return r; }).catch(() => null);
}

function setBehavior(field, value) {
  st[field] = value;
  if (field === "effortStyle") repaintPills();
  if (field === "background" || field === "providerCheck") applyPace();
  paintBehavior();
  return saveBehavior({ [FLIP_KEYS[field] || field]: value });
}

const routerPath = (el, attr) => String(el.dataset[attr] || "").split(".");

function routerOwn(group, leaf) {
  const value = st.router?.[group]?.[leaf];
  return value === undefined || value === null || value === "" ? undefined : value;
}

function routerShown(group, leaf) {
  const own = routerOwn(group, leaf);
  if (own !== undefined) return { value: own, from: "you" };
  const team = st.routerDefaults;
  return { value: team?.[group]?.[leaf] ?? "", from: team?.from?.[group]?.[leaf] === "team" ? "team" : "default" };
}

function fillRouterSelect(el, group, leaf, value) {
  const steer = group === "model" && leaf === "steer";
  const choices = steer ? [...STEER_ROUTER_MODELS] : group === "model" ? [...ROUTER_MODELS] : [...ROUTER_EFFORTS];
  if (value && !choices.includes(value)) choices.push(value);
  const names = (one) => (steer ? phrase(STEER_ROUTER_MODEL_NAMES[one] || one) : group === "model" ? phrase(ROUTER_MODEL_NAMES[one] || one) : one);
  fillSelect(el, choices, names);
  el.value = value;
}

function paintRouter() {
  const off = st.routing === false;
  const steerModel = String(routerShown("model", "steer").value || "").trim().toLowerCase();
  setSmartSteerOn(!off && steerModel !== "off");
  for (const box of document.querySelectorAll("#help .rt-group")) box.classList.toggle("off", off);
  for (const el of document.querySelectorAll("#help [data-router]")) {
    const [group, leaf] = routerPath(el, "router");
    const shown = routerShown(group, leaf);
    el.disabled = off;
    if (el !== document.activeElement) {
      if (group === "certainty") el.value = shown.value === "" ? "" : String(shown.value);
      else fillRouterSelect(el, group, leaf, String(shown.value || ""));
    }
    const row = el.closest(".set-row");
    const chip = row?.querySelector("[data-router-from]");
    if (chip) {
      chip.className = `rt-from rt-${shown.from}`;
      chip.textContent = phrase(ROUTER_FROM[shown.from]);
    }
    const reset = row?.querySelector("[data-router-reset]");
    if (reset) {
      if (!reset.innerHTML) reset.innerHTML = svgIcon("i-reload");
      reset.hidden = shown.from !== "you" || off;
      reset.title = phrase("back to the team's value or the default");
      reset.setAttribute("aria-label", phrase("back to the team's value or the default"));
    }
  }
}

function saveRouter(group, leaf, value) {
  const next = JSON.parse(JSON.stringify(st.router || {}));
  const leaves = { ...(next[group] || {}) };
  if (value === undefined) delete leaves[leaf];
  else leaves[leaf] = value;
  if (Object.keys(leaves).length) next[group] = leaves;
  else delete next[group];
  st.router = next;
  paintRouter();
  return saveBehavior({ router: next });
}

function setRouter(el) {
  const [group, leaf] = routerPath(el, "router");
  if (group !== "certainty") return saveRouter(group, leaf, el.value || undefined);
  const n = Number(String(el.value).trim());
  if (!Number.isInteger(n) || n < CERTAINTY_RANGE[0] || n > CERTAINTY_RANGE[1]) {
    const shown = routerShown(group, leaf).value;
    el.value = shown === "" ? "" : String(shown);
    paintRouter();
    return null;
  }
  return saveRouter(group, leaf, n);
}

function resetRouter(button) {
  const [group, leaf] = routerPath(button, "routerReset");
  return saveRouter(group, leaf, undefined);
}

function setConfirm(action, on) {
  if (!CONFIRM_ACTIONS.includes(action)) return null;
  st.confirm = { ...st.confirm, [action]: on };
  paintBehavior();
  return saveBehavior({ confirm: { ...st.confirm } });
}

function stepSegment(host, event, pick) {
  const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: "first", End: "last" };
  if (!(event.key in keys)) return;
  const buttons = [...host.querySelectorAll("button[data-value]")];
  const at = buttons.findIndex((one) => one.getAttribute("aria-checked") === "true");
  const step = keys[event.key];
  const next = step === "first" ? 0 : step === "last" ? buttons.length - 1 : (at + step + buttons.length) % buttons.length;
  event.preventDefault();
  pick(buttons[next].dataset.value);
  host.querySelector(`button[data-value="${CSS.escape(buttons[next].dataset.value)}"]`)?.focus();
}

function wireSegments(id, field) {
  const host = $(id);
  if (!host) return;
  host.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (button) setBehavior(field, button.dataset.value);
  });
  host.addEventListener("keydown", (event) => stepSegment(host, event, (value) => setBehavior(field, value)));
}

function wireBehavior() {
  wireSegments("f-effort-style", "effortStyle");
  wireSegments("f-background", "background");
  $("f-provider-check")?.addEventListener("change", (event) => setBehavior("providerCheck", event.target.value));
  $("f-text-writer")?.addEventListener("change", (event) => setBehavior("textWriter", event.target.value));
  for (const [field, id] of Object.entries(FLIPS)) $(id)?.addEventListener("click", () => setBehavior(field, st[field] === false));
  document.addEventListener("change", (event) => {
    const el = event.target?.closest?.("[data-router]");
    if (el) setRouter(el);
  });
  document.addEventListener("click", (event) => {
    const button = event.target?.closest?.("[data-router-reset]");
    if (button) resetRouter(button);
  });
  for (const [action, id] of Object.entries(CONFIRM_ROWS)) $(id)?.addEventListener("click", () => setConfirm(action, !confirmBefore(action)));
  document.addEventListener("hive:providers", paintBehavior);
  document.addEventListener("hive:pref-pane", (event) => { if (event.detail === "devices") paintDevicesHere(); });
  $("perm-open")?.addEventListener("click", () => openMacPermissions());
  $("devices-on")?.addEventListener("click", devicesOnClick);
  applyPace();
  watchBattery();
  paintBehavior();
}

solidMounts.push(() => wireBehavior());

export { paintDevicesHere, BACKGROUND_NAMES, BACKGROUND_SAYS, CONFIRM_ROWS, EFFORT_STYLE_NAMES, PROVIDER_CHECK_NAMES, adoptBehavior, applyPace, paintBehavior, resetRouter, setBehavior, setConfirm, setRouter };
