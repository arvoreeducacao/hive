import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserState, registerBrowserRoutes } from "../routes/browser.mjs";

const home = realpathSync(mkdtempSync(join(tmpdir(), "browser-files-")));
const cwd = join(home, "project");
mkdirSync(cwd);

const routes = new Map();
registerBrowserRoutes((method, path, handler) => routes.set(path, handler), {
  isSeatName: (name) => !!name,
  bodyOf: async (req) => req.body,
  fleet: new Map([["files", { name: "files", where: "local", cwd }]]),
  saveFiles: async () => ({ files: [] }),
  onTheServer: async () => {},
  cloudReach: {},
  typeText: async () => {}
});

async function call(path, body, answer) {
  const said = {};
  const ran = routes.get(path)({ body: { name: "files", ...body } }, {}, new URL(`http://hive${path}`), (out, code = 200) => Object.assign(said, { out, code }));
  for (let turn = 0; turn < 5; turn += 1) await new Promise((next) => setImmediate(next));
  const op = browserState("files")?.ops?.at(-1);
  if (op) {
    said.op = op;
    await routes.get("/api/browser/result")({ body: { id: op.id, ...(answer || { value: "done" }) } }, {}, new URL("http://hive/api/browser/result"), () => {});
  }
  await ran;
  return said;
}

const opOf = ({ op }) => { const { id, ...rest } = op; return rest; };

test("a plain click is the job it always was, and the rest is only there when asked", async () => {
  assert.deepEqual(opOf(await call("/api/browser/click", { ref: "e4", button: "left", double: false, modifiers: [] })), { op: "click", ref: "e4" });
  assert.deepEqual(opOf(await call("/api/browser/click", { ref: "e4", button: "right", double: true, modifiers: ["Shift"] })), { op: "click", ref: "e4", button: "right", double: true, modifiers: ["Shift"] });
  assert.match((await call("/api/browser/click", { ref: "e4", button: "side" })).out.error, /left, right or middle/);
  assert.match((await call("/api/browser/click", { ref: "e4", modifiers: ["Hyper"] })).out.error, /Alt, Control, Meta, Shift/);
});

test("an upload takes several real files, and says when they are to be dropped", async () => {
  const files = ["a.png", "b.png"].map((name) => join(home, name));
  for (const file of files) writeFileSync(file, "x");
  assert.deepEqual(opOf(await call("/api/browser/upload", { ref: "e4", files })), { op: "upload", ref: "e4", files });
  assert.equal(opOf(await call("/api/browser/upload", { ref: "e4", files, drop: true })).drop, true);
  assert.match((await call("/api/browser/upload", { ref: "e4", files: Array(11).fill(files[0]) })).out.error, /10 files/);
  assert.equal((await call("/api/browser/upload", { ref: "e4", files: [join(home, ".env")] })).code, 400);
});

test("a drag needs two refs, and a form needs every ref", async () => {
  assert.deepEqual(opOf(await call("/api/browser/drag", { from: "e1", to: "e2" })), { op: "drag", from: "e1", to: "e2" });
  assert.match((await call("/api/browser/drag", { from: "e1", to: "the column" })).out.error, /from one ref to another/);
  assert.deepEqual(opOf(await call("/api/browser/form", { fields: [{ ref: "e1", value: "Ana" }, { ref: "e2", value: true }] })).fields, [{ ref: "e1", value: "Ana" }, { ref: "e2", value: "true" }]);
  assert.match((await call("/api/browser/form", { fields: [] })).out.error, /no field to fill/);
  assert.match((await call("/api/browser/form", { fields: [{ value: "Ana" }] })).out.error, /needs its ref/);
});

test("a question is accepted unless the chat said no, with the text only when there is one", async () => {
  assert.deepEqual(opOf(await call("/api/browser/dialog", { accept: false })), { op: "dialog", accept: false });
  assert.deepEqual(opOf(await call("/api/browser/dialog", { accept: true, text: "5B" })), { op: "dialog", accept: true, text: "5B" });
});

test("a screenshot is of the screen, of the whole page or of one element", async () => {
  const image = { image: "data:image/png;base64,AA" };
  assert.deepEqual(opOf(await call("/api/browser/shoot", {}, image)), { op: "shoot" });
  assert.deepEqual(opOf(await call("/api/browser/shoot", { full: true }, image)), { op: "shoot", full: true });
  assert.deepEqual(opOf(await call("/api/browser/shoot", { ref: "e9", full: true }, image)), { op: "shoot", ref: "e9" });
  assert.equal((await call("/api/browser/shoot", { ref: "the logo" })).code, 400);
});

test("a wait takes a text, a time, or both", async () => {
  assert.deepEqual(opOf(await call("/api/browser/wait", { seconds: 3 })), { op: "wait", text: "", gone: false, seconds: 3 });
  assert.match((await call("/api/browser/wait", {})).out.error, /nothing to wait for/);
});

test("the downloads come back as lines, and the last one that finished is copied into the chat's folder", async () => {
  const path = join(home, "report.csv");
  writeFileSync(path, "a,b");
  const list = [
    { id: "d1", name: "report.csv", state: "done", bytes: 3, total: 3, path, from: "" },
    { id: "d2", name: "big.zip", state: "running", bytes: 10, total: 100, path: join(home, "big.zip"), from: "" }
  ];
  const asked = await call("/api/browser/downloads", { seconds: 900, saveTo: "assets" }, { value: { list } });
  assert.deepEqual(opOf(asked), { op: "downloads", seconds: 300 });
  const lines = asked.out.value.split("\n");
  assert.match(lines[0], /^report\.csv — done, 3B — /);
  assert.match(lines[1], /^big\.zip — still downloading, 10B of 100B$/);
  assert.equal(lines[2], `copied report.csv to ${join(cwd, "assets", "report.csv")}`);
  assert.equal(readFileSync(join(cwd, "assets", "report.csv"), "utf8"), "a,b");
  assert.match((await call("/api/browser/downloads", { saveTo: "assets" }, { value: { list: [list[1]] } })).out.value, /nothing finished yet/);
  assert.equal((await call("/api/browser/downloads", {}, { value: { list: [] } })).out.value, "");
  assert.match((await call("/api/browser/pdf", { saveTo: "../out" }, { value: { list: [list[0]] } })).out.value, /could not copy report\.csv: save_to is a folder inside/);
});

test("going to an address says where it landed, that it failed, or that it was a file", async () => {
  const landed = await call("/api/browser/navigate", { url: "example.com" }, { value: { url: "https://example.com/", title: "Example" } });
  assert.deepEqual(landed.out, { ok: true, url: "example.com", landed: { url: "https://example.com/", title: "Example" } });
  assert.equal(opOf(landed).op, "landed");
  assert.equal((await call("/api/browser/navigate", { url: "nowhere.example" }, { value: { wrong: "ERR_NAME_NOT_RESOLVED" } })).out.wrong, "ERR_NAME_NOT_RESOLVED");
  assert.equal((await call("/api/browser/navigate", { url: "example.com/a.zip" }, { value: { download: { name: "a.zip", state: "done", path: "/d/a.zip" } } })).out.download.name, "a.zip");
  assert.deepEqual((await call("/api/browser/navigate", { url: "slow.example" }, { value: {} })).out, { ok: true, url: "slow.example" });
});
