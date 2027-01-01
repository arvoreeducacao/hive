import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const { svConvFlushAll } = await app("conversation-model");
await views();
await state();
const { svEvent } = await app("chat-and-panes");
const { getStructured } = await app("chat-stretches");
const turn = await app("memory-turn");

const HOME = "/Users/ana/.claude/projects/-Users-ana-hub/memory";
const memoryFile = (name) => `---\nname: ${name}\ndescription: "sobre ${name}"\nmetadata:\n  type: project\n---\n\nCorpo.\n`;

let seq = 0;
const settle = () => new Promise((done) => setTimeout(done, 30));

function seat(name, where = "local") {
  const e = getStructured({ name, where, agent: "claude" });
  document.body.appendChild(e.host);
  return e;
}

const say = (e, text) => svEvent(e, { seq: ++seq, type: "user", subtype: "say", cid: `c${seq}`, message: { content: [{ type: "text", text }] } });
const write = (e, id, path, content) => svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id, name: "Write", input: { file_path: path, content } }] } });
const edit = (e, id, path) => svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id, name: "Edit", input: { file_path: path, old_string: "a", new_string: "b" } }] } });
const landed = (e, id, text, extra = {}) => svEvent(e, { seq: ++seq, type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: text, ...extra }] } });
const done = (e) => svEvent(e, { seq: ++seq, type: "result", subtype: "success" });

let posted = [];
function serve(statuses = {}, { refuse = false } = {}) {
  posted = [];
  globalThis.fetch = async (path, init = {}) => {
    const sent = JSON.parse(init.body || "{}");
    if (String(path).startsWith("/api/memories/mine/")) posted.push({ path, body: sent });
    if (path === "/api/memories/mine/status") return { ok: true, status: 200, json: async () => ({ state: "ok", memories: Object.fromEntries(sent.ids.map((id) => [id, statuses[id] || { gone: false }])) }) };
    if (path === "/api/memories/mine/delete") return refuse ? { ok: false, status: 409, json: async () => ({ state: "bad" }) } : { ok: true, status: 200, json: async () => ({ state: "ok", entry: "1-a" }) };
    return { ok: true, status: 200, json: async () => ({ state: "ok" }) };
  };
}

const cards = (e) => e.conv.blocks.filter((one) => one.kind === "memturn");

test("only a Write that creates a file inside a memory folder counts, never the index nor an edit", () => {
  assert.deepEqual(turn.memoryWriteOf("Write", { file_path: `${HOME}/deploy.md`, content: memoryFile("deploy") }), { id: "-Users-ana-hub/deploy.md", file: "deploy.md", name: "deploy", description: "sobre deploy" });
  assert.equal(turn.memoryWriteOf("Write", { file_path: `${HOME}/MEMORY.md`, content: "" }), null);
  assert.equal(turn.memoryWriteOf("Edit", { file_path: `${HOME}/deploy.md` }), null);
  assert.equal(turn.memoryWriteOf("Write", { file_path: "/Users/ana/repo/notes.md", content: "" }), null);
  assert.equal(turn.createdByWrite("File created successfully at: /x.md"), true);
  assert.equal(turn.createdByWrite("The file /x.md has been updated successfully."), false);
  assert.equal(turn.createdByWrite("", { type: "create" }), true);
});

test("the memories saved in a turn pile up quietly and come out together when the turn ends", () => {
  const held = turn.freshTurn();
  turn.sawToolUse(held, { type: "tool_use", id: "a", name: "Write", input: { file_path: `${HOME}/a.md`, content: memoryFile("a") } });
  turn.sawToolUse(held, { type: "tool_use", id: "b", name: "Write", input: { file_path: `${HOME}/b.md`, content: memoryFile("b") } });
  turn.sawToolUse(held, { type: "tool_use", id: "c", name: "Write", input: { file_path: `${HOME}/c.md`, content: memoryFile("c") } });
  turn.sawToolResult(held, { type: "tool_result", tool_use_id: "a", content: "File created successfully at: a" });
  turn.sawToolResult(held, { type: "tool_result", tool_use_id: "b", content: "The file b has been updated successfully." });
  turn.sawToolResult(held, { type: "tool_result", tool_use_id: "c", content: "File created successfully at: c", is_error: true });
  assert.deepEqual(turn.endTurn(held).map((one) => one.file), ["a.md"]);
  assert.deepEqual(turn.endTurn(held), [], "the next turn starts empty");
});

