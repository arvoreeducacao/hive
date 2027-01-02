import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const asked = [];
const bytes = { code: "print(1)" };
dom.hiveFiles = { pathOf: () => "", opened: async (id) => (bytes[id] ? new TextEncoder().encode(bytes[id]) : null) };
let switches = { code: false, folders: true };
const set = [];
dom.hiveFinder = { now: async () => switches, set: async (what, on, label) => { set.push([what, on, label]); switches = { ...switches, [what]: on }; return { ok: true, now: switches }; } };

globalThis.fetch = async (url) => {
  asked.push(String(url));
  const said = String(url) === "/api/projects" ? { hub: "acme-hub", projects: [{ name: "site", branch: "main", base: "main" }] } : { ok: true, models: [], branches: [] };
  return { ok: true, status: 200, json: async () => said, text: async () => JSON.stringify(said) };
};

const st = await state();
await views();
await app("arrange");
const { drafts, openDraft } = await app("draft-seat");
const { openFilesInChat, projectAround } = await app("opened-files");
const { $ } = await app("core");
await app("finder-settings");

function hive() {
  st.LIMIT = 4;
  st.data = { hub: "/work/acme-hub", sessions: [], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "blk0", label: "", manual: false, keys: [] }];
  st.block = 0;
  st.focus = 0;
  st.seatsKnown = true;
  st.accountsAsked = true;
  st.open = null;
  st.prs = [];
  for (const d of drafts.values()) d.e.host.remove();
  drafts.clear();
}

const file = (path, over = {}) => ({ id: "code", path, name: path.split("/").pop(), size: 8, folder: false, ...over });
const words = (d) => d.e.host.querySelector("textarea").value;

test("a code file opens a new chat with the file itself, and nothing is sent", async () => {
  hive();
  const d = await openFilesInChat({ files: [file("/elsewhere/main.py")] });
  assert.equal(words(d), "[File #1] ");
  assert.equal(d.e.files.outbound(words(d)).trim(), "@/elsewhere/main.py", "the agent works on the file the person opened, not on a copy");
  assert.equal(d.where, "local");
  assert.equal(d.project, "");
  assert.ok(!asked.some((url) => url.includes("/api/spawn")));
});

test("a file of a project opens the chat in that project", async () => {
  hive();
  const d = await openFilesInChat({ files: [file("/work/acme-hub/site/src/app.js"), file("/work/acme-hub/site/README.md")] });
  assert.equal(d.project, "site");
  assert.equal(d.e.files.count(), 2);
  assert.equal(projectAround("/work/acme-hub/other/a.js"), "");
  assert.equal(projectAround("/work/acme-hub-2/site/a.js"), "");
});

test("a folder is named in the message, and the folder of a project is the place of the chat", async () => {
  hive();
  const outside = await openFilesInChat({ files: [file("/elsewhere/my site", { id: "", size: 0, folder: true })] });
  assert.equal(words(outside), '@"/elsewhere/my site/" ');
  hive();
  const project = await openFilesInChat({ files: [file("/work/acme-hub/site", { id: "", size: 0, folder: true })] });
  assert.equal(project.project, "site");
  assert.equal(words(project), "");
});

test("what the person was writing stays as it is", async () => {
  hive();
  const mine = openDraft("my own words");
  const d = await openFilesInChat({ files: [file("/elsewhere/main.py")] });
  assert.notEqual(d, mine);
  assert.equal(words(mine), "my own words");
});

test("the Finder switches show in This computer and say what they do to the Mac", async () => {
  assert.equal($("set-finder").closest(".pref-pane").dataset.pane, "machines");
  assert.equal($("set-finder").hidden, false);
  assert.equal($("t-finder-folders").getAttribute("aria-pressed"), "true");
  $("t-finder-code").click();
  await new Promise((later) => setTimeout(later, 5));
  assert.deepEqual(set, [["code", true, "Open a Hive chat here"]]);
  assert.equal($("t-finder-code").getAttribute("aria-pressed"), "true");
});
