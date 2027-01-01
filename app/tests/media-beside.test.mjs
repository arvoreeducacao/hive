import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, state, views } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), blob: async () => new Blob(["%PDF-1.4"], { type: "application/pdf" }) });
const realFetch = globalThis.fetch;
globalThis.fetch = () => Promise.resolve(answered({ sessions: [], ok: true, size: 20480, turns: [] }));
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });
globalThis.IntersectionObserver = undefined;

const PICTURE = "/hub/shots/demo/one.png";
const VIDEO = "/hub/.hive/assets/files/tour.mov";
const PDF = "/hub/.hive/assets/files/report.pdf";
localStorage.setItem("hive.media.beside", JSON.stringify({ kept: { items: [{ path: PICTURE, name: "one.png", where: "local" }, { path: PDF, name: "report.pdf", where: "local" }], at: 1 } }));

await views();
const st = await state();
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
await app("chat-bar");
const { renderMarkdown } = await import("../assets/markdown.mjs");
const { cardHtml, wireMedia } = await app("media-card");
const { mediaItem } = await app("media-face");
const { openShotFrom } = await app("picture-preview");
const { openMedia } = await app("media-open");
const { closeAttachmentPreview, previewOpen } = await app("attachment-preview");
await app("media-beside");

const seat = (name) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: "Panel", agent: "claude", cwd: `/tmp/${name}`, trees: [] });

function lay(name = "demo") {
  st.LIMIT = 4;
  st.data = { sessions: [seat("demo"), seat("kept")], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: ["demo", "kept"] }];
  st.block = 0;
  st.focus = 0;
  st.open = name;
  st.seatsKnown = true;
  st.prs = [];
  render();
}

const settle = async () => {
  for (let hop = 0; hop < 6; hop++) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let hop = 0; hop < 4; hop++) await new Promise((done) => setTimeout(done, 5));
};

const pane = (name = "demo") => document.querySelector(`.art.sp[data-name="${name}"] .sp-pane[data-surface="media"]`);
const named = (name) => pane(name)?.querySelector(".cp-pv-name")?.textContent;

function message(...paths) {
  const said = document.createElement("div");
  said.className = "sv-user";
  said.innerHTML = paths.map((path) => cardHtml(mediaItem(path, { seat: "demo" }))).join("");
  document.body.append(said);
  wireMedia({ name: "demo", where: "local" }, said);
  return [...said.children];
}

beforeEach(() => {
  document.body.classList.add("look-cell");
  localStorage.setItem("hive.media.beside", localStorage.getItem("hive.media.beside") || "{}");
  lay();
});

test("a click opens the file in a tab beside the chat, with the others of the same message one step away", async () => {
  const [picture, video] = message(PICTURE, VIDEO, PDF);
  video.click();
  await settle();
  assert.equal(panel.kindedTabOn("demo", "media", "view"), true);
  assert.equal(named(), "tour.mov");
  const played = pane().querySelector("video");
  assert.equal(played.hasAttribute("autoplay"), true);
  assert.match(played.getAttribute("src"), /^\/api\/attachment\?path=/);
  assert.equal(pane().querySelector(".mb-at").textContent, "2/3");
  assert.equal(pane().querySelector(".mb-said").textContent, "tour.mov is open beside the chat");
  pane().querySelector('[data-act="next"]').click();
  await settle();
  assert.equal(named(), "report.pdf");
  assert.equal(document.activeElement, pane().querySelector('[data-act="next"]'), "the step keeps the keyboard where it was");
  picture.click();
  await settle();
  assert.equal(named(), "one.png");
  assert.equal(document.querySelectorAll('.art.sp[data-name="demo"] .sp-tab[data-tab^="media"]').length, 1, "one tab for the files, not one for each");
});

test("a message that kept its number of files but changed them opens with the ones it has now", async () => {
  const [first] = message(VIDEO, PICTURE);
  first.click();
  await settle();
  const [again] = message(VIDEO, PDF);
  again.click();
  await settle();
  pane().querySelector('[data-act="next"]').click();
  await settle();
  assert.equal(named(), "report.pdf");
});

test("the arrows walk the files, wrap at the ends, and leave the ones of a video alone", async () => {
  const [picture] = message(PICTURE, VIDEO);
  picture.click();
  await settle();
  const arrow = (key, target) => {
    target.focus();
    const ev = new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  assert.equal(arrow("ArrowLeft", pane().querySelector('[data-act="prev"]')), true);
  await settle();
  assert.equal(named(), "tour.mov");
  const played = pane().querySelector("video");
  played.tabIndex = 0;
  const heard = [];
  played.addEventListener("keydown", (ev) => heard.push(ev.key));
  assert.equal(arrow("ArrowRight", played), false);
  assert.deepEqual(heard, ["ArrowRight"], "the video gets its own keys");
  assert.equal(named(), "tour.mov");
});

test("Enter on a file reached by the keyboard opens it, and does not go to the message field", () => {
  const [picture] = message(PICTURE);
  const taken = (mods = {}) => {
    const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true, ...mods });
    picture.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  picture.focus();
  assert.equal(taken(), false, "the browser turns it into a click");
  const plain = document.createElement("button");
  document.body.append(plain);
  plain.focus();
  const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
  plain.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true, "any other place still goes to the field");
});

