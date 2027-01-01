import { test } from "node:test";
import assert from "node:assert/strict";
import { createHush, HUSHED, HUSH_MS } from "../lib/secret-hush.mjs";

test("a card number is hidden however the page spaces it, and only for the chat that filled it", () => {
  const hush = createHush();
  hush.hold("a", ["4242424242424242"]);
  for (const shape of ["4242424242424242", "4242 4242 4242 4242", "4242-4242-4242-4242"]) assert.equal(hush.hush("a", `n: ${shape}.`), `n: ${HUSHED}.`);
  assert.equal(hush.hush("a", "ends in 4242"), "ends in 4242");
  assert.equal(hush.hush("b", "4242424242424242"), "4242424242424242");
});

test("a password is hidden plain, in json, twice in json, in html, in a url and in base64", () => {
  const secret = 'p@ss"w&rd';
  const hush = createHush();
  hush.hold("a", [secret]);
  const once = JSON.stringify({ v: secret });
  for (const said of [secret, once, JSON.stringify(once), 'p@ss&quot;w&amp;rd', encodeURIComponent(secret), Buffer.from(secret).toString("base64")]) {
    const left = hush.hush("a", said);
    assert.ok(left.includes(HUSHED), said);
    assert.doesNotMatch(left, /p@ss|w&rd|cEBzcy/);
  }
});

test("a short code only hides where it stands alone, so the page stays readable", () => {
  const hush = createHush();
  hush.hold("a", ["123"]);
  assert.equal(hush.hush("a", '"123" R$ 1234 a123'), `"${HUSHED}" R$ 1234 a123`);
});

test("after an hour the value is forgotten, and what is not text passes as it is", () => {
  let t = 0;
  const hush = createHush({ now: () => t });
  hush.hold("a", ["segredo-longo", "", "  "]);
  assert.deepEqual(hush.hush("a", { spots: [] }), { spots: [] });
  t = HUSH_MS + 1;
  assert.equal(hush.hush("a", "segredo-longo"), "segredo-longo");
});
