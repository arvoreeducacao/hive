import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, until } from "./dom.mjs";

const realFetch = globalThis.fetch;
globalThis.fetch = (url) => {
  const said = String(url);
  if (said.includes("tour")) return new Promise(() => {});
  if (!said.startsWith("/api/media/facts?")) return Promise.resolve({ ok: true, status: 200, json: async () => ({}), blob: async () => new Blob([]) });
  const path = new URLSearchParams(said.split("?")[1]).get("path");
  if (path.includes("missing")) return Promise.resolve({ ok: false, status: 404, json: async () => ({ error: "gone" }) });
  return Promise.resolve({ ok: true, status: 200, json: async () => ({ size: 20480 }) });
};
after(() => { globalThis.fetch = realFetch; });
globalThis.IntersectionObserver = undefined;

const { renderMarkdown } = await import("../assets/markdown.mjs");
const { wireMedia } = await app("media-card");
const { onOpenMedia } = await app("media-open");

const HERE = { name: "demo", where: "local" };
const AWAY = { name: "far", where: "cloud" };

function answer(text, seat = HERE) {
  const said = document.createElement("div");
  said.className = "sv-msg md";
  said.innerHTML = renderMarkdown(text);
  document.body.replaceChildren(said);
  wireMedia(seat, said);
  return said;
}

const framesOf = (said) => [...said.querySelectorAll(".ms")].map((one) => [one.dataset.kind, one.dataset.path]);

function lands(picture, width, height) {
  Object.defineProperty(picture, "naturalWidth", { value: width, configurable: true });
  Object.defineProperty(picture, "naturalHeight", { value: height, configurable: true });
  picture.dispatchEvent(new Event("load"));
}

beforeEach(() => document.body.classList.add("look-cell"));

test("a picture written into the answer shows in its place, and a click opens it beside the chat", () => {
  const opened = [];
  onOpenMedia((from, item) => opened.push([from.className, item.path, item.seat]));
  const said = answer("Before.\n\n![the new screen](/hub/one.png)\n\nAfter.");
  assert.deepEqual([...said.children].map((one) => one.textContent), ["Before.", "", "After."]);
  const button = said.children[1].querySelector("button.ms-open");
  assert.equal(button.getAttribute("aria-label"), "the new screen, opens beside the chat");
  assert.equal(button.querySelector("img").getAttribute("alt"), "the new screen");
  assert.equal(button.querySelector("img").getAttribute("src"), "/api/image?path=%2Fhub%2Fone.png&where=local&name=demo");
  assert.equal(said.querySelector(".ms-name"), null, "a picture carries no caption");
  button.click();
  assert.deepEqual(opened, [["ms-open", "/hub/one.png", "demo"]]);
  onOpenMedia(null);
});

test("a path and a link stay a name to click, with nothing under them", () => {
  const said = answer("Saved in `/hub/out/plan.pdf` and [the film](/hub/out/tour.mp4).");
  assert.deepEqual(framesOf(said), []);
  assert.equal(said.querySelectorAll(".mc, .mc-strip").length, 0);
  assert.equal(said.querySelector("a.md-file").textContent, "the film");
});

test("a video and a sound play in the message, and a PDF shows its first page with its name", async () => {
  const said = answer("![a tour](/hub/tour.mp4)\n\n![the notes](</hub/my notes.m4a>)\n\n![the plan](/hub/plan.pdf)");
  assert.deepEqual(framesOf(said), [["video", "/hub/tour.mp4"], ["audio", "/hub/my notes.m4a"], ["pdf", "/hub/plan.pdf"]]);
  assert.equal(said.querySelector("video").hasAttribute("controls"), true);
  assert.equal(said.querySelector("video").getAttribute("aria-label"), "a tour");
  assert.match(said.querySelector("audio").getAttribute("src"), /^\/api\/attachment\?path=%2Fhub%2Fmy\+notes\.m4a&/);
  assert.match(said.querySelector("[data-kind=pdf] img").getAttribute("src"), /^\/api\/media\/poster\?/);
  assert.deepEqual([...said.querySelectorAll(".ms-name")].map((one) => one.textContent), ["the notes", "the plan"]);
});

test("in a chat of a server a video and a sound are a button that opens them beside", () => {
  const opened = [];
  onOpenMedia((from, item) => opened.push([item.path, item.where]));
  const said = answer("![a tour](/work/tour.mp4)\n\n![the notes](/work/notes.mp3)", AWAY);
  assert.equal(said.querySelectorAll("video, audio").length, 0);
  for (const button of said.querySelectorAll("button.ms-open")) button.click();
  assert.deepEqual(opened, [["/work/tour.mp4", "cloud"], ["/work/notes.mp3", "cloud"]]);
  onOpenMedia(null);
});

test("what cannot be shown goes back to the link it was written as", async () => {
  const said = answer("![the page](/hub/broken.png)\n\n![the film](/hub/missing.mp4)");
  said.querySelector(".ms img").dispatchEvent(new Event("error"));
  await until(() => !said.querySelector(".ms"));
  assert.deepEqual([...said.querySelectorAll("a.md-show")].map((one) => [one.textContent, one.dataset.path, one.dataset.seat]), [["the page", "/hub/broken.png", "demo"], ["the film", "/hub/missing.mp4", "demo"]]);
});

test("a table and code keep their links, and so does every other look", () => {
  assert.deepEqual(framesOf(answer("| shot |\n|---|\n| ![one](/hub/one.png) |\n\n`![two](/hub/two.png)`")), []);
  document.body.classList.remove("look-cell");
  assert.deepEqual(framesOf(answer("![one](/hub/one.png)")), []);
});

test("a picture keeps its shape when the answer is painted again, so nothing jumps", () => {
  lands(answer("![tall](/hub/tall.png)").querySelector(".ms img"), 900, 1800);
  const frame = answer("![tall](/hub/tall.png)").querySelector(".ms");
  assert.equal(frame.style.getPropertyValue("--r"), "0.5");
  assert.equal(frame.style.getPropertyValue("--w"), "900px");
});

test("a copy of the message carries what was written", () => {
  const said = answer("![the list](</hub/my list.png>)");
  assert.equal(said.querySelector(".ms").dataset.mdCopy, "![the list](</hub/my list.png>)");
});

test("a sound has one button that plays and pauses, and a line to move along", () => {
  const said = answer("![the notes](/hub/notes.m4a)");
  const [audio, beat, lane] = ["audio", ".ms-beat", ".ms-lane"].map((what) => said.querySelector(what));
  let still = true;
  Object.defineProperty(audio, "paused", { get: () => still });
  Object.defineProperty(audio, "duration", { value: 60 });
  audio.play = () => { still = false; audio.dispatchEvent(new Event("play")); return Promise.resolve(); };
  audio.pause = () => { still = true; audio.dispatchEvent(new Event("pause")); };
  assert.equal(beat.getAttribute("aria-label"), "Play the notes");
  beat.click();
  assert.equal(beat.getAttribute("aria-label"), "Pause the notes");
  lane.value = "500";
  lane.dispatchEvent(new Event("input"));
  assert.equal(audio.currentTime, 30);
  assert.equal(lane.getAttribute("aria-valuetext"), "0:30");
  beat.click();
  assert.equal(beat.getAttribute("aria-label"), "Play the notes");
});
