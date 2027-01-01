import { test } from "node:test";
import assert from "node:assert/strict";
import { app, views } from "./dom.mjs";

await views();

const { getStructured } = await app("chat-stretches");
const { svConvActions, svConvSaid, svConvSeed, svConvFlushAll } = await app("conversation-model");
const { structPool } = await app("structured-seats");
const { mountConversation } = await import(new URL("../src/views.js", import.meta.url).href);

let seq = 0;

function pane() {
  const name = `shots-${++seq}`;
  const e = getStructured({ name, where: "local" });
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  return e;
}

const shut = (e) => { e.convView.dispose(); structPool.delete(e.name); };

test("a picture the model named hangs under its words, and the same file twice hangs once", () => {
  const e = pane();
  svConvSaid(e, "print pronto: `/tmp/card.png`, também em file:///tmp/card.png");
  const strip = (svConvFlushAll(), e.scroll).querySelector(".sv-msg .mshots");
  assert.ok(strip, "no strip under what was said");
  const pictures = [...strip.querySelectorAll("img")];
  assert.equal(pictures.length, 1);
  assert.equal(pictures[0].getAttribute("src"), `/api/image?path=%2Ftmp%2Fcard.png&where=local&name=${e.name}`);
  assert.equal(pictures[0].getAttribute("alt"), "card.png");
  shut(e);
});

test("words without a picture hang no strip", () => {
  const e = pane();
  svConvSaid(e, "nada de imagem aqui, só https://x.dev/a.png da web");
  assert.equal((svConvFlushAll(), e.scroll).querySelector(".sv-msg .mshots"), null);
  shut(e);
});

test("a picture takes its room in the message only when it has loaded", () => {
  const e = pane();
  svConvSaid(e, "veja /tmp/card.png");
  const strip = (svConvFlushAll(), e.scroll).querySelector(".sv-msg .mshots");
  assert.equal(strip.querySelector("[data-here]"), null);
  assert.equal(strip.hasAttribute("data-here"), false);
  strip.querySelector("img").dispatchEvent(new window.Event("load"));
  assert.ok(strip.hasAttribute("data-here"));
  assert.ok(strip.querySelector(".mshot").hasAttribute("data-here"));
  shut(e);
});

test("a picture that fails to load leaves the strip, and the strip goes with its last picture", () => {
  const e = pane();
  svConvSaid(e, "veja /tmp/gone.png");
  const img = (svConvFlushAll(), e.scroll).querySelector(".sv-msg .mshots img");
  img.dispatchEvent(new window.Event("error"));
  assert.equal((svConvFlushAll(), e.scroll).querySelector(".sv-msg .mshots"), null);
  shut(e);
});

test("a picture shown in the words does not hang again under them", () => {
  document.body.classList.add("look-cell");
  const e = pane();
  svConvSaid(e, "![the card](/tmp/card.png)\n\n![the sun](</tmp/late sun.png>)\n\nIt is in /tmp/card.png, next to /tmp/other.png");
  const hung = [...(svConvFlushAll(), e.scroll).querySelectorAll(".sv-msg .mshots img")].map((one) => one.dataset.path);
  document.body.classList.remove("look-cell");
  assert.deepEqual(hung, ["/tmp/other.png"]);
  shut(e);
});
