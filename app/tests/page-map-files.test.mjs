import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";

const BORROWED = ["document", "window", "getComputedStyle", "location", "innerWidth", "innerHeight", "scrollX", "scrollY", "CSS"];

async function inPage(html, run) {
  const page = new Window({ url: "https://files.example.test/", settings: { disableJavaScriptEvaluation: true, disableCSSFileLoading: true } });
  page.document.body.innerHTML = html;
  page.Element.prototype.getBoundingClientRect = function () {
    const [left, top, width, height] = (this.getAttribute("data-box") || "10 20 100 40").split(" ").map(Number);
    return { left, top, width, height, right: left + width, bottom: top + height };
  };
  const saved = Object.fromEntries(BORROWED.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const lent = { ...Object.fromEntries(BORROWED.map((name) => [name, page[name]])), window: page, getComputedStyle: page.getComputedStyle.bind(page), innerWidth: 1000, innerHeight: 800, scrollX: 0, scrollY: 300 };
  for (const [name, value] of Object.entries(lent)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  try {
    return await run(await import("../assets/page-map.mjs"), page);
  } finally {
    for (const [name, was] of Object.entries(saved)) {
      if (was) Object.defineProperty(globalThis, name, was);
      else delete globalThis[name];
    }
    page.happyDOM.abort();
  }
}

const refs = (page, found) => { page.__hiveRefs = new Map(Object.entries(found).map(([ref, el]) => [ref, el.nodeType ? { el, host: null } : el])); };

test("a file field inside something hidden is still on the map, and nothing else in there is", async () => {
  const said = await inPage(`<main><div style="display:none"><button>Ghost</button><input type="file" name="cover"></div><button>Choose a cover</button></main>`, ({ readPage, sayPage }) => sayPage(readPage()));
  assert.match(said, /file "cover" \[ref=e\d+\]/);
  assert.doesNotMatch(said, /Ghost/);
});

test("the field is found from itself, its label, what wraps it and an open shadow root", async () => {
  await inPage(`<input id="own" type="file" name="own"><label id="label" for="own">Choose</label><section id="wrap"><p><input type="file" id="deep"></p></section><div id="shell"></div><button id="lone">Send</button>`, ({ forgetUpload, markUpload }, page) => {
    const find = (id) => page.document.getElementById(id);
    const inside = page.document.createElement("input");
    inside.setAttribute("type", "file");
    inside.setAttribute("name", "shadowed");
    find("shell").attachShadow({ mode: "open" }).appendChild(inside);
    refs(page, { e1: find("own"), e2: find("label"), e3: find("wrap"), e4: find("shell"), e5: find("lone") });
    for (const [ref, said, field] of [["e1", "own", find("own")], ["e2", "own", find("own")], ["e3", "deep", find("deep")], ["e4", "shadowed", inside]]) {
      assert.deepEqual(markUpload(ref), { field: true, said }, ref);
      assert.equal(page.__hiveUpload === field, true, `${ref} marked another field`);
    }
    assert.deepEqual(markUpload("e5"), { field: false, said: "e5" }, "a button with no field near goes through the chooser it opens");
    assert.equal("__hiveUpload" in page, false, "a mark of before does not get the files of now");
    markUpload("e1");
    forgetUpload();
    assert.equal("__hiveUpload" in page, false);
  });
});

test("a field that takes one file refuses two before anything is sent", async () => {
  await inPage(`<input id="one" type="file"><input id="many" type="file" multiple>`, ({ markUpload }, page) => {
    refs(page, { e1: page.document.getElementById("one"), e2: page.document.getElementById("many") });
    assert.match(markUpload("e1", true).error, /one file at a time/);
    assert.equal(markUpload("e2", true).field, true);
    assert.match(markUpload("e9").error, /not on the map/);
  });
});

test("each field says how it is filled", async () => {
  await inPage(`<input id="a"><select id="b"><option>x</option></select><input id="c" type="checkbox" checked><input id="d" type="radio"><div id="e" role="switch" aria-checked="true"></div><input id="f" type="date"><input id="g" type="file"><textarea id="h"></textarea>`, ({ fieldOf }, page) => {
    const kinds = {};
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    refs(page, Object.fromEntries(ids.map((id, at) => [`e${at + 1}`, page.document.getElementById(id)])));
    ids.forEach((id, at) => { kinds[id] = fieldOf(`e${at + 1}`); });
    assert.deepEqual(kinds, {
      a: { kind: "text" },
      b: { kind: "choice" },
      c: { kind: "tick", radio: false, on: true },
      d: { kind: "tick", radio: true, on: false },
      e: { kind: "tick", radio: false, on: true },
      f: { kind: "set" },
      g: { kind: "file" },
      h: { kind: "text" }
    });
  });
});

test("a drag goes from the middle of one to the middle of the other, and both have to be on the screen", async () => {
  await inPage(`<div id="card" data-box="0 0 100 40">Card</div><div id="column" data-box="400 100 200 300">Done</div><div id="far" data-box="400 2000 200 300">Far</div>`, ({ endsOfDrag }, page) => {
    const find = (id) => page.document.getElementById(id);
    refs(page, { e1: find("card"), e2: find("column"), e3: find("far"), e4: { el: find("card"), host: find("column") } });
    const ends = endsOfDrag("e1", "e2");
    assert.deepEqual([ends.from.x, ends.from.y, ends.from.said], [50, 20, "Card"]);
    assert.deepEqual([ends.to.x, ends.to.y, ends.to.said], [500, 250, "Done"]);
    assert.match(endsOfDrag("e1", "e3").error, /e3 is off the screen/);
    const framed = endsOfDrag("e4", "e2");
    assert.deepEqual([framed.from.x, framed.from.y], [450, 120], "an element inside a frame counts from where the frame is");
  });
});

test("the picture of one element is taken where it is on the page, not on the screen", async () => {
  await inPage(`<img id="logo" data-box="10 20 100 40"><i id="none" data-box="10 20 0 0"></i>`, ({ boxOnPage }, page) => {
    refs(page, { e1: page.document.getElementById("logo"), e2: page.document.getElementById("none") });
    assert.deepEqual(boxOnPage("e1"), { x: 10, y: 320, w: 100, h: 40 });
    assert.match(boxOnPage("e2").error, /no size on the page/);
  });
});
