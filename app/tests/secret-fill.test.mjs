import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

const { createSecretFill, isSafeOrigin } = createRequire(import.meta.url)("../main/secret-fill.js");
const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const preload = readFileSync(new URL("../main/preload.js", import.meta.url), "utf8");

function frameOf(origin, { aim = { ok: true, said: "Field" }, type = { ok: true, kept: true }, place = 0, frames = [] } = {}) {
  const ran = [];
  const frame = {
    origin, frames, ran,
    executeJavaScript: async (code) => {
      const name = /^\(function (\w+)/.exec(code)[1];
      ran.push({ name, code });
      return name === "aimAtPoint" ? aim : name === "typeInAim" ? type : place;
    }
  };
  return frame;
}

const page = (mainFrame) => ({ mainFrame });

test("a point inside a frame from another site is followed into that frame, and the host is the frame's own", async () => {
  const wrong = frameOf("https://ads.example", { place: 0 });
  const pay = frameOf("https://js.pay.example", { place: 1 });
  const top = frameOf("https://shop.example", { aim: { child: 1, x: 10, y: 12 }, frames: [wrong, pay] });
  const fill = createSecretFill();
  assert.deepEqual(await fill.aim(page(top), { x: 100, y: 200, mark: "m-0" }), { ok: true, host: "js.pay.example", said: "Field" });
  assert.match(pay.ran.at(-1).code, /\)\(10, 12, "m-0"\)$/);
  assert.deepEqual(await fill.type({ mark: "m-0", text: "4242" }), { ok: true, host: "js.pay.example", kept: true });
  assert.equal(top.ran.some((one) => one.code.includes("4242")), false, "the page around the frame never runs the value");
  assert.equal(wrong.ran.some((one) => one.name !== "placeInParent"), false);
});

test("a mark is filled once, and never after the page moved to another site", async () => {
  const top = frameOf("https://shop.example");
  const fill = createSecretFill();
  await fill.aim(page(top), { x: 1, y: 1, mark: "m-0" });
  await fill.type({ mark: "m-0", text: "a" });
  assert.match((await fill.type({ mark: "m-0", text: "a" })).error, /reloaded or closed/);
  await fill.aim(page(top), { x: 1, y: 1, mark: "m-1" });
  top.origin = "https://evil.example";
  assert.match((await fill.type({ mark: "m-1", text: "hidden-value" })).error, /left shop\.example/);
  assert.equal(top.ran.some((one) => one.code.includes("hidden-value")), false);
});

test("a page or a frame that is not https is refused before any value exists", async () => {
  const fill = createSecretFill();
  assert.match((await fill.aim(page(frameOf("http://shop.example")), { x: 1, y: 1, mark: "m-0" })).error, /not https/);
  const top = frameOf("https://shop.example", { aim: { child: 0, x: 1, y: 1 }, frames: [frameOf("http://pay.example")] });
  assert.match((await fill.aim(page(top), { x: 1, y: 1, mark: "m-0" })).error, /not https/);
  assert.equal(isSafeOrigin("http://localhost:3000"), true);
  assert.equal(isSafeOrigin("null"), false);
  assert.equal(isSafeOrigin("http://localhost.evil.example"), false);
});

test("a page that never answers ends in an error, not in a wait", async () => {
  const fill = createSecretFill({ wait: 10 });
  const mute = { origin: "https://shop.example", frames: [], executeJavaScript: () => new Promise(() => {}) };
  assert.match((await fill.aim(page(mute), { x: 1, y: 1, mark: "m-0" })).error, /did not answer/);
});

function inPage(html) {
  const window = new Window({ url: "https://shop.example/" });
  window.document.body.innerHTML = html;
  const run = (code) => new Function("window", "document", "Event", "HTMLInputElement", "HTMLTextAreaElement", "getSelection", "getComputedStyle", `return ${code}`)(window, window.document, window.Event, window.HTMLInputElement, window.HTMLTextAreaElement, () => window.getSelection(), (el) => window.getComputedStyle(el));
  const at = { el: null };
  window.document.elementFromPoint = () => at.el;
  window.document.elementsFromPoint = () => (at.el ? [at.el] : []);
  const frame = { origin: "https://shop.example", frames: [], executeJavaScript: async (code) => run(code) };
  return { window, at, contents: { mainFrame: frame }, find: (selector) => window.document.querySelector(selector) };
}

test("the field that was marked is the one that is filled, hidden from the eye, and its page hears it", async () => {
  const { at, contents, find } = inPage('<label for="n">Card number</label><input id="n"><input id="cvc">');
  const fill = createSecretFill();
  const heard = [];
  find("#n").addEventListener("input", () => heard.push("input"));
  find("#n").addEventListener("change", () => heard.push("change"));
  at.el = find("#n");
  assert.deepEqual(await fill.aim(contents, { x: 1, y: 1, mark: "m-0" }), { ok: true, host: "shop.example", said: "Card number" });
  assert.match((await fill.aim(contents, { x: 2, y: 1, mark: "m-1" })).error, /two of the fields point at the same one, "Card number"/);
  at.el = find("#cvc");
  assert.equal((await fill.type({ mark: "m-0", text: "4242424242424242" })).kept, true);
  assert.equal(find("#n").value, "4242424242424242");
  assert.equal(find("#cvc").value, "");
  assert.ok(find("#n").hasAttribute("data-hive-secret"));
  assert.ok(heard.includes("input") && heard.includes("change"));
});

