import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = () => Promise.resolve(answered({ sessions: [], ok: true, turns: [] }));
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

await views();

const st = await state();
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
await app("chat-bar");
const { getStructured } = await app("chat-stretches");
const { svConvActions, svConvFlushAll, svConvSeed, svConvTool } = await app("conversation-model");
const { svSubEcho, svSubPin, svSubTask } = await app("subagents-dock");
const { structPool } = await app("structured-seats");
const { backgroundWorkLine } = await app("background-work");
const { noteSubagentEvent, stopRunsOfAnEndedProcess, subagentRun } = await app("subagent-runs");
const { openSubagent } = await app("subagent-tab");
const { mountConversation } = await import(new URL("../src/views.js", import.meta.url).href);

const NAME = "parent";

const seat = (name) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: "Turmas", agent: "claude", cwd: `/tmp/${name}`, trees: [] });

function lay() {
  st.LIMIT = 4;
  st.data = { sessions: [seat(NAME)], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: [NAME] }];
  st.block = 0;
  st.focus = 0;
  st.open = NAME;
  st.seatsKnown = true;
  st.prs = [];
  render();
}

const settle = async () => {
  for (let hop = 0; hop < 6; hop++) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let hop = 0; hop < 4; hop++) await new Promise((done) => setTimeout(done, 5));
};

const node = () => document.querySelector(`.art.sp[data-name="${NAME}"]`);
const tabs = () => [...(node()?.querySelectorAll(".sp-tab") || [])].map((one) => one.dataset.tab);
const pane = () => node()?.querySelector('.sp-pane[data-surface="subagent"]:not([hidden]) .sa');

const call = (id, input) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name: "Agent", input }] } });
const childTool = (parent, id, name, input) => ({ type: "assistant", parent_tool_use_id: parent, message: { role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id, name, input }] } });
const childLanded = (parent, id, bad = false) => ({ type: "user", parent_tool_use_id: parent, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok", is_error: bad }] } });
const childSays = (parent, text) => ({ type: "assistant", parent_tool_use_id: parent, message: { role: "assistant", content: [{ type: "text", text }] } });
const answer = (id, text) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }] }] } });

function seatChat() {
  const e = getStructured({ name: NAME, where: "local" });
  e.at = Date.now();
  return e;
}

function wire(e) {
  const sent = [];
  e.ws = {
    readyState: 1,
    send(raw) {
      const cmd = JSON.parse(raw);
      sent.push(cmd);
      queueMicrotask(() => e.pending.get(cmd.cid)?.({ ok: true }));
    }
  };
  return sent;
}

function finishedExplore(e, id = "toolu_e1") {
  noteSubagentEvent(e, call(id, { subagent_type: "Explore", description: "Where the count lives", prompt: "Where is the student count per class done?" }));
  noteSubagentEvent(e, childTool(id, `${id}-a`, "Grep", { pattern: "countStudents", path: "src" }));
  noteSubagentEvent(e, childLanded(id, `${id}-a`));
  noteSubagentEvent(e, childTool(id, `${id}-b`, "Read", { file_path: "/repo/src/classes.repository.ts" }));
  noteSubagentEvent(e, childLanded(id, `${id}-b`, true));
  noteSubagentEvent(e, childSays(id, "It lives in classes.repository.ts:88."));
  noteSubagentEvent(e, answer(id, "It lives in `classes.repository.ts:88`, in countStudentsByClass."));
}

function runningReviewer(e, id = "toolu_t1", task = "tt1") {
  noteSubagentEvent(e, call(id, { subagent_type: "test-reviewer", description: "Review the class tests", prompt: "Say which cases are missing.", run_in_background: true }));
  noteSubagentEvent(e, answer(id, "Async agent launched successfully. (This tool result is internal)"));
  noteSubagentEvent(e, { type: "system", subtype: "task_started", task_id: task, tool_use_id: id, task_type: "local_agent" });
  noteSubagentEvent(e, childTool(id, `${id}-a`, "Glob", { pattern: "test/**/*.spec.ts" }));
}

test("a subagent keeps its prompt, each step and its answer after it ends", () => {
  const e = seatChat();
  finishedExplore(e);
  const run = subagentRun(e, "toolu_e1");
  assert.equal(run.type, "Explore");
  assert.equal(run.title, "Where the count lives");
  assert.equal(run.prompt, "Where is the student count per class done?");
  assert.equal(run.model, "claude-opus-5-5");
  assert.equal(run.state, "done");
  assert.ok(run.t1 >= run.t0);
  assert.deepEqual(run.entries.map((one) => one.kind === "tool" ? `${one.label}:${one.state}` : `text:${one.text}`), ["Grep:done", "Read:bad", "text:It lives in classes.repository.ts:88."]);
  assert.equal(run.result, "It lives in `classes.repository.ts:88`, in countStudentsByClass.");
  structPool.delete(NAME);
});

