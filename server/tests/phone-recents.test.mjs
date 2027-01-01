import test from "node:test";
import assert from "node:assert/strict";
import { RECENTS_KEPT, RECENTS_MESSAGE, createRecents, recentChats } from "../phone/recents.mjs";

const row = (id, { title = id, at = 0, state = "done", child = false, closedAt = 0 } = {}) => ({ seat: { id, closedAt }, held: { title }, summary: { at }, state, child });

test("the app hears the open chats, the last one to move first, with what each one is doing", () => {
  const chats = recentChats([
    row("panel", { title: "Sales panel", at: 125_000 }),
    row("fair", { title: "Fair banner", at: 300_500, state: "working" }),
    row("menu", { title: "Lunch menu", at: 200_000, state: "needs" }),
    row("side", { at: 900_000, child: true }),
    row("old", { at: 800_000, closedAt: 5 }),
    row("locked", { title: "", at: 700_000 })
  ]);
  assert.deepEqual(chats, [
    { id: "fair", title: "Fair banner", at: 300_000, state: "works" },
    { id: "menu", title: "Lunch menu", at: 180_000, state: "waits" },
    { id: "panel", title: "Sales panel", at: 120_000 }
  ]);
});

test("a long list is cut, and the chats left out are the oldest", () => {
  const chats = recentChats(Array.from({ length: RECENTS_KEPT + 5 }, (_, n) => row(`chat-${n}`, { at: n * 60_000 })));
  assert.equal(chats.length, RECENTS_KEPT);
  assert.equal(chats.at(-1).id, "chat-5");
});

test("the same list is said once, and a plain browser hears nothing", () => {
  const said = [];
  const tell = createRecents({ ReactNativeWebView: { postMessage: (text) => said.push(JSON.parse(text)) } });
  tell([{ id: "fair", title: "Fair banner", at: 1 }]);
  tell([{ id: "fair", title: "Fair banner", at: 1 }]);
  tell([]);
  assert.deepEqual(said, [{ type: RECENTS_MESSAGE, items: [{ id: "fair", title: "Fair banner", at: 1 }] }, { type: RECENTS_MESSAGE, items: [] }]);
  assert.doesNotThrow(() => createRecents({})([]));
});
