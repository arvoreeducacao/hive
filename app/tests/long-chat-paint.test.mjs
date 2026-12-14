import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { svConvFlushAll, svConvLine, svConvPeer, svConvSaid, svConvSeed, svConvShow, svConvShowNow, svConvToggle, svConvTool, svConvToolLanded } = await app("conversation-model");
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");

const APP = fileURLToPath(new URL("..", import.meta.url));

let seq = 0;

function seat() {
  const painted = [];
  return {
    name: `long-${++seq}`, tag: `long-${seq}`, conv: svConvSeed(), atBottom: true, tools: new Map(), turnOpen: false,
    scroll: document.createElement("div"),
    convView: { show: (next) => painted.push(next) },
    painted
  };
}

function ran(e, id, command) {
  svConvTool(e, { id, name: "Bash", input: { command } }, true);
  svConvToolLanded(e, { tool_use_id: id, content: "ok" }, true);
}

function turn(e, n, { open = false } = {}) {
  const ask = svConvLine(e, "sv-user", `question ${n}`);
  for (let k = 0; k < 3; k++) ran(e, `t${n}-${k}`, `npm test -- case-${n}-${k}`);
  if (!open) svConvSaid(e, `answer ${n}`);
  return ask;
}

function longChat(e) {
  for (let n = 0; n < 4; n++) turn(e, n);
  const ask = turn(e, 4, { open: true });
  e.turnOpen = true;
  svConvFlushAll();
  return ask;
}

function wholeRows(e) {
  svConvShow(e);
  svConvFlushAll();
  return e.painted.at(-1).rows;
}

test("a new tool call in the open turn keeps the rows of every earlier turn as they were", () => {
  const e = seat();
  const ask = longChat(e);
  const first = e.painted.at(-1).rows;
  svConvTool(e, { id: "t-new", name: "Read", input: { file_path: "/repo/src/load.js" } }, true);
  svConvFlushAll();
  const second = e.painted.at(-1).rows;
  const at = first.findIndex((row) => row.key === ask.key);
  assert.ok(at > 4, "the earlier turns drew rows before the open one");
  for (let i = 0; i < at; i++) assert.equal(second[i], first[i], `row ${i} of a settled turn was derived again`);
  assert.notEqual(second[at], first[at], "the open turn was not derived again");
  assert.deepEqual(second, wholeRows(e));
});

test("a change to a block in a settled turn derives every turn again", () => {
  const e = seat();
  svConvLine(e, "sv-user", "question 0");
  svConvTool(e, { id: "slow", name: "Bash", input: { command: "npm run build" } }, true);
  svConvSaid(e, "answer 0");
  for (let n = 1; n < 4; n++) turn(e, n);
  turn(e, 4, { open: true });
  e.turnOpen = true;
  svConvFlushAll();
  const first = e.painted.at(-1).rows;
  svConvToolLanded(e, { tool_use_id: "slow", content: "built", is_error: true }, true);
  svConvFlushAll();
  const second = e.painted.at(-1).rows;
  assert.notEqual(second[0], first[0], "the settled turn kept rows from before its tool landed");
  assert.deepEqual(second, wholeRows(e));
});

test("opening a fold in a settled turn derives every turn again", () => {
  const e = seat();
  longChat(e);
  const fold = e.painted.at(-1).rows.find((row) => row.kind === "turn-fold");
  assert.equal(fold.open, false);
  svConvToggle(e, "unfolded", fold.fold);
  const opened = e.painted.at(-1).rows.find((row) => row.key === fold.key);
  assert.equal(opened.open, true);
  assert.deepEqual(e.painted.at(-1).rows, wholeRows(e));
});

test("a new question starts a new open turn and the turn before it settles", () => {
  const e = seat();
  longChat(e);
  e.turnOpen = false;
  svConvSaid(e, "answer 4");
  const ask = svConvLine(e, "sv-user", "question 5");
  e.turnOpen = true;
  ran(e, "t5-0", "npm test");
  svConvFlushAll();
  const rows = e.painted.at(-1).rows;
  assert.equal(rows.filter((row) => row.key === ask.key).length, 1);
  assert.deepEqual(rows, wholeRows(e));
});

test("a message from another chat that opens the last turn keeps its sender on a tail paint", () => {
  const e = seat();
  turn(e, 0);
  const peer = svConvPeer(e, "seat-x", false);
  const ask = svConvLine(e, "sv-user peer", "hello from seat-x");
  e.turnOpen = true;
  svConvFlushAll();
  ran(e, "peer-0", "npm test");
  svConvFlushAll();
  const rows = e.painted.at(-1).rows;
  assert.equal(rows.some((row) => row.key === peer.key), false, "the sender's line was drawn as a row of its own");
  assert.equal(rows.find((row) => row.key === ask.key).from.name, "seat-x");
  assert.deepEqual(rows, wholeRows(e));
});

