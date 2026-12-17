import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = (url) => {
  const said = String(url);
  if (said.startsWith("/api/changes?")) return Promise.resolve(answered({ state: "ok", branch: "feat/mobile", files: [{ path: "src/app.ts", status: "M", added: 3, removed: 1 }] }));
  if (said.startsWith("/api/changes/diff?")) return Promise.resolve(answered({ state: "ok", hunks: [] }));
  if (said.startsWith("/api/checkpoints")) return Promise.resolve(answered({ turns: [] }));
  if (said.startsWith("/api/device/list")) return Promise.resolve(answered({ ok: true, avds: ["hive-pixel"], running: [], sims: [] }));
  if (said.startsWith("/api/device/open")) return Promise.resolve(answered({ ok: true }));
  return Promise.resolve(answered({ sessions: [], ok: true }));
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

const st = await state();
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
await app("hold-numbers");
const panes = await app("chat-and-panes");
const panel = await app("side-panel");
await app("side-panel-diff");
await app("chat-bar");
await app("agent-surfaces");

bootSolid();

const DEVICE = { platform: "android", avd: "hive-pixel", serial: "emulator-5554", booted: true, busy: true, app: "com.acme.reader", width: 1080, height: 2400, at: 1700000000000, want: 0 };

function lay(overrides = {}) {
  st.LIMIT = 4;
  st.data = {
    sessions: [{
      name: "mobi",
      where: "local",
      kind: "chat",
      structured: true,
      model: "Opus 5.5",
      state: "working",
      title: "Mobile test",
      agent: "claude",
      cwd: "/tmp/mobi",
      trees: [],
      device: DEVICE,
      ...overrides
    }],
    spawning: [],
    archived: [],
    pod: { up: false, name: "" }
  };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: ["mobi"] }];
  st.block = 0;
  st.focus = 0;
  st.open = "mobi";
  st.seatsKnown = true;
  render();
}

const settle = async () => {
  for (let n = 0; n < 6; n += 1) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let n = 0; n < 4; n += 1) await new Promise((done) => setTimeout(done, 5));
};

const tile = () => document.querySelector('.tile[data-name="mobi"]');
const node = () => document.querySelector('.art.sp[data-name="mobi"]');
const tabs = () => [...(node()?.querySelectorAll(".sp-tab") || [])].map((one) => one.dataset.tab);

lay();

test("chat-bar shows active agent surfaces and clicking the device pill opens it inside the side panel", async () => {
  await settle();
  const pill = tile().querySelector('.chat-bar [data-act="agent-surface"][data-surface="device"]');
  assert.ok(pill, "device pill is visible in the open chat bar");
  assert.ok(pill.classList.contains("is-busy"), "busy device is highlighted");
  assert.equal(pill.querySelector(".cb-surf-l").textContent, "hive-pixel");
  assert.equal(pill.getAttribute("aria-pressed"), "false");

  pill.click();
  await settle();

  assert.equal(node().hidden, false, "clicking the pill opens the side panel");
  assert.deepEqual(tabs(), ["device"]);
  assert.equal(st.deviceChat, "mobi");
  assert.ok(node().querySelector('.sp-pane[data-surface="device"] > .art.device'), "the device pane mounts inside the side panel");
  assert.ok(!tile().classList.contains("deviced"), "hosted device uses side-panel geometry, not legacy deviced split");
  const tab = node().querySelector('.sp-tab[data-tab="device"]');
  assert.ok(tab.classList.contains("sp-busy"), "device tab carries the busy indicator");
  assert.equal(tab.querySelector(".sp-tl").textContent, "hive-pixel");
});

test("opening diff beside the device keeps the device tab open instead of closing it", async () => {
  panel.openSurface("mobi", "diff");
  await settle();

  assert.deepEqual(tabs(), ["device", "diff"]);
  assert.equal(node().querySelector(".sp-body").dataset.kind, "diff");
  assert.equal(st.deviceChat, null, "frames pause while another tab is in front");
  assert.ok(node().querySelector('.sp-tab[data-tab="device"].sp-busy'), "device tab stays in the strip with its live status");

  const pill = tile().querySelector('.chat-bar [data-act="agent-surface"][data-surface="device"]');
  assert.equal(pill.getAttribute("aria-pressed"), "false");
  pill.click();
  await settle();

  assert.equal(node().querySelector(".sp-body").dataset.kind, "device");
  assert.equal(st.deviceChat, "mobi");
  assert.ok(node().querySelector('.sp-pane[data-surface="device"] > .art.device'));
});

test("launcher lists Device and shows live badges for surfaces in use by the agent", async () => {
  const web = panes.webStateOf("mobi");
  web.tabs = [{ id: "t1", url: "http://localhost:8080/reader", title: "Reader", kind: "web" }];
  web.active = 0;
  panes.drivenTab.set("mobi", "t1");
  panes.markDriving("mobi", 1);

  panel.closeTabs("mobi", "all", "device");
  await settle();

  const launch = node().querySelector(".sp-launch");
  assert.equal(launch.hidden, false);
  const deviceRow = launch.querySelector('.sp-li[data-surface="device"]');
  assert.ok(deviceRow, "Device appears in Open a surface");
  assert.equal(deviceRow.dataset.letter, "e");
  assert.equal(deviceRow.querySelector(".sp-meta-t").textContent, "In use · hive-pixel");
  assert.ok(deviceRow.querySelector(".sp-meta").classList.contains("busy"));

  const browserPill = tile().querySelector('.chat-bar [data-act="agent-surface"][data-surface="browser"]');
  assert.ok(browserPill, "browser pill appears alongside the device pill");
  assert.equal(browserPill.querySelector(".cb-surf-l").textContent, "localhost:8080");
  assert.ok(browserPill.classList.contains("is-busy"));

  panes.markDriving("mobi", -1);
});