test("one card at the end of the turn lists each new memory, and nothing shows during the turn", async () => {
  serve();
  const e = seat("mem-turn-one");
  say(e, "lembra disso");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "File created successfully at: a.md");
  write(e, "w2", `${HOME}/b.md`, memoryFile("b"));
  landed(e, "w2", "File created successfully at: b.md");
  assert.equal(cards(e).length, 0, "nothing interrupts the turn");
  done(e);
  assert.equal(cards(e).length, 1);
  await settle();
  svConvFlushAll();
  const card = e.host.querySelector(".sv-memturn");
  assert.ok(card);
  assert.match(card.querySelector(".mh").textContent, /2 new memories/);
  assert.deepEqual([...card.querySelectorAll(".mname")].map((one) => one.textContent), ["a", "b"]);
  assert.match(card.textContent, /They stay on this machine/);
  assert.deepEqual(posted.find((one) => one.path === "/api/memories/mine/status").body, { ids: ["-Users-ana-hub/a.md", "-Users-ana-hub/b.md"] });
});

test("a turn with no new memory, or only edits, shows no card", () => {
  serve();
  const e = seat("mem-turn-none");
  say(e, "corrige a memória");
  edit(e, "e1", `${HOME}/a.md`);
  landed(e, "e1", "The file has been updated successfully.");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "The file a.md has been updated successfully.");
  done(e);
  assert.equal(cards(e).length, 0);
});

test("the card leaves with the next message, which is how ignoring it accepts it", () => {
  serve();
  const e = seat("mem-turn-next");
  say(e, "lembra");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "File created successfully at: a.md");
  done(e);
  assert.equal(cards(e).length, 1);
  say(e, "outra coisa");
  assert.equal(cards(e).length, 0);
  assert.equal(posted.filter((one) => one.path !== "/api/memories/mine/status").length, 0, "nothing was written by leaving it alone");
});

test("deleting from the card calls the panel's route and offers undo", async () => {
  serve();
  const e = seat("mem-turn-act");
  say(e, "lembra");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "File created successfully at: a.md");
  done(e);
  await settle();
  svConvFlushAll();
  e.host.querySelector(".sv-memturn [data-mem-drop]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/delete", body: { id: "-Users-ana-hub/a.md" } });
  svConvFlushAll();
  assert.ok(e.host.querySelector(".sv-memturn .mrow.gone"));
  e.host.querySelector(".sv-memturn [data-mem-undo]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/undo", body: { entry: "1-a" } });
  svConvFlushAll();
  assert.equal(e.host.querySelector(".sv-memturn .mrow.gone"), null);
});

test("a delete that does not go through stays on the card with the reason", async () => {
  serve({}, { refuse: true });
  const e = seat("mem-turn-refused");
  say(e, "lembra");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "File created successfully at: a.md");
  done(e);
  await settle();
  svConvFlushAll();
  e.host.querySelector(".sv-memturn [data-mem-drop]").click();
  await settle();
  svConvFlushAll();
  assert.equal(e.host.querySelector(".sv-memturn .mrow.gone"), null);
  assert.match(e.host.querySelector(".sv-memturn .merr").textContent, /did not save/);
});

test("the card names the memory by its title in the index, and spells out a bare slug until it has one", async () => {
  serve({ "-Users-ana-hub/chat-responde-onde-o-jonas-fala.md": { gone: false, title: "Chat responde onde o Jonas fala" } });
  const e = seat("mem-turn-title");
  say(e, "lembra");
  write(e, "w1", `${HOME}/chat-responde-onde-o-jonas-fala.md`, memoryFile("chat-responde-onde-o-jonas-fala"));
  landed(e, "w1", "File created successfully at: chat-responde-onde-o-jonas-fala.md");
  done(e);
  svConvFlushAll();
  assert.equal(e.host.querySelector(".sv-memturn .mname").textContent, "Chat responde onde o jonas fala");
  await settle();
  svConvFlushAll();
  assert.equal(e.host.querySelector(".sv-memturn .mname").textContent, "Chat responde onde o Jonas fala");
});

test("a memory already deleted by the time the card shows is left out of it", async () => {
  serve({ "-Users-ana-hub/a.md": { gone: true } });
  const e = seat("mem-turn-gone");
  say(e, "lembra");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "File created successfully at: a.md");
  done(e);
  await settle();
  assert.equal(cards(e).length, 0);
});

