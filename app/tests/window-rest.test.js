const { test } = require("node:test");
const assert = require("node:assert");
const { REST_EVERY_MS, createWindowRest, restPage } = require("../main/window-rest.js");

const MB = 1048576;

function fakeWindow({ attached = false, gone = false, breaks = false } = {}) {
  const sent = [];
  let on = attached;
  let held = 640;
  return {
    sent,
    attached: () => on,
    isDestroyed: () => gone,
    webContents: {
      isDestroyed: () => gone,
      debugger: {
        isAttached: () => on,
        attach() { on = true; },
        detach() { on = false; },
        async sendCommand(name) {
          sent.push(name);
          if (breaks) throw new Error("the page went away");
          if (name === "HeapProfiler.collectGarbage") held = 210;
          return { totalSize: held * MB, usedSize: 70 * MB };
        }
      }
    }
  };
}

function start(windows, state = { unwatched: true }) {
  const said = [];
  let tick = null;
  const rest = createWindowRest({ windows: () => windows, unwatched: () => state.unwatched, say: (line) => said.push(line), every: (fn, ms) => { tick = { fn, ms }; return 7; }, halt: () => {} });
  return { rest, said, state, tick: () => tick.fn(), every: () => tick.ms };
}

test("a window that rests gives back what it held, and the debugger lets it go", async () => {
  const win = fakeWindow();
  assert.deepEqual(await restPage(win.webContents), { held: 640, kept: 210, used: 70 });
  assert.equal(win.attached(), false);
});

test("a window somebody is inspecting, or one that closed, is left alone", async () => {
  const inspected = fakeWindow({ attached: true });
  const closed = fakeWindow({ gone: true });
  const run = start([inspected, closed]);
  await run.rest.rest();
  assert.deepEqual([inspected.sent, closed.sent, run.said], [[], [], []]);
  assert.equal(inspected.attached(), true);
});

test("a window that breaks halfway is let go, and the next one still rests", async () => {
  const broken = fakeWindow({ breaks: true });
  const fine = fakeWindow();
  const run = start([broken, fine]);
  await run.rest.rest();
  assert.equal(broken.attached(), false);
  assert.deepEqual(run.said, ["hive: a window rested, 640 MB to 210 MB, 70 MB in use"]);
});

test("the windows rest again every ten minutes, and only while nobody is looking", async () => {
  const win = fakeWindow();
  const run = start([win], { unwatched: false });
  assert.equal(run.every(), REST_EVERY_MS);
  assert.equal(REST_EVERY_MS, 600000);
  run.tick();
  assert.deepEqual(win.sent, []);
  run.state.unwatched = true;
  run.tick();
  await new Promise((done) => setImmediate(done));
  assert.ok(win.sent.includes("HeapProfiler.collectGarbage"));
});

test("whoever comes back in the middle does not wait for the other windows", async () => {
  const state = { unwatched: true };
  const first = fakeWindow();
  const second = fakeWindow();
  const ask = first.webContents.debugger.sendCommand;
  first.webContents.debugger.sendCommand = async (name) => { state.unwatched = false; return ask(name); };
  const run = start([first, second], state);
  await run.rest.rest();
  assert.equal(first.attached(), false);
  assert.deepEqual(second.sent, []);
});
