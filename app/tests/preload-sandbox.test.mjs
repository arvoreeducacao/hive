import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PRELOAD = fileURLToPath(new URL("../main/preload.js", import.meta.url));

const OTHER_MAC = fileURLToPath(new URL("../main/other-mac-preload.js", import.meta.url));

const REACHABLE = new Set(["electron", "events", "timers", "url"]);

let minted = 0;

function runPreload({ withWebCrypto = true, webUtils, platform, file = PRELOAD } = {}) {
  const exposed = new Map();
  const sent = [];
  const electron = {
    contextBridge: { exposeInMainWorld: (name, api) => exposed.set(name, api) },
    ipcRenderer: { on() {}, send: (...args) => sent.push(args), invoke: async () => undefined },
    ...(webUtils ? { webUtils } : {})
  };
  const context = vm.createContext({
    require(name) {
      if (!REACHABLE.has(name)) throw new Error(`module not found: ${name}`);
      return electron;
    },
    ...(platform ? { process: { platform } } : {}),
    ...(withWebCrypto ? { crypto: { randomUUID: () => `page-${++minted}` } } : {})
  });
  vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
  return { exposed, sent };
}

test("every bridge survives the sandbox the window preload runs in", () => {
  const { exposed } = runPreload();
  assert.deepEqual([...exposed.keys()].sort(), ["hiveAway", "hiveBootAgain", "hiveDock", "hiveFiles", "hiveGaze", "hiveLink", "hiveMacPermissions", "hiveMenu", "hiveMicrophone", "hiveOtherMac", "hiveQuit", "hiveSeatWindow", "hiveSignInCode", "hiveSystemSound", "hiveWindow", "seatBrowser"]);
  assert.equal(typeof exposed.get("hiveLink").open, "function");
});

test("the page of another computer gets no hand on this one: no files, no browser, no other windows", () => {
  const { exposed, sent } = runPreload({ file: OTHER_MAC });
  assert.deepEqual([...exposed.keys()].sort(), ["hiveAway", "hiveLink", "hiveMicrophone", "hiveQuit", "hiveVisit", "hiveWindow"]);
  exposed.get("hiveVisit").home();
  assert.deepEqual(sent, [["hive:mac-home"]]);
});

test("only a Mac offers the side dock and the menu bar icon", () => {
  for (const platform of ["win32", "linux", undefined]) assert.equal(runPreload({ platform }).exposed.has("hiveDesk"), false);
  const { exposed, sent } = runPreload({ platform: "darwin" });
  exposed.get("hiveDesk").show({ dock: true });
  assert.deepEqual(sent.at(-1), ["hive:desk", { dock: true }]);
});

test("only a Mac offers a clear window", () => {
  for (const platform of ["win32", "linux", undefined]) assert.equal(runPreload({ platform }).exposed.get("hiveWindow").glass, undefined);
  const { exposed, sent } = runPreload({ platform: "darwin" });
  exposed.get("hiveWindow").glass(true, "light");
  exposed.get("hiveWindow").glass(false);
  assert.deepEqual(sent, [["hive:window-glass", true, "light"], ["hive:window-glass", false, "system"]]);
});

test("the window bridge hands main how the next entry looks", () => {
  const { exposed, sent } = runPreload();
  exposed.get("hiveWindow").keepEntry({ look: "cell", paper: "#FAFDFF" });
  assert.deepEqual(sent, [["hive:entry", { look: "cell", paper: "#FAFDFF" }]]);
});

test("the dock bridge hands main a whole count and asks for the window back", () => {
  const { exposed, sent } = runPreload();
  const dock = exposed.get("hiveDock");
  dock.badge(3.7);
  dock.badge(-2);
  dock.badge("x");
  dock.reveal();
  assert.deepEqual(sent, [["hive:badge", 3], ["hive:badge", 0], ["hive:badge", 0], ["hive:reveal"]]);
});

test("the file bridge asks main for a native drag with only a chat name and a path", async () => {
  const invoked = [];
  const exposed = new Map();
  const electron = {
    contextBridge: { exposeInMainWorld: (name, api) => exposed.set(name, api) },
    ipcRenderer: { on() {}, send() {}, invoke: async (...args) => { invoked.push(args); return { ok: true }; } }
  };
  const context = vm.createContext({ require: () => electron, crypto: { randomUUID: () => "page" } });
  vm.runInContext(readFileSync(PRELOAD, "utf8"), context, { filename: PRELOAD });
  assert.deepEqual(await exposed.get("hiveFiles").drag({ name: "fix-login", path: "src/a.js", extra: "dropped" }), { ok: true });
  assert.deepEqual(JSON.parse(JSON.stringify(invoked)), [["hive:file-drag", { name: "fix-login", path: "src/a.js" }]]);
});

test("the preload asks for nothing the sandbox withholds", () => {
  for (const name of ["node:crypto", "crypto", "node:os", "fs", "node:path"]) {
    assert.equal(REACHABLE.has(name), false);
  }
  assert.doesNotThrow(() => runPreload());
});

test("each page carries its own name on the wire", () => {
  const first = runPreload();
  const second = runPreload();
  first.exposed.get("hiveLink").open("/events", {});
  second.exposed.get("hiveLink").open("/events", {});
  const nameOf = (run) => run.sent.find(([channel]) => channel === "hive:open")[3];
  assert.equal(typeof nameOf(first), "string");
  assert.notEqual(nameOf(first), "");
  assert.notEqual(nameOf(first), nameOf(second));
});

test("a context without web crypto still names the page", () => {
  const { exposed, sent } = runPreload({ withWebCrypto: false });
  exposed.get("hiveLink").open("/events", {});
  const name = sent.find(([channel]) => channel === "hive:open")[3];
  assert.equal(typeof name, "string");
  assert.notEqual(name, "");
});

test("the permissions bridge asks main for the state and for one kind by name", () => {
  const { exposed } = runPreload();
  const bridge = exposed.get("hiveMacPermissions");
  assert.equal(typeof bridge.now, "function");
  assert.equal(typeof bridge.open, "function");
  assert.equal(typeof bridge.hear, "function");
});

test("a dropped folder hands its path over, and an app without the bridge hands back nothing", () => {
  const folder = { name: "hive" };
  const { exposed } = runPreload({ webUtils: { getPathForFile: (file) => (file === folder ? "/Users/me/hive" : "") } });
  assert.equal(exposed.get("hiveFiles").pathOf(folder), "/Users/me/hive");
  assert.equal(runPreload().exposed.get("hiveFiles").pathOf(folder), "");
});
