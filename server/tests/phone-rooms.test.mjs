import { test } from "node:test";
import assert from "node:assert/strict";
import { byPlace, placeOf, roomOf, screenTold } from "../phone/rooms.mjs";

const row = (state, place, extra = {}) => ({ state, place, seat: { id: "favo", closedAt: 0, ...extra.seat }, child: false, stray: false, summary: { at: 0 }, ...extra.row });

test("the list opens with what the computer has on its screen, and a chat that asks comes from anywhere", () => {
  assert.equal(roomOf(row("working", 0)), "screen");
  assert.equal(roomOf(row("asleep", 1)), "screen", "a chat already seen stays while the computer shows it");
  assert.equal(roomOf(row("needs", "")), "screen", "a chat off the screen comes up when it asks");
  assert.equal(roomOf(row("working", "")), "off");
  assert.equal(roomOf(row("done", "")), "off");
  assert.equal(roomOf(row("asleep", "")), "off", "an idle chat off the screen is counted with the others off it, as on the computer");
});

test("a chat you archived and a chat you closed are not the same thing, and only the first has a place on a page", () => {
  const closed = { seat: { closedAt: 1 } };
  assert.equal(roomOf(row("asleep", 0, closed)), "closed");
  assert.equal(roomOf(row("asleep", "", closed)), "closed");
  assert.equal(roomOf(row("done", null, closed)), "closed");
  assert.equal(roomOf(row("asleep", placeOf({ place: "archived" }), closed)), "archived");
  assert.equal(roomOf(row("asleep", placeOf({ place: "archived" }, [{ place: "1" }]), closed)), "archived", "a subchat still on the screen does not take it out of the archive");
  assert.equal(roomOf(row("asleep", "archived")), "off", "it leaves the list before the computer finishes closing it");
});

test("a chat the computer said nothing about stays in sight until it is seen", () => {
  assert.equal(roomOf(row("working", null)), "screen");
  assert.equal(roomOf(row("done", null)), "screen");
  assert.equal(roomOf(row("asleep", null)), "seen");
  assert.equal(roomOf(row("working", null, { row: { stray: true } })), "off", "a subchat of a closed chat never takes the list");
});

test("a family stands where its first chat on the screen stands, and the list follows the computer's order", () => {
  assert.equal(placeOf({ place: "3" }, [{ place: "1" }, { place: "" }]), 1);
  assert.equal(placeOf({ place: "0" }), 0);
  assert.equal(placeOf({ place: "" }, [{ place: "" }]), "");
  assert.equal(placeOf({ place: null }), null);
  assert.equal(placeOf(undefined), null);
  const rows = [row("done", null, { row: { summary: { at: 5 } } }), row("working", 2), row("done", null, { row: { summary: { at: 9 } } }), row("asleep", 0)];
  assert.deepEqual(rows.sort(byPlace).map((one) => [one.place, one.summary.at]), [[0, 0], [2, 0], [null, 9], [null, 5]]);
});

test("the computer spoke when any open chat of its own has a place, on the screen or off it", () => {
  assert.equal(screenTold([row("working", null)]), false);
  assert.equal(screenTold([row("working", null), row("done", "")]), true);
  assert.equal(screenTold([row("asleep", 0, { seat: { closedAt: 1 } })]), false);
  assert.equal(screenTold([row("working", 0, { row: { child: true } })]), false);
});

test("a chat you just moved is already where you sent it, before the computer says so", () => {
  assert.equal(roomOf(row("working", 0, { row: { going: "off" } })), "off");
  assert.equal(roomOf(row("asleep", "", { row: { going: "screen" } })), "screen");
  assert.equal(roomOf(row("needs", 0, { row: { going: "closed" } })), "closed", "closing takes it off the list even when it asks");
});
