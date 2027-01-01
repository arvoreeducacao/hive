import { admitAttachments, formatAttachmentSize } from "./drops.mjs";
import { phrase, speak } from "./i18n.mjs";
import { prepareImage } from "./image-fit.mjs";

const hive = window.hiveQuickField;
const root = document.documentElement;
const quick = document.getElementById("quick");
const one = (at) => quick.querySelector(at);
const box = one("textarea");
const wrong = one(".wrong");
const attached = one(".attached");
const picker = one(".picker");
const light = one(".light");

const REST = 0.2;
const COOLS_AFTER = 700;
const SHOWN_FOR = 900;
const COMES = [{ opacity: 0, transform: "translateY(14px) scale(.95)", filter: "blur(8px)" }, { opacity: 1, transform: "translateY(-2px) scale(1.004)", filter: "blur(0)", offset: 0.62 }, { opacity: 1, transform: "none", filter: "blur(0)" }];
const GOES = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(6px) scale(.97)" }];
const FLIES = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-26px) scale(.98)" }];
const FADES = { in: [{ opacity: 0 }, { opacity: 1 }], out: [{ opacity: 1 }, { opacity: 0 }] };
const FACE_VARS = ["--bg", "--txt", "--txt-2", "--txt-3", "--sans", "--k-motion", "--k-spark-a", "--k-spark-b", "--k-spark-c"];
const FILE_ART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>';

const HAS_A_COVER = /^(video\/|application\/pdf$)/;

const files = [];
let face = {};
let moving = null;
let cooling = 0;
let busy = false;
let going = false;
let visit = 0;

const still = matchMedia("(prefers-reduced-motion: reduce)");
const calm = () => still.matches || !!face.calm;
const waiting = () => files.some((file) => file.state === "going");
const hasContent = () => !!box.value.trim() || files.some((file) => file.state !== "failed");

function move(frames, options) {
  moving?.cancel();
  moving = quick.animate(frames, { fill: "forwards", ...options });
  return moving.finished.then(() => true, () => false);
}

function motion() {
  const said = Number.parseFloat(face.vars?.["--k-motion"]);
  return Number.isFinite(said) ? said : 1;
}

function glow(level) {
  if (calm() || !motion()) return;
  light.style.setProperty("--lv", String(level));
  quick.classList.add("hot");
  clearTimeout(cooling);
  cooling = setTimeout(() => {
    light.style.setProperty("--lv", String(REST));
    quick.classList.remove("hot");
  }, COOLS_AFTER);
}

function say(text) {
  wrong.textContent = text || "";
  wrong.hidden = !text;
}

function paint() {
  quick.classList.toggle("ready", hasContent());
  quick.classList.toggle("busy", busy);
  for (const at of [".send", ".behind"]) one(at).disabled = busy || !hasContent();
  attached.hidden = !files.length;
}

function wearWords() {
  const written = (at, text) => {
    const el = one(at);
    el.title = text;
    el.setAttribute("aria-label", text);
  };
  root.lang = face.language || "en";
  quick.setAttribute("aria-label", phrase("New chat"));
  box.placeholder = phrase("What are we going to do?");
  box.setAttribute("aria-label", phrase("New chat"));
  written(".clip", phrase("Attach files"));
  written(".behind", phrase("start it in the background ({key})", { key: "⌥⌘↵" }));
  written(".send", phrase("open the chat (enter)"));
  one(".done span").textContent = phrase("Started in the background");
}

function wearModel(model) {
  const line = one(".model");
  line.hidden = !model;
  if (!model) return;
  const art = line.querySelector("svg");
  art.toggleAttribute("hidden", !model.art);
  if (model.art) {
    art.setAttribute("viewBox", model.box || "0 0 16 16");
    art.innerHTML = model.art;
  }
  line.querySelector("b").textContent = model.name || "";
  line.querySelector("i").textContent = model.effort || "";
}

