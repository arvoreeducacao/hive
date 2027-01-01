import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createChatLeft } from "../lib/chat-left.mjs";

const pull = (key, over = {}) => ({ key, repo: key.split("#")[0], number: 1, title: `feat: ${key}`, state: "MERGED", url: `https://example.com/${key}`, files: 3, mine: true, updatedAt: "2026-12-01T10:00:00Z", ...over });

function place(over = {}) {
  const sessionsDir = mkdtempSync(join(tmpdir(), "left-"));
  writeFileSync(join(sessionsDir, "shop.json"), JSON.stringify({
    session_id: "chat-1",
    board: { items: [
      { id: 1, title: "Fix the cart", state: "done", at: 1, closedAt: 5 },
      { id: 2, words: "and the\n  coupon", state: "queued", at: 2 },
      { id: 3, title: "thanks", state: "none", at: 3 }
    ] }
  }));
  const pulls = { "o/shop#1": pull("o/shop#1"), "o/shop#2": pull("o/shop#2", { updatedAt: "2026-12-02T10:00:00Z" }), "o/lib#7": pull("o/lib#7", { mine: false }), "o/lib#8": pull("o/lib#8", { mine: false }) };
  let reads = 0;
  let clock = 0;
  const left = createChatLeft({
    sessionsDir,
    isSeatName: (name) => /^[a-z-]+$/.test(name),
    memories: async () => { reads += 1; return [{ id: "a", name: "a", title: "Prices", description: "from\nthe sheet", origin: "chat-1", at: 3 }, { id: "b", name: "b", hook: "newer", origin: "chat-1", at: 8 }, { id: "c", name: "c", origin: "chat-2", at: 9 }]; },
    registry: async () => ["o/shop#1", "o/shop#2", "o/lib#7"].map((key) => ({ key, session: "shop" })),
    links: async () => [{ key: "o/lib#8", session: "shop" }, { key: "o/shop#1", session: "other" }],
    prOf: (key) => pulls[key],
    errands: () => ({ shop: { by: "boss" }, "cart-tests": { by: "shop", at: 2 }, "coupon-copy": { by: "shop", at: 1 } }),
    now: () => clock,
    ...over
  });
  return { left, reads: () => reads, later: (ms) => { clock += ms; } };
}

test("a chat says what was asked, what it made and which chats it is tied to", async () => {
  const { left } = place();
  const said = await left({ id: "chat-1", seat: "shop" });
  assert.deepEqual(said.asked, [{ key: "1", title: "Fix the cart", state: "done", at: 5 }, { key: "2", title: "and the coupon", state: "queued", at: 2 }]);
  assert.deepEqual(said.memories, [{ id: "b", title: "b", said: "newer", at: 8 }, { id: "a", title: "Prices", said: "from the sheet", at: 3 }]);
  assert.equal(said.by, "boss");
  assert.deepEqual(said.opened, ["coupon-copy", "cart-tests"]);
});

test("a pull request the chat only read about is not on the list, unless the person tied it to the chat", async () => {
  const { left } = place();
  const { prs } = await left({ id: "chat-1", seat: "shop" });
  assert.deepEqual(prs.map((one) => one.key), ["o/shop#2", "o/lib#8", "o/shop#1"]);
});

test("the board of a seat that was given to another chat stays with that chat", async () => {
  const { left } = place();
  assert.deepEqual((await left({ id: "chat-9", seat: "shop" })).asked, []);
});

test("a chat with no seat, or with a name that is not one, still says the memories it wrote", async () => {
  const { left } = place();
  for (const seat of ["", "../shop"]) {
    const said = await left({ id: "chat-1", seat });
    assert.deepEqual([said.asked, said.prs, said.by, said.opened], [[], [], "", []]);
    assert.equal(said.memories.length, 2);
  }
  assert.deepEqual(await left({ id: "", seat: "shop" }), { asked: [], prs: [], memories: [], by: "", opened: [] });
});

test("the memories are read once for a minute, and one that failed is an empty list", async () => {
  const { left, reads, later } = place();
  await left({ id: "chat-1" });
  await left({ id: "chat-2" });
  assert.equal(reads(), 1);
  later(60_000);
  await left({ id: "chat-1" });
  assert.equal(reads(), 2);
  const broken = place({ memories: async () => { throw new Error("no folder"); } });
  assert.deepEqual((await broken.left({ id: "chat-1" })).memories, []);
});
