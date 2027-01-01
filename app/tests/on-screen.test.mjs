import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { detached, hidden } = await app("blocks");
const { placesOnScreen, tellOnScreen } = await app("on-screen");

const settle = () => new Promise((done) => setTimeout(done, 5));

test("the window says which chats are on its screen, in order, and which ones it took off", async () => {
  const asked = [];
  let answers = true;
  globalThis.fetch = async (path, options) => {
    asked.push([String(path), JSON.parse(options.body)]);
    if (!answers) throw new Error("no server");
    return new Response("{}", { headers: { "content-type": "application/json" } });
  };
  st.blocks = [{ id: "a", keys: ["favo", "job:1"] }, { id: "b", keys: ["agenda", "file:/tmp/a.md"] }];
  st.data = { sessions: [{ name: "agenda" }, { name: "favo" }, { name: "painel" }, { name: "ajuda", by: "favo" }, { name: "solto" }, { name: "novo" }], spawning: [], archived: [{ name: "velho" }, { name: "favo" }] };
  hidden.set("painel", { until: "works", armed: false, from: "a" });
  detached.add("solto");
  try {
    assert.deepEqual(placesOnScreen(), { on: ["favo", "agenda", "solto"], off: ["ajuda", "painel"], archived: ["velho"] }, "a chat that just arrived is not called off the screen");
    st.seatsKnown = false;
    assert.equal(tellOnScreen(), false);
    st.seatsKnown = true;
    answers = false;
    assert.equal(tellOnScreen(), true);
    await settle();
    answers = true;
    assert.equal(tellOnScreen(), true, "what the server did not hear is told again");
    await settle();
    assert.equal(tellOnScreen(), false);
    st.blocks.reverse();
    assert.equal(tellOnScreen(), true);
    assert.deepEqual(asked.at(-1), ["/api/on-screen", { on: ["agenda", "favo", "solto"], off: ["ajuda", "painel"], archived: ["velho"] }]);
  } finally {
    hidden.clear();
    detached.clear();
  }
});
