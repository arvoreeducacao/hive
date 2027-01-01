import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { applyBindings } = await app("shared");
const { whichAction, whichChord } = await app("brand-face");
const { $ } = await app("core");
const { keysGridModel } = await app("leader-key");
const { palModel } = await app("palette");
const { closeShelf, openShelf, pullShelf, shelfOnScreen } = await app("shelf");
const { learnTheDrive } = await app("chat-and-panes");
await app("themes");

const HERE = fileURLToPath(new URL("..", import.meta.url));
const DRIVE = "https://drive.northwind.example.com";

const asked = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (where) => {
  asked.push(String(where));
  return Promise.resolve({ ok: true, status: 200, json: async () => ({ repo: "", pages: [] }), text: async () => "{}" });
};
after(() => {
  globalThis.fetch = realFetch;
  learnTheDrive("");
});

st.data = { sessions: [], spawning: [], archived: [], pod: { up: false, name: "" } };

const pressed = (binding) => ({ code: binding.code, key: "", altKey: !!binding.alt, ctrlKey: !!binding.ctrl, shiftKey: !!binding.shift, metaKey: !!binding.meta });
const keyRows = () => keysGridModel().groups.flatMap((group) => group.rows).map((row) => row.action);
const paletteActions = () => palModel("shelf").map((row) => row.action).filter(Boolean);

test("without a Drive the shelf keeps every way in it always had", () => {
  learnTheDrive("");
  applyBindings({});
  assert.equal($("btn-shelf").hidden, false, "the ⋯ menu offers the shelf");
  assert.equal(document.documentElement.hasAttribute("data-drive"), false);
  assert.equal(whichAction(pressed(st.keys.shelf)).action, "shelf", "its shortcut opens it");
  assert.ok(keyRows().includes("shelf"), "the shortcut list shows it");
  assert.ok(paletteActions().includes("shelf"), "the palette finds it");
  openShelf();
  assert.equal(shelfOnScreen(), true);
  closeShelf();
});

test("with a Drive the shelf has no way in: no menu entry, no shortcut, no palette row, and an open shelf closes", async () => {
  applyBindings({});
  openShelf();
  assert.equal(shelfOnScreen(), true);
  learnTheDrive(`${DRIVE}/`);
  try {
    assert.equal(st.driveOrigin, DRIVE);
    assert.equal(shelfOnScreen(), false, "the shelf on screen when the hive learned the Drive is closed");
    assert.equal($("btn-shelf").hidden, true, "the ⋯ menu no longer offers it");
    assert.equal(document.documentElement.hasAttribute("data-drive"), true, "the page knows, so the keep-a-print button hides");
    openShelf();
    assert.equal(shelfOnScreen(), false, "nothing opens the shelf viewer");
    assert.equal(whichAction(pressed(st.keys.shelf)), null, "its shortcut goes on to the seat instead of opening a hidden shelf");
    assert.ok(!keyRows().includes("shelf"), "the shortcut list leaves it out");
    assert.ok(keyRows().includes("memories"), "and keeps the rest");
    assert.ok(!paletteActions().includes("shelf"), "the palette leaves it out");
    applyBindings({ leader: "on" });
    assert.equal(whichChord({ code: "KeyE", key: "e", altKey: false, ctrlKey: false, shiftKey: false, metaKey: false }), null, "and so does the leader");
    applyBindings({});
    asked.length = 0;
    await pullShelf(true);
    assert.deepEqual(asked.filter((one) => one.startsWith("/api/shelf")), [], "the app never asks for the shelf's pages");
  } finally {
    learnTheDrive("");
  }
  assert.equal($("btn-shelf").hidden, false, "forgetting the Drive brings the shelf back");
  assert.equal(whichAction(pressed(st.keys.shelf)).action, "shelf");
});

test("a Drive address that is not http is not a Drive", () => {
  learnTheDrive("javascript:alert(1)");
  assert.equal(st.driveOrigin, "");
  assert.equal($("btn-shelf").hidden, false);
});

test("the keep-a-print button under a screenshot is hidden whenever the page knows the Drive", () => {
  const markup = readFileSync(join(HERE, "app.html"), "utf8");
  assert.match(markup, /html\[data-drive\] \.sv-msg \.mkeep \{ display: none; \}/);
});