test("a field that left the page takes nothing, a button is not a field, and a dropdown matches a month", async () => {
  const { at, contents, find } = inPage('<input id="gone"><button id="b">Pay</button><select id="m"><option value="">MM</option><option value="3">03 - March</option></select><select id="y"><option value="2028">2028</option></select>');
  const fill = createSecretFill();
  at.el = find("#gone");
  await fill.aim(contents, { x: 1, y: 1, mark: "m-0" });
  find("#gone").remove();
  assert.match((await fill.type({ mark: "m-0", text: "x" })).error, /left the page/);
  at.el = find("#b");
  assert.match((await fill.aim(contents, { x: 1, y: 1, mark: "m-1" })).error, /a button is at that point/);
  for (const [selector, text, value] of [["#m", "03", "3"], ["#y", "28", "2028"]]) {
    at.el = find(selector);
    await fill.aim(contents, { x: 1, y: 1, mark: "q-0" });
    assert.equal((await fill.type({ mark: "q-0", text })).ok, true);
    assert.equal(find(selector).value, value);
  }
});

test("only the window that marked a field fills it", async () => {
  const top = frameOf("https://shop.example");
  const fill = createSecretFill();
  await fill.aim(page(top), { x: 1, y: 1, mark: "m-0", by: 1 });
  assert.match((await fill.type({ mark: "m-0", text: "hidden-value", by: 2 })).error, /another window/);
  assert.equal(top.ran.some((one) => one.code.includes("hidden-value")), false);
  assert.equal((await fill.type({ mark: "m-0", text: "a", by: 1 })).ok, true);
});

test("an editable box that keeps nothing is an error, not a filled field", async () => {
  const { at, contents, find } = inPage('<div id="box" contenteditable="true"></div>');
  const fill = createSecretFill();
  at.el = find("#box");
  await fill.aim(contents, { x: 1, y: 1, mark: "m-0" });
  assert.match((await fill.type({ mark: "m-0", text: "hidden-value" })).error, /did not take the value/);
});

test("the window reaches it only for a seat's own tab", () => {
  for (const channel of ["aim", "fill"]) assert.match(main, new RegExp(`ipcMain\\.handle\\("seat-browser:${channel}", async \\(event, [^)]+\\) => \\{\\n\\s+if \\(!isHiveWindow\\(event\\.sender\\)\\) return`));
  assert.match(main, /if \(!isHiveWindow\(event\.sender\)\) return \{ error: "only a Hive window fills a page" \};\n\s+const wc = seatGuest\(wcId\);\n\s+if \(!wc\) return \{ error: "not a seat browser tab" \};/);
  assert.match(preload, /fill: \(job\) => ipcRenderer\.invoke\("seat-browser:fill", job\)/);
});

test("a code goes one character to each box, whichever box was marked, and waits for a box that opens later", async () => {
  const boxes = Array.from({ length: 6 }, (_, at) => `<input id="b${at}" maxlength="1" aria-label="Digit ${at + 1}"${at === 3 ? " disabled" : ""}>`).join("");
  const { at, contents, find } = inPage(`<div>${boxes}</div><input id="mail">`);
  const fill = createSecretFill();
  at.el = find("#b0");
  assert.deepEqual(await fill.aim(contents, { x: 1, y: 1, mark: "m-0" }), { ok: true, host: "shop.example", said: "Digit 1", boxes: 6 });
  at.el = find("#b1");
  assert.deepEqual(await fill.aim(contents, { x: 2, y: 1, mark: "m-1" }), { ok: true, host: "shop.example", said: "Digit 2", boxes: 6, joins: 0 });
  find("#b2").addEventListener("input", () => setTimeout(() => find("#b3").removeAttribute("disabled"), 20));
  assert.deepEqual(await fill.type({ mark: "m-0", text: "482-913", code: true }), { ok: true, host: "shop.example", kept: true });
  assert.equal([0, 1, 2, 3, 4, 5].map((one) => find(`#b${one}`).value).join(""), "482913");
  assert.ok(find("#b5").hasAttribute("data-hive-secret"));
  assert.equal(find("#mail").value, "");
  at.el = find("#b0");
  await fill.aim(contents, { x: 1, y: 1, mark: "n-0" });
  assert.match((await fill.type({ mark: "n-0", text: "4829", code: true })).error, /6 boxes, one for each character, and this value has 4/);
});

test("the short fields of a card are not the boxes of a code", async () => {
  const { at, contents, find } = inPage('<div><input id="m" maxlength="2"><input id="y" maxlength="2"><input id="c" maxlength="3"><input id="z" maxlength="5"></div>');
  const fill = createSecretFill();
  at.el = find("#m");
  assert.deepEqual(await fill.aim(contents, { x: 1, y: 1, mark: "m-0" }), { ok: true, host: "shop.example", said: "m" });
  await fill.type({ mark: "m-0", text: "12" });
  assert.deepEqual(["#m", "#y", "#c", "#z"].map((one) => find(one).value), ["12", "", "", ""]);
});