test("a subagent sent to the background runs until its task ends, and a process that ends stops it", () => {
  const e = seatChat();
  runningReviewer(e);
  const run = subagentRun(e, "toolu_t1");
  assert.equal(run.background, true);
  assert.equal(run.task, "tt1");
  assert.equal(run.state, "running", "the async launch is not the end of the subagent");
  noteSubagentEvent(e, { type: "system", subtype: "task_notification", task_id: "tt1", status: "completed" });
  assert.equal(run.state, "done");
  runningReviewer(e, "toolu_t2", "tt2");
  stopRunsOfAnEndedProcess(e);
  const cut = subagentRun(e, "toolu_t2");
  assert.equal(cut.state, "stopped");
  assert.equal(cut.entries[0].state, "cut", "a step that was running when the process ended is not marked done");
  structPool.delete(NAME);
});

test("the subagent card in the conversation opens the subagent, and shows its answer once it ends", () => {
  const e = seatChat();
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  const block = { id: "toolu_c1", name: "Agent", input: { subagent_type: "Explore", description: "Where the count lives", prompt: "Where?" } };
  svConvTool(e, block, true);
  noteSubagentEvent(e, call("toolu_c1", block.input));
  svConvFlushAll();
  const card = e.scroll.querySelector(".tl-sub");
  assert.ok(card, "an Agent call is a subagent card, not a tool row");
  assert.equal(card.dataset.state, "running");
  assert.equal(card.querySelector(".tl-sub-title").textContent, "Where the count lives");
  const opened = [];
  const hear = (ev) => opened.push(ev.detail);
  document.addEventListener("hive:open-subagent", hear);
  card.click();
  card.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true, ctrlKey: true }));
  document.removeEventListener("hive:open-subagent", hear);
  assert.deepEqual(opened, [{ name: NAME, id: "toolu_c1", wide: false }, { name: NAME, id: "toolu_c1", wide: true }]);
  noteSubagentEvent(e, answer("toolu_c1", "It lives in **classes.repository.ts**."));
  svConvFlushAll();
  const ended = e.scroll.querySelector(".tl-sub");
  assert.equal(ended.dataset.state, "done");
  assert.equal(ended.querySelector(".tl-sub-detail").textContent, "It lives in classes.repository.ts.");
  e.convView.dispose();
  structPool.delete(NAME);
});

const screenLanded = (parent, id, path, version) => ({ type: "user", parent_tool_use_id: parent, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: `{"screen":"boco-constelacao","version":${version}}` }, { type: "image", media_type: "image/jpeg", path }] }] } });

function screenDrawer(e, id = "toolu_s1", path = "/shots/toolu_s1-a-1.jpg") {
  noteSubagentEvent(e, call(id, { subagent_type: "general-purpose", description: "Constellation drawer", prompt: "Draw the drawer." }));
  noteSubagentEvent(e, childTool(id, `${id}-a`, "mcp__desk-drive__screens_write_screen", { fileId: "prop_leitura01", screen: "boco-constelacao", name: "8 · Editar a parte · Constelação", html: "<div></div>" }));
  noteSubagentEvent(e, screenLanded(id, `${id}-a`, path, 2));
}

test("a subagent that draws a screen says which screen, and the card shows the picture the Drive sent back", () => {
  const e = seatChat();
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  const block = { id: "toolu_s1", name: "Agent", input: { subagent_type: "general-purpose", description: "Constellation drawer", prompt: "Draw the drawer." } };
  svConvTool(e, block, true);
  screenDrawer(e);
  noteSubagentEvent(e, childTool("toolu_s1", "toolu_s1-b", "mcp__desk-drive__screens_screenshot", { fileId: "prop_leitura01", screen: "boco-constelacao", version: 2 }));
  svConvFlushAll();
  const card = e.scroll.querySelector(".tl-sub");
  assert.equal(card.querySelector(".tl-sub-detail").textContent, "Checking 8 · Editar a parte · Constelação · v2");
  const shot = card.querySelector(".tl-sub-shot");
  assert.ok(shot, "the card shows the last picture of the screen");
  assert.equal(shot.getAttribute("src"), `/api/image?path=${encodeURIComponent("/shots/toolu_s1-a-1.jpg")}&where=local&name=${NAME}`);
  const run = subagentRun(e, "toolu_s1");
  assert.deepEqual(run.view, { path: "/shots/toolu_s1-a-1.jpg", screen: { verb: "editing", id: "boco-constelacao", label: "8 · Editar a parte · Constelação" }, version: 2, tool: "desk-drive screens_write_screen" });
  e.convView.dispose();
  structPool.delete(NAME);
});