const APP_DEPS = existsSync(join(HERE, "node_modules", "jsonc-parser"));

const ask = (options) => new Promise((tell) => {
  const out = request({ ...options, timeout: 8000 }, (res) => {
    let said = "";
    res.on("data", (d) => { said += d; });
    res.on("end", () => tell({ code: res.statusCode, body: said }));
  });
  out.on("error", () => tell({ code: 0, body: "" }));
  out.on("timeout", () => { out.destroy(); tell({ code: 0, body: "" }); });
  out.end(options.payload);
});

const untilTrue = async (look, tries = 300) => {
  for (let i = 0; i < tries; i++) {
    if (await look()) return true;
    await new Promise((go) => setTimeout(go, 100));
  }
  return false;
};

test(
  "with a Drive set the hive never clones, pulls or pushes the shelf, says where the pages are, and publishes to the Drive",
  { skip: APP_DEPS ? false : "the app dependencies are not installed, so server.mjs cannot boot here" },
  async () => {
    const heard = [];
    const drive = createServer((req, res) => {
      heard.push(`${req.method} ${req.url}`);
      req.resume();
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "invalid_client_metadata" }));
    });
    await new Promise((ready) => drive.listen(0, "127.0.0.1", ready));
    const driveUrl = `http://127.0.0.1:${drive.address().port}`;

    const home = await mkdtemp(join(tmpdir(), "hive-drive-hides-shelf-"));
    const hub = await mkdtemp(join(tmpdir(), "hive-hub-"));
    const sock = join(home, "hive.sock");
    const config = join(home, "config.jsonc");
    await writeFile(config, JSON.stringify({ shelf: "https://github.com/northwind-example/pages", drive: { url: driveUrl } }));
    const file = join(home, "rfc-a-page-goes-to-the-drive.html");
    await writeFile(file, "<title>A page goes to the Drive</title><p>a page</p>");

    const hive = spawn(process.execPath, ["server.mjs"], {
      cwd: HERE,
      env: {
        ...process.env,
        HIVE_DEV: "", HIVE_POD: "", HIVE_STATE_DIR: home, HIVE_HOME: home, HIVE_HUB: hub, HIVE_CONFIG: config,
        HIVE_SANDBOX: "1", HIVE_NO_SWEEP: "1", HIVE_SOCK: sock
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let said = "";
    hive.stdout.on("data", (d) => { said += d; });
    hive.stderr.on("data", (d) => { said += d; });

    try {
      assert.ok(await untilTrue(async () => /hive at /.test(said)), `the hive never opened its door: ${said}`);

      const where = await ask({ socketPath: sock, path: "/api/drive/where" });
      assert.deepEqual(JSON.parse(where.body), { url: driveUrl });

      const shelf = await ask({ socketPath: sock, path: "/api/shelf?pull=1" });
      assert.equal(shelf.code, 200);
      assert.deepEqual(JSON.parse(shelf.body), { repo: "", pages: [], drive: driveUrl }, "the shelf list says the pages are on the Drive");

      const comment = await ask({
        socketPath: sock, path: "/api/shelf/comment", method: "POST",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ slug: "a-page-goes-to-the-drive", text: "where is it?" })
      });
      assert.equal(comment.code, 400, comment.body);
      assert.match(JSON.parse(comment.body).error, /hides the shelf/, "a comment for the shelf is refused instead of pulling the repo");

      const published = await ask({
        socketPath: sock, path: "/api/shelf/publish", method: "POST",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ name: "artefato-hive-sessao", where: "local", path: file, label: "draft", at: 1787428353481 })
      });
      assert.equal(published.code, 400, published.body);
      assert.match(JSON.parse(published.body).error, /the Drive refused to register the hive/, "the page went to the Drive, which this test refuses");
      assert.ok(heard.includes("POST /gateway/drive/oauth/register"), `the Drive never heard from the hive: ${heard.join(", ")}`);

      assert.equal(existsSync(join(home, "shelf")), false, "the shelf repo was never cloned");
    } finally {
      hive.kill();
      await new Promise((done) => hive.on("exit", done));
      await new Promise((done) => drive.close(done));
    }
  }
);
