import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./dom.mjs";
import { fileAsked, fileNameOf } from "../../server/phone/files.mjs";
import { renderMarkdown } from "../../server/phone/markdown.mjs";

const script = readFileSync(new URL("../../server/phone/app.js", import.meta.url), "utf8");
const piece = (from, to) => script.slice(script.indexOf(from), script.indexOf(to));
const pictureFrame = (seat, one, alt) => Object.assign(document.createElement("div"), { className: "pic", title: `${one.path} · ${alt}` });
const { namesOnly, placePictures } = new Function("fileAsked", "fileNameOf", "pictureFrame", "document", `${piece("const BLOCKS_OF_TEXT", "function questionCard(")}\n${piece("function namesOnly(", "function noteLine(")}\nreturn { namesOnly, placePictures };`)(fileAsked, fileNameOf, pictureFrame, document);

function placed(text, ...paths) {
  const list = paths.map((path) => ({ path, id: path }));
  const body = document.createElement("div");
  body.innerHTML = renderMarkdown(namesOnly(text, list));
  const left = placePictures(body, "demo", list);
  return { body, left: left.map((one) => one.path) };
}

test("on the phone a picture takes the place where the message shows it, with its words as the alternative text", () => {
  const { body, left } = placed("Before.\n\n![the new screen](/tmp/one.png)\n\n![the list](</tmp/my list.png>)\n\nAfter.", "/tmp/one.png", "/tmp/my list.png");
  assert.deepEqual([...body.querySelectorAll("p > .pic")].map((one) => one.title), ["/tmp/one.png · the new screen", "/tmp/my list.png · the list"]);
  assert.equal(body.lastElementChild.textContent, "After.");
  assert.equal(body.querySelector("a"), null);
  assert.deepEqual(left, []);
});

test("a picture the message only names comes right under the words that name it", () => {
  const { body, left } = placed("Look at `/tmp/one.png` first.\n\n- the list, /tmp/two.png\n  - a detail\n- the end", "/tmp/one.png", "/tmp/two.png");
  assert.equal(body.children[0].tagName, "P");
  assert.equal(body.children[1].querySelector(".pic").title, "/tmp/one.png · one.png");
  const item = body.querySelector("li");
  assert.deepEqual([...item.children].map((one) => one.className || one.tagName), ["pics", "UL"]);
  assert.deepEqual(left, []);
});

test("a picture with no place in the words is left for the end", () => {
  assert.deepEqual(placed("Done.", "/tmp/one.png").left, ["/tmp/one.png"]);
  assert.deepEqual(placed("Done.", "").left, [""]);
});

test("a picture that just left the phone wears the same frame as the ones that came from the computer", () => {
  const thumbsInto = new Function("document", "t", "stick", "toTheEnd", "URL", `${piece("function sizeFrame(", "function keepPlace(")}\n${piece("function thumbsInto(", "const dictation = ")}\nreturn thumbsInto;`)(document, (said) => said, false, () => {}, { createObjectURL: () => "blob:one", revokeObjectURL: () => {} });
  const bubble = document.createElement("div");
  thumbsInto(bubble, [{ bytes: new Uint8Array([1]), w: 800, h: 1600 }]);
  const frame = bubble.querySelector(".pics > .pic");
  assert.ok(frame, "the picture went into the bubble with no frame to hold its size");
  assert.equal(frame.style.getPropertyValue("--r"), "0.5");
  assert.equal(frame.querySelector("img").alt, "picture");
});
