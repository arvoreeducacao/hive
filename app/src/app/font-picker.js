import { $, apiGet, esc, phrase, svgIcon, wearFont } from "./core.js";
import { foldText, paintSettingResets } from "./settings-cards.js";

const FIELDS = {
  "f-sans": { kind: "sans", rest: "Default" },
  "f-mono": { kind: "mono", rest: "Default" },
  "f-font-prompt": { kind: "sans", rest: "Same as the interface" },
  "f-font-code": { kind: "mono", rest: "Same as the code and terminal font" },
  "f-font-terminal": { kind: "mono", rest: "Same as the code and terminal font" }
};

const HIVE_FONTS = [
  { name: "Figtree", fixed: false },
  { name: "Inter", fixed: false },
  { name: "Geist", fixed: false },
  { name: "DM Sans", fixed: false },
  { name: "Geist Mono", fixed: true },
  { name: "Hack", fixed: true }
];

const FRESH_MS = 60000;
const PROBES = 6;
const PROOF = "Hive 0123 agfRQ";
const PLAIN_NAME = /^[a-z_][\w-]*(?: [a-z_][\w-]*)*$/i;
const EDGE = 8;
const GAP = 4;
const WIDE = 280;
const TALL = 340;
const LOW = 220;

let computer = [];
let readAt = 0;
let reading = false;
let lost = false;
let held = null;
let spot = null;

const quoted = (name) => (PLAIN_NAME.test(name) ? name : `"${name.replace(/["\\]/g, "")}"`);