test("the card names the screen being written with the version the Drive saved", () => {
  const e = seatChat();
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  svConvTool(e, { id: "toolu_s2", name: "Agent", input: { description: "Constellation drawer" } }, true);
  screenDrawer(e, "toolu_s2", "/shots/one.jpg");
  noteSubagentEvent(e, childTool("toolu_s2", "toolu_s2-b", "mcp__desk-drive__screens_write_screen", { fileId: "prop_leitura01", screen: "boco-constelacao", name: "8 · Editar a parte · Constelação", edits: [] }));
  svConvFlushAll();
  assert.equal(e.scroll.querySelector(".tl-sub-detail").textContent, "Editing 8 · Editar a parte · Constelação · v2");
  e.convView.dispose();
  structPool.delete(NAME);
});

test("a picture path from Windows reaches the image route whole", () => {
  const e = seatChat();
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  svConvTool(e, { id: "toolu_s3", name: "Agent", input: { description: "Constellation drawer" } }, true);
  const windows = "C:\\Users\\Ana Maria\\.hive\\shots\\toolu_s3-a-1.jpg";
  screenDrawer(e, "toolu_s3", windows);
  svConvFlushAll();
  const src = e.scroll.querySelector(".tl-sub-shot").getAttribute("src");
  assert.equal(new URL(src, "http://hive.local").searchParams.get("path"), windows);
  e.convView.dispose();
  structPool.delete(NAME);
});

