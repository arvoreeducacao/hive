import assert from "node:assert/strict";
import { test } from "node:test";

import { createMorph } from "../phone/morph.mjs";

const piece = () => ({ style: { viewTransitionName: "" } });

function page() {
  const runs = [];
  const doc = {
    documentElement: { dataset: {} },
    startViewTransition(change) {
      let settle;
      const finished = new Promise((done) => { settle = done; });
      const run = { change, settle, skipped: false, ready: Promise.resolve(), finished, skipTransition() { this.skipped = true; } };
      runs.push(run);
      return run;
    }
  };
  return { doc, runs };
}

test("the words being sent carry one name until the message is there to take it", async () => {
  const { doc, runs } = page();
  const typed = piece();
  const bubble = piece();
  let opened = 0;
  createMorph({ doc, able: () => true })("send", { before: () => ({ ask: typed, home: null }), after: () => ({ ask: bubble }), change: () => { opened += 1; } });
  assert.equal(typed.style.viewTransitionName, "ask");
  assert.equal(doc.documentElement.dataset.morph, "send");
  assert.equal(opened, 0);
  runs[0].change();
  assert.equal(opened, 1);
  assert.equal(typed.style.viewTransitionName, "");
  assert.equal(bubble.style.viewTransitionName, "ask");
  runs[0].settle();
  await runs[0].finished;
  await Promise.resolve();
  assert.equal(bubble.style.viewTransitionName, "");
  assert.equal("morph" in doc.documentElement.dataset, false);
});

test("without support, or with less motion asked for, the change happens at once", () => {
  const { doc, runs } = page();
  let changed = 0;
  const parts = { before: () => ({}), after: () => ({}), change: () => { changed += 1; } };
  createMorph({ doc, able: () => false })("send", parts);
  createMorph({ doc: { documentElement: { dataset: {} } }, able: () => true })("send", parts);
  assert.equal(changed, 2);
  assert.equal(runs.length, 0);
});

test("a second change skips the first and keeps its own names when the first one ends", async () => {
  const { doc, runs } = page();
  const morph = createMorph({ doc, able: () => true });
  const chat = piece();
  morph("first", { before: () => ({}), after: () => ({}), change: () => {} });
  morph("second", { before: () => ({ chat }), after: () => ({}), change: () => {} });
  assert.equal(runs[0].skipped, true);
  runs[0].settle();
  await runs[0].finished;
  await Promise.resolve();
  assert.equal(chat.style.viewTransitionName, "chat");
  assert.equal(doc.documentElement.dataset.morph, "second");
});
