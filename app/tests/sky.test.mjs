import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { cleanPatch } from "../lib/config.mjs";
import { inkFor, railGrounds, surfacesOf, worstOn } from "../assets/ink.mjs";
import { SKY_TEXTURES, oklchHex, readSky, skyColors, tintOf } from "../assets/sky.mjs";
import { BUILTIN_THEMES } from "../assets/themes.mjs";
import { hexIsLight, mixHex } from "../assets/theme-css.mjs";

const st = await state();
await views();

const { onBackdrop, openSky, shadeAt } = await app("cell-sky");
const { paintBackdrop } = await app("cell-backdrop");
await app("cell-light");

const READS = 4.5;

const uiOf = (theme) => ({ ...BUILTIN_THEMES[0].def.ui, ...theme.def.ui });

const SKIES = [null, ...[0, 60, 120, 180, 240, 300].map((hue) => ({ top: [hue, 100], base: [(hue + 180) % 360, 100], strength: 100 }))];

test("text reads on the sheet in every theme", () => {
  for (const theme of BUILTIN_THEMES) {
    const ui = uiOf(theme);
    const light = hexIsLight(ui.bg);
    const { sheet, sheet2, raise } = surfacesOf(ui, light);
    const ink = inkFor(ui, {});
    for (const one of [ink.txt, ink.txt2]) assert.ok(worstOn(one, [ui.bg, sheet, sheet2, raise]) >= READS, `${theme.name}: ${one}`);
    assert.ok(worstOn(ink.txt3, [ui.bg, sheet, sheet2]) >= READS, `${theme.name}: ${ink.txt3}`);
  }
});

test("the list of chats reads in every theme, over any color, any texture and any desktop", () => {
  for (const theme of BUILTIN_THEMES) {
    for (const sky of SKIES) {
      for (const texture of SKY_TEXTURES) {
        for (const clear of [0, 35, 100]) {
          for (const systemLight of [true, false]) {
            const ui = uiOf(theme);
            const backdrop = { sky: sky ? { ...sky, texture } : null, clear, systemLight };
            const ink = inkFor(ui, backdrop);
            const rail = railGrounds(ui, backdrop);
            const grounds = [...rail, ...rail.map((one) => mixHex(one, ink.railTxt, 0.13))];
            for (const one of [ink.railTxt, ink.railTxt2]) assert.ok(worstOn(one, grounds) >= READS, `${theme.name} ${JSON.stringify(backdrop)}: ${one} reads ${worstOn(one, grounds).toFixed(2)}`);
          }
        }
      }
    }
  }
});

test("a theme that already reads keeps its own colors on the sheet", () => {
  const nord = uiOf(BUILTIN_THEMES.find((one) => one.name === "Nord"));
  const ink = inkFor(nord, {});
  assert.deepEqual([ink.txt, ink.txt2], [nord.txt, nord.txt2].map((one) => one.toUpperCase()));
});

test("the window never gets clear enough to lose a theme that fights the system", () => {
  assert.equal(tintOf(0, true, false), 1);
  assert.ok(tintOf(100, false, true) > tintOf(100, true, false));
  assert.ok(tintOf(100, true, false) > tintOf(100, true, true));
});

test("the colors of the backdrop follow the hue picked and stay in the lightness of the theme", () => {
  assert.equal(oklchHex(1, 0, 0), "#FFFFFF");
  assert.equal(oklchHex(0, 0, 0), "#000000");
  const sky = { top: [240, 100], base: [20, 100] };
  assert.ok(skyColors(sky, true).stops.every(hexIsLight));
  assert.ok(!skyColors(sky, false).stops.some(hexIsLight));
  assert.notDeepEqual(skyColors(sky, true), skyColors(null, true));
});

test("the config keeps what fits, says what does not, and null goes back to the theme", () => {
  assert.deepEqual(cleanPatch({ sky: { top: [228.4, 30], clear: 40, texture: "comb" } }), { clean: { sky: { top: [228, 30], clear: 40, texture: "comb" } }, problems: [] });
  assert.equal(cleanPatch({ sky: null }).clean.sky, null);
  const { clean, problems } = cleanPatch({ sky: { clear: 400, texture: "stripes", strength: 10 } });
  assert.deepEqual(clean.sky, { strength: 10 });
  assert.equal(problems.length, 2);
  assert.equal(readSky("blue").sky, null);
  assert.deepEqual(readSky({ motion: 30 }).sky, { motion: 30 });
  assert.equal(readSky({ motion: "slow" }).wrong.length, 1);
});

test("the field turns a spot into a hue and a strength, and holds at its edges", () => {
  assert.deepEqual(shadeAt(0.5, 0.25), [180, 75]);
  assert.deepEqual(shadeAt(-1, 3), [0, 0]);
});

test("the backdrop opens its panel on a right click, a chat keeps its own menu", () => {
  const rail = document.getElementById("rail");
  assert.equal(onBackdrop(rail), false, "only in the conversation look");
  document.body.classList.add("look-cell");
  try {
    assert.equal(onBackdrop(rail), true);
    const item = document.createElement("div");
    item.className = "item";
    rail.append(item);
    assert.equal(onBackdrop(item), false);
    item.remove();
  } finally { document.body.classList.remove("look-cell"); }
});

