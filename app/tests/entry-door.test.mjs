import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const entry = createRequire(import.meta.url)("../main/entry.js");
const page = readFileSync(join(HERE, "app.html"), "utf8");
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

const asked = (path, method = "GET") => ({ url: `hive://app${path}`, method });

const doorTo = (files, gate = entry.createGate()) => ({
  gate,
  door: entry.createDoor({
    gate,
    root: () => "/hive/app",
    read: async (path) => {
      if (!(path in files)) throw new Error("ENOENT");
      return files[path];
    }
  })
});

test("the page comes from the disk while the server is still starting", async () => {
  const { door } = doorTo({ "/hive/app/app.html": "<p>page</p>", "/hive/app/assets/cell.css": "a{}" });
  const page = await door(asked("/"));
  assert.equal(await page.text(), "<p>page</p>");
  assert.match(page.headers.get("content-type"), /^text\/html/);
  const sheet = await door(asked("/assets/cell.css?v=2"));
  assert.match(sheet.headers.get("content-type"), /^text\/css/);
});

test("a question for the server waits at the gate and then goes to the server", async () => {
  const { door, gate } = doorTo({});
  let answered = false;
  const waiting = [asked("/api/config"), asked("/assets/not-here.js"), asked("/", "POST")].map((one) => door(one));
  Promise.all(waiting).then(() => { answered = true; });
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(answered, false);
  gate.open();
  assert.deepEqual(await Promise.all(waiting), [null, null, null]);
});

test("once the server answers, every file comes from the server again", async () => {
  const { door, gate } = doorTo({ "/hive/app/app.html": "old" });
  gate.open();
  assert.equal(await door(asked("/")), null);
});

test("the door only reaches the files of the page", () => {
  for (const path of ["/server.mjs", "/assets/../server.mjs", "/assets/%2e%2e/server.mjs", "/api/config", "/vendor/anything.mjs", "/constructor"]) {
    assert.equal(entry.pageFile(path), "", `${path} was handed out from the disk`);
  }
  assert.equal(entry.pageFile("/"), "app.html");
});

test("the door finds every file the page asks for before the server is up", () => {
  const wanted = [...page.matchAll(/(?:href|src)="(\/(?:assets|vendor)\/[^"]+)"/g)].map((hit) => hit[1]).filter((path) => !path.startsWith("/assets/dist/"));
  assert.ok(wanted.length > 30, "this test lost its subject");
  for (const path of wanted) assert.ok(existsSync(join(HERE, entry.pageFile(path))), `${path} has no file behind the door`);
});

test("the door and the server send the same file for the same address", () => {
  for (const [path, file] of Object.entries(entry.ELSEWHERE)) {
    if (path === "/") continue;
    assert.ok([file, `./${file}`].some((one) => server.includes(`"${path}": ["${one}"`)), `${path} is another file on the server`);
  }
});

test("only the Conversation look, with a colour the window can take, opens straight on the page", () => {
  const said = { look: "cell", paper: "#FAFDFF", clear: true, tone: "light", lights: { x: 16, y: 18 } };
  assert.deepEqual(entry.savedEntry(JSON.stringify(said)), said);
  assert.equal(entry.readEntry({ ...said, look: "classic" }), null);
  assert.equal(entry.readEntry({ ...said, paper: "url(x)" }), null);
  assert.equal(entry.savedEntry("{}"), null);
  assert.equal(entry.savedEntry("not json"), null);
  assert.deepEqual(entry.readEntry({ look: "cell", paper: "#000000", clear: 1, tone: "loud", lights: { x: "a" } }), { look: "cell", paper: "#000000", clear: false, tone: "system", lights: null });
});

test("the window waits for the drawn page, and never for long", async () => {
  const windowThat = (executeJavaScript) => ({ webContents: { mainFrame: { executeJavaScript } } });
  assert.equal(await entry.onceDrawn(windowThat(async () => true)), true);
  assert.equal(await entry.onceDrawn(windowThat(async () => { throw new Error("gone"); })), false);
  assert.equal(await entry.onceDrawn(windowThat(() => new Promise(() => {})), 10), false);
});
