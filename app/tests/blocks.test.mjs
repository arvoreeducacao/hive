import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { forgetSeat, hidden, moveBlock, moveSeatToBlock, moveToNewBlock, readBlocks, tidy } = await app("blocks");

st.LIMIT = 4;

const lay = (shape) => {
  st.blocks = shape.map((b, i) => ({ id: `b${i}`, label: "", manual: !!b.manual, keys: [...b.keys] }));
  st.block = 0;
  st.focus = 0;
};

const live = (names) => {
  st.data = { sessions: names.map((n) => ({ name: n, where: "local", state: "idle" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.seatsKnown = true;
};

const beforeTheFleetLands = () => {
  st.data = { sessions: [], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.seatsKnown = false;
};

const goTo = (i) => { st.block = i; };

const realNow = Date.now;

const tidyAfterTheGrace = () => {
  tidy();
  const later = realNow() + 61000;
  Date.now = () => later;
  try { tidy(); } finally { Date.now = realNow; }
};

const keysOf = () => st.blocks.map((b) => [...b.keys]);

test("the blocks are left alone until the fleet has answered, so a boot keeps them", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d", "e"] }]);
  beforeTheFleetLands();
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c"], ["d", "e"]]);
  live(["a", "b", "c", "d", "e"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c"], ["d", "e"]]);
});

test("a block that fits whole into the one before it joins it, and the emptied one goes", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d"] }]);
  live(["a", "b", "c", "d"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"]]);
});

test("a block that does not fit whole gives up nobody — a slice is never taken", () => {
  lay([{ keys: ["a", "b", "c", "d"] }, { keys: ["e", "f"] }]);
  live(["a", "b", "d", "e", "f"]);
  tidyAfterTheGrace();
  assert.deepEqual(keysOf(), [["a", "b", "d"], ["e", "f"]]);
});

test("two blocks left half empty join, in the order they were in", () => {
  lay([{ keys: ["a", "b", "c", "d"] }, { keys: ["e", "f"] }]);
  live(["a", "b", "e", "f"]);
  tidyAfterTheGrace();
  assert.deepEqual(keysOf(), [["a", "b", "e", "f"]]);
});

test("a block arranged by hand neither joins the one before it nor swallows the next", () => {
  lay([{ keys: ["a", "b"] }, { keys: ["c", "d"], manual: true }, { keys: ["e"] }]);
  live(["a", "b", "c", "d", "e"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b"], ["c", "d"], ["e"]]);
});

test("what is left over joins forward one block at a time, never leapfrogging", () => {
  lay([{ keys: ["a"] }, { keys: ["b", "c", "d"] }, { keys: ["e"] }]);
  live(["a", "b", "c", "d", "e"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e"]]);
});

test("a full block is left alone", () => {
  lay([{ keys: ["a", "b", "c", "d"] }, { keys: ["e", "f"] }]);
  live(["a", "b", "c", "d", "e", "f"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e", "f"]]);
});

test("a block named by hand neither gives up its chats nor takes others in", () => {
  lay([{ keys: ["a"], manual: true }, { keys: ["b", "c"] }, { keys: ["d"] }]);
  live(["a", "b", "c", "d"]);
  tidy();
  assert.deepEqual(keysOf(), [["a"], ["b", "c", "d"]]);
});

test("a chat nobody placed lands in the block you are looking at, not in the first with room", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d"] }]);
  live(["a", "b", "c", "d", "e"]);
  goTo(1);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c"], ["d", "e"]]);
});

test("two chats at once fill the block you are on before opening the next", () => {
  lay([{ keys: ["a", "b", "c"] }]);
  live(["a", "b", "c", "d", "e"]);
  goTo(0);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e"]]);
});

test("a new chat with every block full opens the next one", () => {
  lay([{ keys: ["a", "b", "c", "d"] }]);
  live(["a", "b", "c", "d", "e"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e"]]);
});

test("the block you are looking at stays the one you are looking at", () => {
  lay([{ keys: ["a", "b", "c", "d"] }, { keys: ["e", "f", "g", "h"] }, { keys: ["i"] }]);
  live(["a", "b", "c", "d", "e", "f", "g", "h", "i"]);
  goTo(1);
  tidy();
  assert.equal(st.block, 1);
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e", "f", "g", "h"], ["i"]]);
});

test("a chat dropped on another tab leaves its block and lands in that one", () => {
  lay([{ keys: ["a", "b"] }, { keys: ["c"] }]);
  live(["a", "b", "c"]);
  moveSeatToBlock("b", 1);
  assert.deepEqual(keysOf(), [["a"], ["c", "b"]]);
});

test("both blocks turn manual, so tidy does not pull the chat straight back", () => {
  lay([{ keys: ["a", "b"] }, { keys: ["c"] }]);
  live(["a", "b", "c"]);
  moveSeatToBlock("b", 1);
  tidy();
  assert.deepEqual(keysOf(), [["a"], ["c", "b"]]);
});

test("a full block refuses the chat instead of dropping it, and leaves it where it was", () => {
  lay([{ keys: ["a"] }, { keys: ["b", "c", "d", "e"] }]);
  live(["a", "b", "c", "d", "e"]);
  moveSeatToBlock("a", 1);
  assert.deepEqual(keysOf(), [["a"], ["b", "c", "d", "e"]]);
});

test("dropping a chat on the tab it already sits in changes nothing", () => {
  lay([{ keys: ["a", "b"] }, { keys: ["c"] }]);
  live(["a", "b", "c"]);
  moveSeatToBlock("a", 0);
  assert.deepEqual(keysOf(), [["a", "b"], ["c"]]);
});

test("a chat sent to a block of its own leaves the one it shared", () => {
  lay([{ keys: ["a", "b", "c"] }]);
  live(["a", "b", "c"]);
  moveToNewBlock("b");
  assert.deepEqual(keysOf(), [["a", "c"], ["b"]]);
});

test("the only chat of a block is already alone, so nothing is opened for it", () => {
  lay([{ keys: ["a"] }, { keys: ["b"] }]);
  live(["a", "b"]);
  moveToNewBlock("a");
  assert.deepEqual(keysOf(), [["a"], ["b"]]);
});

test("a job whose seat is already alive shows the seat, even while the server still lists the job, and the open chat follows", () => {
  lay([{ keys: ["a", "job:n2"] }]);
  live(["a", "kimi-tile-probe"]);
  st.data.spawning = [{ id: "n2", name: "kimi-tile-probe", where: "local", step: "opening", mission: "pong", landed: 1, settled: true }];
  st.open = "job:n2";
  tidy();
  assert.deepEqual(keysOf(), [["a", "kimi-tile-probe"]]);
  assert.equal(st.open, "kimi-tile-probe");
  st.open = null;
});

test("a chat being born under a name a live seat still answers to keeps its own card", () => {
  lay([{ keys: ["amigao-me-ajuda-a", "job:n4"] }]);
  live(["amigao-me-ajuda-a"]);
  st.data.spawning = [{ id: "n4", name: "amigao-me-ajuda-a", where: "cloud", step: "starting", mission: "outro pedido", settled: false }];
  st.open = "job:n4";
  tidy();
  assert.deepEqual(keysOf(), [["amigao-me-ajuda-a", "job:n4"]], "the new chat was folded into the seat that already had the name");
  assert.equal(st.open, "job:n4");
  st.open = null;
});

test("a job still in flight, with no seat yet, keeps its card", () => {
  lay([{ keys: ["a", "job:n3"] }]);
  live(["a"]);
  st.data.spawning = [{ id: "n3", name: "", where: "local", step: "naming", mission: "x" }];
  tidy();
  assert.deepEqual(keysOf(), [["a", "job:n3"]]);
});

test("a chat missing from one answer of the server keeps its place, and is back where it was when the server lists it again", () => {
  lay([{ keys: ["a", "b", "c", "d"] }, { keys: ["e", "f"] }]);
  live(["a", "b", "c", "d", "e", "f"]);
  tidy();
  live(["e", "f"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e", "f"]], "a pod or tmux hiccup threw the missing chats out of their blocks");
  live(["f", "e", "d", "c", "b", "a"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"], ["e", "f"]]);
});

test("an empty answer right after a restart moves nobody", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d", "e"] }]);
  live([]);
  tidy();
  live(["a", "b", "c", "d", "e"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b", "c"], ["d", "e"]]);
});

test("a chat gone for longer than a minute leaves its place", () => {
  lay([{ keys: ["a", "b", "c", "d"] }, { keys: ["e", "f"] }]);
  live(["a", "b", "d", "e", "f"]);
  tidyAfterTheGrace();
  assert.deepEqual(keysOf(), [["a", "b", "d"], ["e", "f"]]);
});

test("a chat the person closes leaves its place at once, without waiting the minute", () => {
  lay([{ keys: ["a", "b", "c"] }]);
  live(["a", "b", "c"]);
  tidy();
  forgetSeat("b");
  live(["a", "c"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "c"]]);
});

const closedByTheServer = (alive, shut) => {
  live(alive);
  st.data.shut = shut;
};

test("a chat that closed itself leaves its place at once, like one the person closed", () => {
  lay([{ keys: ["a", "b", "c"] }]);
  live(["a", "b", "c"]);
  tidy();
  closedByTheServer(["a", "c"], ["b"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "c"]]);
});

test("the tab left with only chats that closed themselves goes at once, not a minute later as a tab with no name", () => {
  lay([{ keys: ["a", "b", "c"], manual: true }, { keys: ["d", "e", "f"], manual: true }]);
  live(["a", "b", "c", "d", "e", "f"]);
  tidy();
  closedByTheServer(["a", "b", "c", "d"], ["e", "f"]);
  moveSeatToBlock("d", 0);
  assert.deepEqual(keysOf(), [["a", "b", "c", "d"]]);
});

test("a chat closed on purpose and opened again under the same name keeps its place", () => {
  lay([{ keys: ["a", "b"] }]);
  closedByTheServer(["a", "b"], ["b"]);
  tidy();
  assert.deepEqual(keysOf(), [["a", "b"]]);
});

test("a hidden chat that closed itself leaves the hidden list at once", () => {
  lay([{ keys: ["a"] }]);
  live(["a", "b"]);
  hidden.set("b", { armed: true });
  tidy();
  closedByTheServer(["a"], ["b"]);
  tidy();
  assert.ok(!hidden.has("b"), "a chat that closed itself stayed in the hidden list for the minute of grace");
});

test("a hidden chat missing for a moment stays hidden", () => {
  lay([{ keys: ["a"] }]);
  live(["a", "b"]);
  hidden.set("b", { armed: true });
  tidy();
  live(["a"]);
  tidy();
  live(["a", "b"]);
  tidy();
  assert.ok(hidden.has("b"), "a hidden chat came back into the grid after a hiccup");
  assert.deepEqual(keysOf(), [["a"]]);
  hidden.delete("b");
});

test("a block dragged above another lands there, and the block on screen stays on screen", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d", "e"] }, { keys: ["f", "g", "h"] }]);
  live(["a", "b", "c", "d", "e", "f", "g", "h"]);
  goTo(0);
  assert.equal(moveBlock(2, 0, false), true);
  assert.deepEqual(keysOf(), [["f", "g", "h"], ["a", "b", "c"], ["d", "e"]]);
  assert.deepEqual([...st.blocks[st.block].keys], ["a", "b", "c"]);
});

test("a block dragged below another lands right after it", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d", "e"] }, { keys: ["f", "g", "h"] }]);
  live(["a", "b", "c", "d", "e", "f", "g", "h"]);
  assert.equal(moveBlock(0, 1, true), true);
  assert.deepEqual(keysOf(), [["d", "e"], ["a", "b", "c"], ["f", "g", "h"]]);
});

test("a drag never joins blocks: neither the moved block nor the ones it left side by side", () => {
  lay([{ keys: ["a"] }, { keys: ["b", "c", "d", "e"] }, { keys: ["f"] }]);
  live(["a", "b", "c", "d", "e", "f"]);
  assert.equal(moveBlock(1, 2, true), true);
  tidy();
  assert.deepEqual(keysOf(), [["a"], ["f"], ["b", "c", "d", "e"]]);
});

test("a block dropped where it already is stays put", () => {
  lay([{ keys: ["a", "b", "c"] }, { keys: ["d", "e"] }]);
  assert.equal(moveBlock(0, 1, false), false, "above the next block is where it already is");
  assert.equal(moveBlock(1, 0, true), false, "below the block before it is where it already is");
  assert.equal(moveBlock(0, 0, true), false);
  assert.deepEqual(keysOf(), [["a", "b", "c"], ["d", "e"]]);
  assert.equal(st.blocks.some((b) => b.manual), false);
});

test("blocks saved inside the old workspaces all come back, in their order, with no workspace on them", () => {
  const was = localStorage.getItem("hive.blocks");
  localStorage.setItem("hive.blocks", JSON.stringify([
    { id: "x", ws: "w0", label: "crm", manual: true, keys: ["a"] },
    { id: "y", ws: "w1", label: "", manual: false, keys: ["b", "c"] }
  ]));
  try {
    const blocks = readBlocks();
    assert.deepEqual(blocks.map((b) => [b.id, b.label, b.keys]), [["x", "crm", ["a"]], ["y", "", ["b", "c"]]]);
    assert.equal(blocks.some((b) => "ws" in b), false);
  } finally {
    if (was === null) localStorage.removeItem("hive.blocks");
    else localStorage.setItem("hive.blocks", was);
  }
});