test("a failed screen write keeps the picture the subagent had, and a step without a picture changes nothing", () => {
  const e = seatChat();
  screenDrawer(e, "toolu_s4", "/shots/first.jpg");
  noteSubagentEvent(e, childTool("toolu_s4", "toolu_s4-b", "mcp__desk-drive__screens_write_screen", { fileId: "prop_leitura01", screen: "boco-constelacao", html: "<p>" }));
  noteSubagentEvent(e, { type: "user", parent_tool_use_id: "toolu_s4", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_s4-b", content: [{ type: "image", media_type: "image/png", path: "/shots/broken.png" }], is_error: true }] } });
  noteSubagentEvent(e, childTool("toolu_s4", "toolu_s4-c", "Grep", { pattern: "x" }));
  noteSubagentEvent(e, childLanded("toolu_s4", "toolu_s4-c"));
  assert.equal(subagentRun(e, "toolu_s4").view.path, "/shots/first.jpg");
  structPool.delete(NAME);
});

test("the subagent tab shows the screen big above its steps, and a click opens the picture", async () => {
  lay();
  const e = seatChat();
  screenDrawer(e, "toolu_s5", "/shots/drawer.jpg");
  openSubagent(NAME, "toolu_s5");
  await settle();
  const root = pane();
  const figure = root.querySelector(".sa-view");
  assert.equal(figure.hidden, false);
  assert.equal(figure.querySelector("img").getAttribute("src"), `/api/image?path=${encodeURIComponent("/shots/drawer.jpg")}&where=local&name=${NAME}`);
  assert.equal(figure.querySelector("figcaption").textContent, "8 · Editar a parte · Constelação · v2");
  assert.ok(figure.compareDocumentPosition(root.querySelector(".sa-log")) & Node.DOCUMENT_POSITION_FOLLOWING, "the picture comes before the steps");
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
});

test("a subagent that never got a picture has no preview in its card or its tab", async () => {
  lay();
  const e = seatChat();
  finishedExplore(e, "toolu_s6");
  openSubagent(NAME, "toolu_s6");
  await settle();
  assert.equal(pane().querySelector(".sa-view").hidden, true);
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
});

test("opening a subagent puts it in a tab of the side panel, read only, with what it was asked and each step", async () => {
  lay();
  const e = seatChat();
  finishedExplore(e);
  assert.equal(openSubagent(NAME, "toolu_e1"), true);
  await settle();
  assert.ok(tabs().includes("sub:toolu_e1"));
  const root = pane();
  assert.ok(root, "the subagent pane is on screen");
  assert.equal(root.querySelector(".sa-type").textContent, "Explore");
  assert.match(root.querySelector(".sa-meta").textContent, /^runs on its own · finished · \d+s · opus 5\.5$/);
  assert.equal(root.querySelector(".sa-ask").textContent.trim(), "Where is the student count per class done?");
  assert.deepEqual([...root.querySelectorAll(".sa-tool")].map((one) => `${one.querySelector(".sa-tname").textContent}:${one.dataset.state}`), ["Grep:done", "Read:bad"]);
  assert.equal(root.querySelector(".sa-end").hidden, false, "an answer that differs from the last words is shown at the end");
  assert.equal(root.querySelector(".sa-foot span").textContent, "Read only. The agent opened this subagent, so talk to it through this chat.");
  assert.equal(root.querySelector('.sa-btn[data-act="sa-stop"]'), null, "a finished subagent has nothing to stop");
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
});

test("Open in the center fills the screen with the subagent, and Open parent brings the chat back", async () => {
  lay();
  const e = seatChat();
  finishedExplore(e);
  openSubagent(NAME, "toolu_e1");
  await settle();
  assert.equal(panel.sidePanelMaxed(), false);
  const place = () => pane().querySelector('.sa-btn[data-act="sa-place"]');
  assert.equal(place().textContent, "Open in the center");
  place().click();
  await settle();
  assert.equal(panel.sidePanelMaxed(), true);
  assert.equal(place().textContent, "Open parent");
  place().click();
  await settle();
  assert.equal(panel.sidePanelMaxed(), false);
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
});

test("a running subagent in the background offers Stop, which asks the driver to stop its task", async () => {
  lay();
  const e = seatChat();
  const sent = wire(e);
  runningReviewer(e);
  openSubagent(NAME, "toolu_t1");
  await settle();
  const root = pane();
  assert.match(root.querySelector(".sa-meta").textContent, /^runs on its own · working for /);
  assert.equal(root.querySelector(".sa-now").hidden, false);
  const stop = root.querySelector('.sa-btn[data-act="sa-stop"]');
  assert.ok(stop, "Stop is offered while it runs");
  stop.click();
  await settle();
  assert.deepEqual(sent.filter((cmd) => cmd.type === "stop_task").map((cmd) => cmd.task_ids), [["tt1"]]);
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
});

test("a subagent outside the loaded conversation says where to find it", async () => {
  lay();
  seatChat();
  openSubagent(NAME, "toolu_gone");
  await settle();
  const root = pane();
  assert.equal(root.querySelector(".sa-empty").hidden, false);
  assert.match(root.querySelector(".sa-empty").textContent, /not in the part of the conversation loaded here/);
  assert.ok(root.querySelector('.sa-btn[data-act="sa-place"]'), "the tab can still go to the center");
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
});

test("the background work dialog opens each subagent in its tab", () => {
  const e = seatChat();
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  st.data = { ...(st.data || {}), sessions: [seat(NAME)] };
  svSubPin(e, { id: "a1", name: "Agent", input: { subagent_type: "Explore", description: "map the repo" } });
  svSubEcho(e, "a1", "reading src/app");
  svConvFlushAll();
  assert.ok(backgroundWorkLine(e));
  e.scroll.querySelector('.tl-status[data-status="bg"] .tl-status-open').click();
  const open = e.bgDialog.querySelector(".bgw-open");
  assert.equal(open.textContent, "Open subagent");
  const opened = [];
  const hear = (ev) => opened.push(ev.detail);
  document.addEventListener("hive:open-subagent", hear);
  open.click();
  document.removeEventListener("hive:open-subagent", hear);
  assert.deepEqual(opened, [{ name: NAME, id: "a1" }]);
  assert.equal(e.bgDialog, null, "the dialog closes so the tab is in view");
  svSubTask(e, { type: "system", subtype: "task_notification", tool_use_id: "a1", status: "completed" });
  e.convView.dispose();
  structPool.delete(NAME);
});

test("a card painted while the conversation replays keeps the time its subagent really started", () => {
  const e = seatChat();
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  const started = Date.now() - 10 * 60 * 1000;
  const block = { id: "toolu_r1", name: "Agent", input: { subagent_type: "Explore", description: "Old one", prompt: "Look" } };
  noteSubagentEvent(e, { ...call("toolu_r1", block.input), ts: new Date(started).toISOString() });
  svConvTool(e, block, false);
  svConvFlushAll();
  assert.equal(e.tools.get("toolu_r1").subagent.t0, started);
  e.convView.dispose();
  structPool.delete(NAME);
});

test("a chat keeps its subagents within a text budget, dropping the oldest finished ones first", () => {
  const e = seatChat();
  const long = "x".repeat(19000);
  for (let n = 0; n < 60; n++) {
    const id = `toolu_b${n}`;
    noteSubagentEvent(e, call(id, { subagent_type: "Explore", description: `run ${n}`, prompt: long }));
    for (let k = 0; k < 4; k++) noteSubagentEvent(e, childSays(id, long));
    noteSubagentEvent(e, answer(id, long));
  }
  runningReviewer(e, "toolu_live", "tl1");
  const kept = [...e.subRuns.values()];
  const size = kept.reduce((sum, run) => sum + run.prompt.length + run.result.length + run.entries.reduce((n, one) => n + (one.text?.length || 0) + (one.arg?.length || 0) + (one.title?.length || 0), 0), 0);
  assert.ok(size <= 2000000, `kept ${size} characters`);
  assert.equal(subagentRun(e, "toolu_b0"), null, "the oldest finished run left first");
  assert.ok(subagentRun(e, "toolu_b59"), "the newest finished run stayed");
  assert.equal(subagentRun(e, "toolu_live").state, "running", "a running run is never dropped");
  structPool.delete(NAME);
});