test("the panel opens with room for the button that only shows after a color is picked", () => {
  const proto = window.HTMLElement.prototype;
  const real = Object.getOwnPropertyDescriptor(proto, "offsetHeight");
  Object.defineProperty(proto, "offsetHeight", { configurable: true, get() { return this.matches(".sk") ? (this.querySelector(".sk-reset").hidden ? 480 : 520) : 0; } });
  document.body.classList.add("look-cell");
  try {
    assert.equal(st.sky ?? null, null);
    openSky(20, window.innerHeight - 10);
    const panel = document.querySelector(".sk");
    assert.equal(panel.querySelector(".sk-reset").hidden, true);
    assert.ok(parseFloat(panel.style.top) + 520 <= window.innerHeight);
  } finally {
    document.querySelector(".sk")?.remove();
    document.body.classList.remove("look-cell");
    Object.defineProperty(proto, "offsetHeight", real);
  }
});

test("the window turns clear only where it can, and turns solid when the look goes away", async () => {
  const asked = [];
  window.hiveWindow = { act() {}, glass: (on, tone) => asked.push([on, tone]) };
  document.body.classList.add("look-cell");
  try {
    for (const [name, value] of [["--bg", "#0C0C0C"], ["--txt", "#EDEBE7"], ["--txt-2", "#9C988F"], ["--txt-3", "#85817B"]]) document.body.style.setProperty(name, value);
    paintBackdrop(true);
    assert.deepEqual(asked, [[true, "dark"]]);
    assert.equal(document.documentElement.hasAttribute("data-sky-clear"), true);
    openSky(20, 20);
    const panel = document.querySelector(".sk");
    assert.ok(panel.querySelector('[data-range="clear"]'));
    panel.querySelector('[data-texture="comb"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(st.sky.texture, "comb");
    assert.equal(document.documentElement.dataset.skyTexture, "comb");
    panel.querySelector(".sk-reset").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(st.sky, null);
  } finally {
    document.body.classList.remove("look-cell");
    paintBackdrop();
    delete window.hiveWindow;
    document.querySelector(".sk")?.remove();
  }
  assert.deepEqual(asked, [[true, "dark"], [false, "system"]]);
});

function worn(run) {
  document.body.classList.add("look-cell");
  for (const [name, value] of [["--bg", "#0C0C0C"], ["--txt", "#EDEBE7"], ["--txt-2", "#9C988F"], ["--txt-3", "#85817B"]]) document.body.style.setProperty(name, value);
  const draft = document.createElement("div");
  draft.className = "sv sv-draft";
  draft.innerHTML = '<div class="sv-composer"><div class="sv-box"><textarea></textarea></div></div>';
  document.body.append(draft);
  try {
    paintBackdrop(true);
    openSky(20, 20);
    run({
      draft,
      box: draft.querySelector(".sv-box"),
      worn: (name) => document.body.style.getPropertyValue(name),
      slide(field, value) {
        const range = document.querySelector(`.sk [data-range="${field}"]`);
        range.value = String(value);
        range.dispatchEvent(new window.Event("input", { bubbles: true }));
      },
      press: (at) => document.querySelector(`.sk ${at}`).dispatchEvent(new window.MouseEvent("click", { bubbles: true })),
      type: () => draft.querySelector("textarea").dispatchEvent(new window.Event("input", { bubbles: true }))
    });
  } finally {
    document.querySelector(".sk .sk-reset")?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    document.querySelector(".sk")?.remove();
    draft.remove();
    document.body.classList.remove("look-cell");
    paintBackdrop();
  }
}

test("the animation softens with its own control, and at zero nothing moves while the person types", () => worn(({ draft, box, worn: wears, slide, type }) => {
  assert.equal(wears("--k-motion"), "", "as it came, the animation is whole");
  slide("motion", 20);
  assert.equal(st.sky.motion, 20);
  assert.equal(wears("--k-motion"), "0.20");
  for (let key = 0; key < 4; key++) type();
  assert.equal(draft.querySelectorAll(".cell-waves > b").length, 1, "one wave at a time");
  slide("motion", 0);
  assert.equal(document.documentElement.hasAttribute("data-sky-still"), true);
  draft.querySelector(".cell-waves").remove();
  box.classList.remove("hot");
  type();
  assert.equal(draft.querySelector(".cell-waves"), null);
  assert.equal(box.classList.contains("hot"), false);
  slide("motion", 100);
  assert.equal(document.documentElement.hasAttribute("data-sky-still"), false);
  assert.equal(wears("--k-motion"), "");
}));

test("the new chat wears the colors and the strength picked for the sidebar, and the theme gives its own back", () => worn(({ worn: wears, slide, press }) => {
  assert.equal(wears("--k-spark-a"), "");
  assert.equal(wears("--k-middle"), "");
  press('[data-ready="2"]');
  assert.equal(wears("--k-spark-b"), wears("--k-glow-a"));
  assert.equal(wears("--k-spark-a"), wears("--k-glow-b"));
  assert.equal(wears("--k-spark-c"), wears("--k-glow-c"));
  slide("strength", 40);
  assert.equal(wears("--k-middle"), "0.550", "the strength it comes with is the one the new chat always had");
  slide("strength", 0);
  assert.equal(wears("--k-middle"), "0.000");
  press(".sk-reset");
  assert.equal(wears("--k-spark-a"), "");
  assert.equal(wears("--k-middle"), "");
}));