function liveSeat() {
  const name = `long-live-${++seq}`;
  st.data = { ...(st.data || {}), sessions: [{ name, where: "local", state: "working" }], drafts: {}, spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.appendChild(e.host);
  e.ws = { readyState: 1, send() {} };
  return e;
}

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

test("the page a tail paint draws is the page a whole paint draws", async () => {
  const e = liveSeat();
  let at = 0;
  for (let n = 0; n < 4; n++) {
    svEvent(e, { type: "user", subtype: "say", cid: `ask-${n}`, seq: ++at, message: { role: "user", content: [{ type: "text", text: `question ${n}` }] } });
    for (let k = 0; k < 2; k++) {
      svEvent(e, { type: "assistant", seq: ++at, message: { content: [{ type: "tool_use", id: `p${n}-${k}`, name: "Read", input: { file_path: `/repo/src/part-${n}-${k}.js` } }] } });
      svEvent(e, { type: "user", seq: ++at, message: { content: [{ type: "tool_result", tool_use_id: `p${n}-${k}`, content: "read" }] } });
    }
    svEvent(e, { type: "assistant", seq: ++at, message: { content: [{ type: "text", text: `answer **${n}**` }] } });
    if (n < 3) svEvent(e, { type: "result", seq: ++at });
  }
  svEvent(e, { type: "driver", subtype: "turn_started", seq: ++at });
  await nextFrame();
  for (let k = 0; k < 4; k++) {
    svEvent(e, { type: "assistant", seq: ++at, message: { content: [{ type: "tool_use", id: `live-${k}`, name: "Bash", input: { command: `npm test -- part-${k}` } }] } });
    await nextFrame();
    svEvent(e, { type: "user", seq: ++at, message: { content: [{ type: "tool_result", tool_use_id: `live-${k}`, content: "ok" }] } });
    svEvent(e, { type: "assistant", seq: ++at, message: { content: [{ type: "text", text: `part ${k} is done` }] } });
    await nextFrame();
  }
  const tail = e.scroll.innerHTML;
  assert.match(tail, /part 3 is done/);
  assert.match(tail, /answer <b>0<\/b>/);
  svConvShowNow(e);
  assert.equal(e.scroll.innerHTML, tail);
});

test("a row that grows after its first frame keeps a chat at the bottom stuck to it", () => {
  const real = globalThis.ResizeObserver;
  const observers = [];
  globalThis.ResizeObserver = class {
    constructor(then) { this.then = then; this.watched = []; observers.push(this); }
    observe(el) { this.watched.push(el); }
    unobserve(el) { this.watched.splice(this.watched.indexOf(el), 1); }
    disconnect() { this.watched.length = 0; }
  };
  try {
    const e = liveSeat();
    const tailWatch = () => observers.find((seen) => seen.watched.includes(e.scroll.lastElementChild));
    for (let n = 0; n < 60; n++) svConvSaid(e, `answer ${n}`);
    svConvFlushAll();
    assert.equal(tailWatch()?.watched.length, 48, "it watches only the rows near the end");
    assert.equal(tailWatch().watched.at(-1), e.scroll.lastElementChild);
    svConvSaid(e, "answer 60");
    svConvFlushAll();
    assert.equal(tailWatch()?.watched.length, 48, "rows that leave the end stop being watched");
    assert.ok(tailWatch().watched.every((el) => el.parentNode === e.scroll));
    Object.defineProperty(e.scroll, "scrollHeight", { value: 9000, configurable: true });
    e.atBottom = true;
    e.scroll.scrollTop = 0;
    tailWatch().then([]);
    assert.equal(e.scroll.scrollTop, 9000);
    e.atBottom = false;
    e.scroll.scrollTop = 120;
    tailWatch().then([]);
    assert.equal(e.scroll.scrollTop, 120, "a chat scrolled up was pulled to the bottom");
  } finally {
    globalThis.ResizeObserver = real;
  }
});

test("chat rows off screen skip their layout, and rows folded for find-in-page stay folded", () => {
  const css = readFileSync(join(APP, "assets", "timeline.css"), "utf8");
  const rule = /\.sv-scroll > :not\(\[hidden\]\) \{([^}]*)\}/.exec(css)?.[1] || "";
  assert.match(rule, /content-visibility: auto/);
  assert.match(rule, /contain-intrinsic-block-size: auto \d+px/, "a row seen once keeps its height when it leaves the screen");
  assert.match(rule, /flex-shrink: 0/, "a skipped row shrinks to nothing in the chat's column");
});

test("a steered message keeps painting its mark, which sits above the row's own box", () => {
  const css = readFileSync(join(APP, "assets", "timeline.css"), "utf8");
  assert.match(css, /\.sv-scroll > \.sv-user\.tl-steer \{ content-visibility: visible; \}/);
});

test("closing a chat stops watching its rows for size changes", () => {
  const seats = readFileSync(join(APP, "src", "app", "structured-seats.js"), "utf8");
  const forget = seats.slice(seats.indexOf("function forgetStruct("), seats.indexOf("\n}\n", seats.indexOf("function forgetStruct(")));
  assert.match(forget, /e\.tailWatch\?\.disconnect\(\);/);
});
