import { test } from "node:test";
import assert from "node:assert/strict";
import { codeSize, fieldsToAsk } from "../lib/secret-code.mjs";
import { app, state } from "./dom.mjs";

await state();
const { codePasted, codeTyped } = await app("code-field");

const spot = (over = {}) => ({ host: "shop.example", said: "Digit", ...over });

test("one box for each character is asked as one code, even when the chat names every box", () => {
  const boxes = Array.from({ length: 6 }, (_, at) => spot({ boxes: 6, ...(at ? { joins: 0 } : {}) }));
  const whole = [{ name: "one-time code", said: "Digit", host: "shop.example", at: 0, code: 6 }];
  assert.deepEqual(fieldsToAsk(["one-time code"], boxes.slice(0, 1)), whole);
  assert.deepEqual(fieldsToAsk(boxes.map((_, at) => `digit ${at + 1}`), boxes), whole);
});

test("the fields around a code keep the place they were marked with", () => {
  const spots = [spot(), spot({ boxes: 4 }), spot({ boxes: 4, joins: 1 }), spot({ boxes: 4, joins: 1 }), spot({ boxes: 4, joins: 1 }), spot()];
  assert.deepEqual(fieldsToAsk(["username", "a", "b", "c", "d", "password"], spots).map((one) => [one.name, one.at, one.code]), [["username", 0, undefined], ["one-time code", 1, 4], ["password", 5, undefined]]);
});

test("a card's own fields are never taken for a code, and the size of a single box is only read for a code", () => {
  const names = ["expiry month", "expiry year", "security code"];
  assert.deepEqual(fieldsToAsk(names, names.map((_, at) => spot({ boxes: 4, ...(at ? { joins: 0 } : {}) }))).map((one) => [one.name, one.code]), names.map((name) => [name, undefined]));
  assert.equal(fieldsToAsk(["one-time code"], [spot({ room: 6 })])[0].code, 6);
  assert.equal(fieldsToAsk(["pin"], [spot({ room: 6 })])[0].code, undefined);
  assert.equal(fieldsToAsk(["one-time code"], [spot()])[0].code, undefined);
  assert.deepEqual([6, "6", 3, 9, 5.5, undefined].map(codeSize), [6, 6, 0, 0, 0, 0]);
});

test("a code is found inside the message it came in, and a doubtful one is not sent alone", () => {
  assert.deepEqual(codePasted(" 482 913 ", 6), { code: "482913", sure: true });
  assert.deepEqual(codePasted("Your code is 482-913. It is valid for 10 minutes.", 6), { code: "482913", sure: true });
  assert.deepEqual(codePasted("G-482913", 6), { code: "482913", sure: true });
  assert.deepEqual(codePasted("AB12CD", 6), { code: "AB12CD", sure: true });
  assert.deepEqual(codePasted("Your code is AB12CD. Do not share it.", 6), { code: "AB12CD", sure: true });
  assert.deepEqual(codePasted("Order 123456, code AB12CD", 6), { code: "123456", sure: false });
  assert.deepEqual(codePasted("Code 4821, sent in 2026", 4), { code: "4821", sure: false });
  assert.deepEqual(codePasted("banana", 6), { code: "banana", sure: false });
  assert.equal(codePasted("see you at the fair on Friday", 6), null);
  assert.equal(codeTyped("48 29-13 7", 6), "482913");
});