const familyOf = (stack) => String(stack || "").split(",")[0].trim().replace(/^["']|["']$/g, "").trim();

const sameName = (one, other) => foldText(one) === foldText(other);

const fits = (field) => (font) => field.kind !== "mono" || font.fixed;

const box = document.createElement("div");
box.className = "font-list";
box.dataset.noT = "";
box.hidden = true;
box.innerHTML = '<div class="fl-rows" id="font-list" role="listbox"></div><p class="fl-note" role="status" hidden></p>';

const rows = box.querySelector(".fl-rows");
const note = box.querySelector(".fl-note");

function drawnHere() {
  const pen = document.createElement("canvas").getContext?.("2d");
  if (!pen?.measureText) return () => true;
  const wide = (stack) => {
    pen.font = `40px ${stack}`;
    return pen.measureText(PROOF).width;
  };
  const plain = ["monospace", "serif"].map((tail) => [tail, wide(tail)]);
  return (name) => plain.some(([tail, was]) => wide(`${quoted(name)}, ${tail}`) !== was);
}

function ofThisScreen(fonts) {
  const drawn = drawnHere();
  return fonts.slice(0, PROBES).some((font) => drawn(font.name)) ? fonts : fonts.filter((font) => drawn(font.name));
}

async function readFonts() {
  if (reading || (readAt && Date.now() - readAt < FRESH_MS)) return;
  reading = true;
  try {
    const said = await apiGet("/api/fonts");
    if (!Array.isArray(said?.fonts)) throw new Error("no list of fonts");
    computer = ofThisScreen(said.fonts);
    readAt = Date.now();
    lost = false;
  } catch {
    lost = true;
  }
  reading = false;
  if (spot) paintList();
}

function groupsFor({ field, value, query }) {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const hit = (font) => words.every((word) => foldText(font.name).includes(word));
  const own = HIVE_FONTS.filter(fits(field));
  const here = computer.filter((font) => fits(field)(font) && !HIVE_FONTS.some((one) => sameName(one.name, font.name)));
  const worn = familyOf(value);
  const kept = worn && ![...own, ...here].some((font) => sameName(font.name, worn)) ? [{ name: worn, value }] : [];
  const pick = (font) => ({ name: font.name, value: quoted(font.name) });
  return [
    { says: "", options: [{ name: phrase(field.rest), value: "" }, ...kept].filter(hit) },
    { says: phrase("With the Hive"), options: own.filter(hit).map(pick) },
    { says: phrase("On this computer"), options: here.filter(hit).map(pick) }
  ].filter((group) => group.options.length);
}

function chosen(option) {
  const worn = familyOf(spot.value);
  return option.value ? sameName(familyOf(option.value), worn) : !worn;
}

function optionHtml(option, at) {
  const face = option.value ? ` style="font-family: ${esc(option.value)}, var(--sans)"` : "";
  const on = chosen(option);
  return `<div class="fl-one" role="option" id="font-opt-${at}" data-at="${at}" aria-selected="${on}"><span class="fl-name"${face}>${esc(option.name)}</span>${on ? svgIcon("i-check") : ""}</div>`;
}

function noteSays() {
  if (!computer.length && reading) return phrase("Reading the fonts of this computer…");
  if (!computer.length && lost) return phrase("Could not read the fonts of this computer.");
  if (spot.options.length) return "";
  return phrase(spot.field.kind === "mono" ? "No font with this name where every letter has the same width." : "No font with this name.");
}

function paintList() {
  const was = spot.options[spot.at]?.value;
  const groups = groupsFor(spot);
  spot.options = groups.flatMap((group) => group.options);
  let at = 0;
  rows.innerHTML = groups.map((group, i) => {
    const inside = group.options.map((option) => optionHtml(option, at++)).join("");
    return group.says ? `<div role="group" aria-labelledby="font-group-${i}"><div class="fl-head" id="font-group-${i}">${esc(group.says)}</div>${inside}</div>` : inside;
  }).join("");
  const says = noteSays();
  note.textContent = says;
  note.hidden = !says;
  const again = spot.moved ? spot.options.findIndex((option) => option.value === was) : -1;
  if (again >= 0) reach(again);
  else if (held?.typed) reach(spot.options.length ? 0 : -1);
  else reach(Math.max(0, spot.options.findIndex(chosen)));
}

function reach(at) {
  rows.querySelector(".fl-one.at")?.classList.remove("at");
  spot.at = at;
  const row = at < 0 ? null : rows.querySelector(`[data-at="${at}"]`);
  if (!row) return void spot.input.removeAttribute("aria-activedescendant");
  row.classList.add("at");
  spot.input.setAttribute("aria-activedescendant", row.id);
  row.scrollIntoView?.({ block: "nearest" });
}

function place() {
  if (!spot) return;
  const at = spot.input.getBoundingClientRect();
  const view = $("pref-body").getBoundingClientRect();
  if (view.height && (at.bottom < view.top || at.top > view.bottom)) return closeList();
  const wide = Math.max(WIDE, Math.round(at.width));
  const below = window.innerHeight - at.bottom - GAP - EDGE;
  const above = at.top - GAP - EDGE;
  const up = below < LOW && above > below;
  Object.assign(box.style, {
    left: `${Math.max(EDGE, Math.round(Math.min(at.right - wide, window.innerWidth - wide - EDGE)))}px`,
    width: `${Math.min(wide, window.innerWidth - EDGE * 2)}px`,
    maxHeight: `${Math.max(120, Math.min(TALL, up ? above : below))}px`,
    top: up ? "auto" : `${Math.round(at.bottom + GAP)}px`,
    bottom: up ? `${Math.round(window.innerHeight - at.top + GAP)}px` : "auto"
  });
}

function openList(query = "") {
  if (!held) return;
  const { input, value } = held;
  if (!spot) {
    spot = { input, field: FIELDS[input.id], value, query, options: [], at: -1, moved: false };
    rows.setAttribute("aria-label", input.labels?.[0]?.textContent.trim() || phrase("Fonts and size"));
    input.setAttribute("aria-expanded", "true");
    box.hidden = false;
    if (typeof box.showPopover === "function") {
      box.popover = "manual";
      box.showPopover();
    }
    readFonts();
  }
  Object.assign(spot, { query, moved: false });
  place();
  paintList();
}

function closeList() {
  if (!spot) return;
  spot.input.setAttribute("aria-expanded", "false");
  spot.input.removeAttribute("aria-activedescendant");
  spot = null;
  if (typeof box.hidePopover === "function" && box.matches(":popover-open")) box.hidePopover();
  box.hidden = true;
  rows.replaceChildren();
}

const dress = (input) => wearFont(input, FIELDS[input.id].kind);

function restore() {
  closeList();
  if (!held) return;
  held.input.value = held.value;
  held.typed = false;
  dress(held.input);
  paintSettingResets();
}

function settled(text, field) {
  const said = text.trim().replace(/,\s*$/, "");
  if (!said || said === held.value || said.includes(",") || !computer.length) return said;
  const same = [...HIVE_FONTS, ...computer].filter(fits(field)).find((font) => sameName(font.name, familyOf(said)));
  return same ? quoted(same.name) : null;
}

function wear(value) {
  const { input } = held;
  const same = value === held.value;
  held = { input, value, typed: false };
  input.value = value;
  dress(input);
  closeList();
  if (!same) input.dispatchEvent(new Event("change", { bubbles: true }));
  else paintSettingResets();
}

function step(by) {
  if (!spot) return openList();
  const many = spot.options.length;
  if (!many) return;
  spot.moved = true;
  reach((Math.max(0, spot.at) + by + many) % many);
}

function jump(at) {
  spot.moved = true;
  reach(spot.options.length ? at : -1);
}

function takeTyped() {
  const option = spot?.options[spot.at];
  if (option) return wear(option.value);
  const said = settled(held.input.value, FIELDS[held.input.id]);
  if (said !== null) wear(said);
}

const KEYS = {
  ArrowDown: () => step(1),
  ArrowUp: () => step(-1),
  Home: () => jump(0),
  End: () => jump(spot.options.length - 1),
  Enter: () => (spot ? takeTyped() : openList()),
  Escape: restore
};

const plainKey = (event) => !(event.isComposing || event.metaKey || event.ctrlKey || event.shiftKey);

function actFor(event) {
  if (!plainKey(event) || !Object.hasOwn(KEYS, event.key)) return null;
  if (event.altKey && !["ArrowDown", "ArrowUp"].includes(event.key)) return null;
  if (["Home", "End"].includes(event.key) && !spot) return null;
  if (event.key === "Escape" && !spot && !held?.typed) return null;
  return KEYS[event.key];
}

const fontFieldTakes = (event) => !!held && held.input === event.target && actFor(event) !== null;

function onKey(event) {
  if (event.key === "Tab" && plainKey(event) && spot?.moved) return takeTyped();
  const act = actFor(event);
  if (!act) return;
  event.preventDefault();
  event.stopPropagation();
  act();
}

function onInput(event) {
  if (held?.input !== event.target) return;
  held.typed = true;
  held.input.style.fontFamily = "";
  openList(held.input.value);
}

function onChange(event) {
  if (!held?.typed || event.target !== held.input) return;
  const said = settled(held.input.value, FIELDS[held.input.id]);
  if (said === null) {
    event.stopPropagation();
    return restore();
  }
  held = { input: held.input, value: said, typed: false };
  held.input.value = said;
  dress(held.input);
}

for (const id of Object.keys(FIELDS)) {
  const input = $(id);
  if (!input) continue;
  for (const [name, value] of Object.entries({ role: "combobox", "aria-autocomplete": "list", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": "font-list" })) input.setAttribute(name, value);
  input.addEventListener("focus", () => { held = { input, value: input.value, typed: false }; });
  input.addEventListener("blur", () => {
    if (held?.typed) restore();
    closeList();
    held = null;
  });
  input.addEventListener("click", () => {
    if (held?.typed) return;
    if (spot) return closeList();
    openList();
    input.select?.();
  });
  input.addEventListener("keydown", onKey);
  input.addEventListener("input", onInput);
}

$("help")?.append(box);
$("help")?.addEventListener("change", onChange, true);
box.addEventListener("mousedown", (event) => event.preventDefault());
box.addEventListener("click", (event) => {
  const row = event.target.closest("[data-at]");
  if (row && spot) wear(spot.options[Number(row.dataset.at)].value);
});
$("pref-body")?.addEventListener("scroll", place, { passive: true });
window.addEventListener("resize", place);

export { HIVE_FONTS, familyOf, fontFieldTakes, quoted };
