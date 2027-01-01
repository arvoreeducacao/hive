import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();

const { getStructured } = await app("chat-stretches");
const { chipOfLink, foldLinks, linkInk, linksOut, settleSelection, spotsIn, wordsWithPills } = await app("link-pills");
await app("composer");

const PR = "https://github.com/acme/shop/pull/1722";
const SITE = "https://www.example.test/a/b?c=1&d=2";

globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, services: [], data: { models: [] } }) });

before(() => document.body.classList.add("look-cell"));
after(() => document.body.classList.remove("look-cell"));

let seq = 0;

function seat() {
  const e = getStructured({ name: `pills-${++seq}`, where: "local" });
  document.body.appendChild(e.host);
  st.open = e.name;
  const box = e.host.querySelector(".sv-composer textarea");
  box.focus();
  return { e, box, done: () => { st.open = null; e.host.remove(); } };
}

function paste(target, words) {
  const data = new DataTransfer();
  data.setData("text/plain", words);
  const ev = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

function press(box, key, more = {}) {
  const ev = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
  box.dispatchEvent(ev);
  return ev;
}

test("what the field shows folds and unfolds to the same words", () => {
  for (const said of [PR, `see ${PR} and ${SITE}.`, `${PR}\n${SITE}`, `(${SITE})`, "no link here"]) {
    const folded = foldLinks(said);
    assert.equal(linksOut(folded), said);
    assert.equal(folded.includes("https://"), false);
  }
});

test("a link in code, in a Markdown link or in a shell command stays as it was written", () => {
  for (const said of [`\`${PR}\``, `\`\`\`\ncurl ${PR}\n\`\`\``, `[the PR](${PR})`, `<a href="${PR}">`, `!curl ${PR}`]) assert.equal(foldLinks(said), said);
});

test("words typed against a pill never become part of the address", () => {
  const mark = foldLinks(PR);
  assert.equal(linksOut(`see${mark}now`), `see ${PR} now`);
  assert.equal(linksOut(mark + mark), `${PR} ${PR}`);
  assert.equal(linksOut(`${mark}, ok`), `${PR}, ok`);
});

test("a pill cut in half still gives its address, and a mark of another window gives its name", () => {
  const mark = foldLinks(PR);
  assert.equal(linksOut(mark.slice(0, -1)).trim(), PR);
  const stranger = mark.replace(/(?:\udb40[\udd00-\udd7f]){3}/, "\u{E017F}\u{E017F}\u{E017F}");
  assert.equal(linksOut(stranger), "PR #1722");
});

test("outside the conversation look a link stays an address", () => {
  document.body.classList.remove("look-cell");
  assert.equal(foldLinks(PR), PR);
  assert.equal(chipOfLink(PR), "");
  document.body.classList.add("look-cell");
});

test("a pasted link becomes a pill, and one Backspace removes it whole", () => {
  const s = seat();
  s.box.value = "see ";
  s.box.setSelectionRange(4, 4);
  assert.ok(paste(s.box, PR).defaultPrevented);
  assert.equal(spotsIn(s.box.value).length, 1);
  assert.equal(linksOut(s.box.value), `see ${PR}`);
  assert.equal(s.e.host.querySelector(".sv-ink .ink-link")?.dataset.link, PR);
  assert.ok(press(s.box, "Backspace").defaultPrevented);
  assert.equal(s.box.value, "see ");
  s.done();
});

test("Delete removes the pill that comes next, and other text is erased as before", () => {
  const s = seat();
  s.box.value = `${foldLinks(PR)} a`;
  s.box.setSelectionRange(0, 0);
  assert.ok(press(s.box, "Delete").defaultPrevented);
  assert.equal(s.box.value, " a");
  s.box.value = `${foldLinks(PR)} a`;
  s.box.setSelectionRange(s.box.value.length, s.box.value.length);
  assert.equal(press(s.box, "Backspace").defaultPrevented, false);
  s.done();
});

test("the arrows go over a pill in one step, and the caret never rests inside it", () => {
  const s = seat();
  s.box.value = `a${foldLinks(PR)}b`;
  const [spot] = spotsIn(s.box.value);
  s.box.setSelectionRange(spot.end, spot.end);
  press(s.box, "ArrowLeft");
  assert.equal(s.box.selectionStart, spot.start);
  press(s.box, "ArrowRight", { shiftKey: true });
  assert.deepEqual([s.box.selectionStart, s.box.selectionEnd], [spot.start, spot.end]);
  s.box.setSelectionRange(spot.start + 2, spot.start + 2);
  settleSelection(s.box);
  assert.equal(s.box.selectionStart, spot.start);
  s.box.setSelectionRange(0, spot.end - 2);
  settleSelection(s.box);
  assert.deepEqual([s.box.selectionStart, s.box.selectionEnd], [0, spot.end]);
  s.done();
});

test("copy gives the address, not the mark", () => {
  const s = seat();
  s.box.value = `see ${foldLinks(PR)}`;
  s.box.setSelectionRange(0, s.box.value.length);
  const data = new DataTransfer();
  s.box.dispatchEvent(new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true }));
  assert.equal(data.getData("text/plain"), `see ${PR}`);
  s.done();
});

test("the ink says the same characters the field has", () => {
  const value = `see ${foldLinks(PR)} and ${foldLinks(SITE)}`;
  assert.deepEqual(linkInk(value).map((one) => one.url), [PR, SITE]);
  const s = seat();
  s.box.value = value;
  s.box.dispatchEvent(new Event("input", { bubbles: true }));
  assert.equal(s.e.host.querySelector(".sv-ink").textContent.trimEnd(), value.trimEnd());
  s.done();
});

test("the sent words wear the same pill, still a real link, with everything escaped", () => {
  const el = document.createElement("div");
  el.innerHTML = wordsWithPills(`<b>see</b> ${SITE} ok`);
  const chip = el.querySelector("a.ctx-chip");
  assert.equal(chip.getAttribute("href"), SITE);
  assert.equal(chip.textContent, "example.test");
  assert.equal(el.querySelector("b"), null);
  assert.equal(el.textContent, "<b>see</b> example.test ok");
});

test("a link dropped into the field becomes a pill too", () => {
  const s = seat();
  s.box.value = `see ${PR}`;
  s.box.setSelectionRange(4, s.box.value.length);
  s.box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromDrop" }));
  assert.equal(spotsIn(s.box.value).length, 1);
  assert.equal(linksOut(s.box.value), `see ${PR}`);
  s.done();
});