function wearFace(said) {
  face = said || {};
  speak(face.language);
  for (const name of FACE_VARS) {
    if (face.vars?.[name]) root.style.setProperty(name, face.vars[name]);
    else root.style.removeProperty(name);
  }
  root.dataset.tone = face.tone === "light" ? "light" : "dark";
  root.classList.toggle("calm", calm());
  wearWords();
  wearModel(face.model);
  for (const file of files) paintFile(file);
}

function saysOf(file) {
  if (file.state === "failed") return file.wrong;
  if (file.state === "going") return phrase("Preparing");
  return formatAttachmentSize(file.size);
}

function paintFile(file) {
  file.chip.className = `file${file.state === "failed" ? " failed" : ""}`;
  file.chip.title = file.state === "failed" ? file.wrong : file.name;
  file.chip.querySelector("b").textContent = file.name;
  file.chip.querySelector("small").textContent = saysOf(file);
  const off = file.chip.querySelector(".off");
  off.title = phrase("Remove {name}", { name: file.name });
  off.setAttribute("aria-label", off.title);
}

function show(chip, src) {
  const shot = document.createElement("img");
  shot.alt = "";
  shot.addEventListener("error", () => shot.remove());
  shot.src = src;
  chip.querySelector(".face").append(shot);
}

function chipOf(file) {
  const chip = document.createElement("div");
  chip.innerHTML = `<span class="face">${FILE_ART}</span><span class="says"><b></b><small></small></span><button type="button" class="off">×</button>`;
  if (file.kind === "image") {
    file.seen = URL.createObjectURL(file.blob);
    show(chip, file.seen);
  }
  chip.querySelector(".off").addEventListener("click", () => drop(file));
  chip.querySelector(".says").addEventListener("click", () => { if (file.state === "failed") land(file); });
  return chip;
}

function drop(file) {
  const at = files.indexOf(file);
  if (at < 0) return;
  files.splice(at, 1);
  file.chip.remove();
  if (file.seen) URL.revokeObjectURL(file.seen);
  paint();
  box.focus();
}

function fail(file, text) {
  file.state = "failed";
  file.wrong = text;
}