test("the pictures shown inside an answer open beside the chat, one step from each other", async () => {
  const said = document.createElement("div");
  said.className = "sv-msg md";
  said.innerHTML = renderMarkdown(`![first](${PICTURE})\n\nThen:\n\n![second](/hub/shots/demo/two.png)`);
  document.body.append(said);
  wireMedia({ name: "demo", where: "local" }, said);
  const [first, second] = said.querySelectorAll("button.ms-open");
  second.click();
  await settle();
  assert.equal(named(), "two.png");
  assert.equal(pane().querySelector(".mb-at").textContent, "2/2");
  first.focus();
  const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
  first.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, false, "Enter stays with the picture");
});

test("a picture grows to its real size and back, by the button or by itself", async () => {
  message(PICTURE)[0].click();
  await settle();
  const stage = () => pane().querySelector(".cp-pv-media.picture");
  stage().querySelector("img").click();
  assert.equal(stage().classList.contains("full"), true);
  assert.equal(pane().querySelector('[data-act="zoom"]').getAttribute("aria-pressed"), "true");
  pane().querySelector('[data-act="zoom"]').click();
  assert.equal(stage().classList.contains("full"), false);
});

test("a picture taller than the panel scrolls, by the wheel and by the keyboard", async () => {
  message(PICTURE, VIDEO)[0].click();
  await settle();
  const stage = pane().querySelector(".cp-pv-media.picture");
  const picture = stage.querySelector("img");
  assert.equal(stage.tabIndex, 0);
  assert.equal(stage.getAttribute("role"), "group");
  assert.equal(stage.getAttribute("aria-label"), "one.png");
  const sheet = readFileSync(new URL("../assets/media-cards.css", import.meta.url), "utf8");
  assert.match(sheet, /\.beside \.cp-pv-media\.picture \{[^}]*overflow: auto/);
  assert.match(sheet, /\.picture:not\(\.full, \.whole\) > img \{[^}]*height: auto/);
  Object.defineProperty(picture, "naturalWidth", { value: 1179 });
  Object.defineProperty(picture, "naturalHeight", { value: 2556 });
  picture.dispatchEvent(new Event("load"));
  assert.equal(stage.classList.contains("whole"), true, "a phone screen fits the panel");
  picture.click();
  const ev = new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true, cancelable: true });
  stage.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, false, "in its real size the arrows walk the picture, not the files");
  assert.equal(named(), "one.png");
});

test("the real size opens at the point of the click", async () => {
  message(PICTURE)[0].click();
  await settle();
  const stage = pane().querySelector(".cp-pv-media.picture");
  const picture = stage.querySelector("img");
  picture.getBoundingClientRect = () => (stage.classList.contains("full")
    ? { left: 0, top: 0, width: 2000, height: 4000 }
    : { left: 0, top: 0, width: 500, height: 1000 });
  picture.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 250, clientY: 750 }));
  assert.equal(stage.scrollLeft, 750);
  assert.equal(stage.scrollTop, 2250);
});

test("a picture of the conversation opens there too, and one already in the panel does not open on itself", async () => {
  const picture = document.createElement("img");
  picture.dataset.path = PICTURE;
  document.body.append(picture);
  assert.equal(openShotFrom(picture, PICTURE, "local", "demo"), true);
  await settle();
  assert.equal(named(), "one.png");
});

test("the file that was open is there again after a reload", async () => {
  lay("kept");
  panel.openKindedTab("kept", "media", "view");
  await settle();
  assert.equal(named("kept"), "report.pdf");
  assert.equal(pane("kept").querySelector(".mb-at").textContent, "2/2");
  assert.equal(pane("kept").querySelector(".mb-said").textContent, "", "coming back by itself is not announced");
});

test("with no chat to sit beside, the file opens over the page", async () => {
  openMedia(document.body, { ...mediaItem("", { name: "tour.mov" }), blob: new Blob(["x"], { type: "video/quicktime" }), remove() {} });
  await settle();
  assert.equal(previewOpen(), true);
  assert.equal(document.querySelector(".cp-preview-scrim .cp-pv-name").textContent, "tour.mov");
  assert.ok(document.querySelector('.cp-preview-scrim [data-act="remove"]'));
  closeAttachmentPreview();
});
