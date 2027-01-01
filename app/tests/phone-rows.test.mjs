import { test } from "node:test";
import assert from "node:assert/strict";
import { keysOfPhone, onePerPhone } from "../lib/phone-rows.mjs";

const DAY = 24 * 60 * 60 * 1000;
const T = 100 * DAY;
const phone = (fingerprint, name, extra = {}) => ({ fingerprint, name, kind: "phone", person: "ana", pairedAt: T, lastSeen: T, online: false, waiting: false, ...extra });
const shown = (devices) => onePerPhone(devices).map((one) => [one.name, one.app || ""]);

test("the page and the app of one phone are one row, with what is newest in each", () => {
  const page = phone("page", "Ana's phone", { via: "", online: true, lastSeen: T + 5 });
  const app = phone("app", "Pocket", { via: "page", pairedAt: T + 3 * DAY, lastSeen: T + 9 });
  const [row, ...others] = onePerPhone([app, page]);
  assert.deepEqual(others, []);
  assert.deepEqual([row.fingerprint, row.name, row.app, row.online, row.lastSeen], ["page", "Ana's phone", "Pocket", true, T + 9]);
  assert.deepEqual(keysOfPhone([app, page], "page"), ["page", "app"]);
  assert.deepEqual(keysOfPhone([app, page], "app"), ["page", "app"]);
});

test("a phone that came in before the mark is found by the clock: seconds apart, same person, two names", () => {
  assert.deepEqual(shown([phone("page", "Phone"), phone("app", "Pocket", { pairedAt: T + 4000 })]), [["Phone", "Pocket"]]);
  assert.deepEqual(shown([phone("page", "Phone"), phone("late", "Pocket", { pairedAt: T + 2 * 60000 })]).length, 2);
  assert.deepEqual(shown([phone("page", "Phone"), phone("his", "Pocket", { person: "rute", pairedAt: T + 4000 })]).length, 2);
  assert.deepEqual(shown([phone("one", "Phone"), phone("two", "Phone", { pairedAt: T + 4000 })]).length, 2);
});

test("two phones that came in now, one after the other, stay two", () => {
  assert.deepEqual(shown([phone("one", "Phone", { via: "" }), phone("two", "Tablet", { via: "", pairedAt: T + 4000 })]), [["Phone", ""], ["Tablet", ""]]);
});

test("what waits to be allowed, a service and a computer keep a row of their own, in their place", () => {
  const rows = [
    { fingerprint: "mac", name: "desk", kind: "mac", waiting: true, pairedAt: T },
    phone("page", "Phone"),
    phone("new", "Pocket", { pairedAt: T + 4000, waiting: true }),
    { fingerprint: "queue", name: "the queue", kind: "service", pairedAt: T }
  ];
  assert.deepEqual(onePerPhone(rows).map((one) => one.fingerprint), ["mac", "page", "new", "queue"]);
  assert.deepEqual(keysOfPhone(rows, "queue"), ["queue"]);
  assert.deepEqual(keysOfPhone([], "gone"), ["gone"]);
});

test("an app whose page is gone still shows, so it can be taken out", () => {
  assert.deepEqual(shown([phone("app", "Pocket", { via: "page" })]), [["Pocket", ""]]);
});