async function carry(file) {
  let made = { blob: file.blob, name: file.name };
  if (file.kind === "image") {
    made = await prepareImage(file.blob);
    if (made.error === "too-large") return fail(file, phrase("'{name}' is too large to attach, even after compression.", { name: file.name }));
    if (made.error) return fail(file, phrase("'{name}' could not be read as an image.", { name: file.name }));
  }
  const query = new URLSearchParams({ name: "", where: file.kind !== "image" && face.where === "cloud" ? "cloud" : "local", file: made.convert ? made.sourceName || made.name : made.name, ...(made.convert ? { convert: "jpeg" } : {}) });
  const said = await fetch(`/api/attachment?${query}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: made.blob }).then((answer) => answer.json()).catch(() => null);
  if (!said?.ok) return fail(file, said?.error ? phrase(said.error) : phrase("the file did not land"));
  Object.assign(file, { state: "here", path: said.path, name: said.name && made.convert ? said.name : made.name || file.name, size: Number(said.size) || made.blob.size, type: made.blob.type || file.type });
  if (HAS_A_COVER.test(file.type) && query.get("where") === "local") show(file.chip, `/api/media/poster?${new URLSearchParams({ path: file.path, where: "local", name: "" })}`);
  return undefined;
}

async function land(file) {
  file.state = "going";
  paintFile(file);
  paint();
  await carry(file);
  paintFile(file);
  paint();
}

function take(list) {
  const { accepted, refused } = admitAttachments(list, { held: files.length, heldImageBytes: files.filter((file) => file.kind === "image").reduce((sum, file) => sum + file.size, 0) });
  say(refused.join(" "));
  const fresh = accepted.map(({ file, kind }) => ({ blob: file, kind, name: String(file.name || "file"), size: file.size, type: file.type || "", state: "going", path: "" }));
  for (const file of fresh) {
    file.chip = chipOf(file);
    files.push(file);
    attached.append(file.chip);
  }
  for (const file of fresh) file.landed = land(file);
  attached.scrollTop = attached.scrollHeight;
  if (fresh.length) glow(0.9);
}

function wipe() {
  box.value = "";
  for (const file of [...files]) drop(file);
  say("");
  paint();
}

function enter(which) {
  visit = which;
  going = false;
  quick.classList.remove("started");
  quick.classList.add("here");
  box.focus();
  box.select();
  paint();
  if (calm()) return void move(FADES.in, { duration: 120, easing: "ease-out" });
  move(COMES, { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" });
  if (!motion()) return;
  light.style.setProperty("--lv", ".9");
  light.animate([{ opacity: 0 }, { opacity: 0.8 * motion(), offset: 0.35 }, { opacity: 0 }], { duration: 1100, easing: "ease-out" }).finished.then(() => { if (!quick.classList.contains("hot")) light.style.setProperty("--lv", String(REST)); }, () => {});
}

async function leave(frames = GOES, duration = 150) {
  if (going) return;
  going = true;
  const from = visit;
  const left = await move(calm() ? FADES.out : frames, { duration: calm() ? 100 : duration, easing: "cubic-bezier(.4, 0, 1, 1)" });
  if (!left || !going) return;
  quick.classList.remove("here", "started");
  hive.gone(from);
}

async function send(behind) {
  if (busy || !hasContent()) return;
  busy = true;
  say("");
  paint();
  if (waiting()) await Promise.all(files.map((file) => file.landed));
  const kept = files.filter((file) => file.state === "here");
  if (kept.length < files.length) {
    busy = false;
    return void paint();
  }
  const asked = hive.send({ text: box.value, behind, files: kept.map(({ path, name, size, type, kind }) => ({ path, name, size, type, kind })) });
  if (!behind) leave(FLIES, 220);
  else glow(1.1);
  const said = await asked.catch(() => null);
  busy = false;
  if (said?.ok) {
    wipe();
    if (behind && !going) {
      quick.classList.add("started");
      setTimeout(() => leave(), SHOWN_FOR);
    }
    return;
  }
  if (said?.kept) wipe();
  else say(said?.error || phrase("The Hive did not answer. Your text is still here."));
  paint();
}

function strict() {
  return face.sendWith === "mod-enter" || (face.sendWith === "mod-enter-multiline" && /[\r\n]/.test(box.value));
}

function pressed(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Escape") {
    event.preventDefault();
    return void hive.leave();
  }
  if (event.key !== "Enter" || event.shiftKey || event.ctrlKey) return;
  if (event.altKey && !event.metaKey) return;
  if (!event.metaKey && strict()) return;
  event.preventDefault();
  if (!event.repeat) send(event.altKey);
}

function pasted(event) {
  const list = [...(event.clipboardData?.files || [])];
  if (!list.length) return;
  event.preventDefault();
  take(list);
}

document.addEventListener("keydown", pressed);
document.addEventListener("paste", pasted);
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => {
  event.preventDefault();
  if (event.dataTransfer?.files.length) take([...event.dataTransfer.files]);
});
document.addEventListener("pointerdown", (event) => {
  if (!quick.contains(event.target)) return void hive.leave();
  if (event.target !== box) event.preventDefault();
});
box.addEventListener("input", () => {
  say("");
  paint();
  glow((0.5 + Math.random() * 0.6).toFixed(2));
});
quick.addEventListener("submit", (event) => {
  event.preventDefault();
  send(false);
});
one(".behind").addEventListener("click", () => send(true));
one(".clip").addEventListener("click", () => {
  hive.picking(true);
  picker.click();
});
for (const name of ["change", "cancel"]) picker.addEventListener(name, () => {
  if (name === "change") take([...picker.files]);
  picker.value = "";
  hive.picking(false);
  box.focus();
});

wearFace(null);
paint();
hive.hear({ face: wearFace, enter, leave: () => leave() });
document.fonts.load("16px Figtree").finally(() => hive.ready());