test("a seat on the server shows no card, since its memory folder is not on this machine", () => {
  serve();
  const e = seat("mem-turn-cloud", "cloud");
  say(e, "lembra");
  write(e, "w1", `${HOME}/a.md`, memoryFile("a"));
  landed(e, "w1", "File created successfully at: a.md");
  done(e);
  assert.equal(cards(e).length, 0);
});

test("antigravity and gemini write events show the same end-of-turn memory card while plain edits stay quiet", async () => {
  serve({
    "-Users-ana-hub/agy-note.md": { gone: false, title: "Agy note" },
    "-Users-ana-hub/gem-note.md": { gone: false, title: "Gem note" },
  });
  const e = getStructured({ name: "mem-turn-agy", where: "local", agent: "antigravity" });
  document.body.appendChild(e.host);
  say(e, "remember this");
  svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id: "ag1", name: "write", input: { file_path: `${HOME}/agy-note.md` } }] } });
  svEvent(e, { seq: ++seq, type: "user", tool_use_result: { type: "create", memory: { name: "agy-note", description: "saved by agy" } }, message: { content: [{ type: "tool_result", tool_use_id: "ag1", content: "{}" }] } });
  svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id: "ge1", name: "edit", input: { file_path: `${HOME}/gem-note.md` } }] } });
  svEvent(e, { seq: ++seq, type: "user", tool_use_result: { type: "create", memory: { name: "gem-note", description: "saved by gemini" } }, message: { content: [{ type: "tool_result", tool_use_id: "ge1", content: "" }] } });
  svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id: "ed1", name: "edit", input: { file_path: `${HOME}/existing.md` } }] } });
  svEvent(e, { seq: ++seq, type: "user", message: { content: [{ type: "tool_result", tool_use_id: "ed1", content: "Created file." }] } });
  done(e);
  assert.equal(cards(e).length, 1);
  await settle();
  svConvFlushAll();
  const card = e.host.querySelector(".sv-memturn");
  assert.ok(card);
  assert.match(card.querySelector(".mh").textContent, /2 new memories/);
  assert.deepEqual([...card.querySelectorAll(".mname")].map((one) => one.textContent), ["Agy note", "Gem note"]);
});

test("codex fileChange and shell memory creations show the same end-of-turn memory card", async () => {
  serve({
    "-Users-ana-hub/codex-patch.md": { gone: false, title: "Codex patch" },
    "-Users-ana-hub/codex-shell.md": { gone: false, title: "Codex shell" },
  });
  const e = getStructured({ name: "mem-turn-codex", where: "local", agent: "codex" });
  document.body.appendChild(e.host);
  say(e, "remember both");
  svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id: "cx1", name: "edit", input: { file_path: `add ${HOME}/codex-patch.md, update ${HOME}/MEMORY.md` } }] } });
  svEvent(e, { seq: ++seq, type: "user", tool_use_result: { type: "create", memory: { file: "codex-patch.md", name: "codex-patch", description: "from patch" }, memories: [{ id: "-Users-ana-hub/codex-patch.md", file: "codex-patch.md", name: "codex-patch", description: "from patch" }] }, message: { content: [{ type: "tool_result", tool_use_id: "cx1", content: "diff" }] } });
  svEvent(e, { seq: ++seq, type: "assistant", message: { content: [{ type: "tool_use", id: "cx2", name: "shell", input: { command: `cat > ${HOME}/codex-shell.md` } }] } });
  svEvent(e, { seq: ++seq, type: "user", tool_use_result: { type: "create", memory: { file: "codex-shell.md", name: "codex-shell", description: "from shell" }, memories: [{ id: "-Users-ana-hub/codex-shell.md", file: "codex-shell.md", name: "codex-shell", description: "from shell" }] }, message: { content: [{ type: "tool_result", tool_use_id: "cx2", content: "" }] } });
  done(e);
  assert.equal(cards(e).length, 1);
  await settle();
  svConvFlushAll();
  const card = e.host.querySelector(".sv-memturn");
  assert.ok(card);
  assert.match(card.querySelector(".mh").textContent, /2 new memories/);
  assert.deepEqual([...card.querySelectorAll(".mname")].map((one) => one.textContent), ["Codex patch", "Codex shell"]);
});
