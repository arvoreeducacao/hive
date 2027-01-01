import { phrase } from "./core.js";
import { svConvKey, svConvPush, svConvShow } from "./conversation-model.js";
import { teamSay } from "./memories.js";

const MEMORY_PATH = /[\\/]\.claude[\\/]projects[\\/]([^\\/]+)[\\/]memory[\\/]([^\\/]+\.md)$/;
const WRITE_TOOL = /^(?:write|write_file|write_to_file)$/i;
const CREATED = /^\s*(?:File created successfully|Created file\.?|Successfully created)/i;
const FENCE = "---";
const SCOPES = ["team", "personal"];
const AUDIT_SILENT = "audit did not answer";

function frontOf(content) {
  const lines = String(content || "").replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== FENCE) return new Map();
  const closing = lines.indexOf(FENCE, 1);
  const fields = new Map();
  let parent = null;
  for (const line of lines.slice(1, closing < 0 ? 0 : closing)) {
    const nested = /^\s+([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
    if (nested) { if (parent) fields.set(`${parent}.${nested[1]}`, unquote(nested[2])); continue; }
    const top = /^([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
    if (!top) continue;
    parent = top[2].trim() === "" ? top[1] : null;
    fields.set(top[1], unquote(top[2]));
  }
  return fields;
}

function unquote(value) {
  const text = String(value).trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) { try { return JSON.parse(text); } catch { return text.slice(1, -1); } }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1);
  return text;
}

function memoryWriteOf(name, input) {
  if (!WRITE_TOOL.test(String(name || "")) || !input || typeof input !== "object") return null;
  const found = MEMORY_PATH.exec(String(input.file_path || input.path || ""));
  if (!found || found[2] === "MEMORY.md" || found[2].startsWith(".")) return null;
  const fields = frontOf(input.content);
  const scope = fields.get("metadata.scope") ?? fields.get("scope") ?? "";
  return {
    id: `${found[1]}/${found[2]}`,
    file: found[2],
    name: String(fields.get("name") || found[2].replace(/\.md$/, "")).slice(0, 200),
    description: String(fields.get("description") || "").replace(/\s+/g, " ").slice(0, 300),
    scope: SCOPES.includes(scope) ? scope : ""
  };
}

const createdByWrite = (text, result) => result?.type === "create" || CREATED.test(String(text || ""));

const freshTurn = () => ({ pending: new Map(), created: [] });

function sawToolUse(turn, block) {
  if (block?.type !== "tool_use") return;
  const memory = memoryWriteOf(block.name, block.input);
  if (memory) {
    turn.pending.set(block.id, memory);
    return;
  }
  if (block.name === "edit") {
    const fallback = memoryWriteOf("write", block.input);
    if (fallback) turn.pending.set(block.id, { ...fallback, requireCreateResult: true });
  }
}

function resultText(content) {
  if (typeof content === "string") return content;
  return (Array.isArray(content) ? content : []).filter((one) => one?.type === "text").map((one) => one.text).join("\n");
}

function recordCreated(turn, entry) {
  const at = turn.created.findIndex((one) => one.id === entry.id);
  if (at >= 0) turn.created[at] = entry;
  else turn.created.push(entry);
}

function sawToolResult(turn, block, result) {
  if (block?.type !== "tool_result") return;
  const memory = turn.pending.get(block.tool_use_id);
  turn.pending.delete(block.tool_use_id);
  if (block.is_error) return;
  if (result?.type === "create" && Array.isArray(result.memories) && result.memories.length) {
    for (const one of result.memories) {
      if (!one || typeof one.id !== "string" || !one.id || typeof one.file !== "string" || !one.file) continue;
      recordCreated(turn, {
        id: one.id,
        file: one.file,
        name: String(one.name || one.file.replace(/\.md$/, "")).slice(0, 200),
        description: String(one.description || "").replace(/\s+/g, " ").slice(0, 300),
        scope: SCOPES.includes(one.scope) ? one.scope : ""
      });
    }
    return;
  }
  if (!memory) return;
  if (memory.requireCreateResult ? result?.type !== "create" : !createdByWrite(resultText(block.content), result)) return;
  const { requireCreateResult: _unused, ...entry } = memory;
  const fromDisk = result?.memory && typeof result.memory === "object" ? result.memory : null;
  if (fromDisk) {
    if (typeof fromDisk.name === "string" && fromDisk.name) entry.name = fromDisk.name.slice(0, 200);
    if (typeof fromDisk.description === "string" && fromDisk.description) entry.description = fromDisk.description.replace(/\s+/g, " ").slice(0, 300);
    if (SCOPES.includes(fromDisk.scope)) entry.scope = fromDisk.scope;
  }
  recordCreated(turn, entry);
}

function endTurn(turn) {
  const created = turn.created;
  turn.pending.clear();
  turn.created = [];
  return created;
}

const readable = (name) => {
  const text = String(name || "");
  if (!/^[a-z0-9]+(-[a-z0-9]+)+$/.test(text)) return text;
  const words = text.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const shownName = (memory) => memory.title || readable(memory.name);

function itemModel(memory) {
  return { key: memory.id, ...memory, shown: shownName(memory), gone: false, busy: false, sorting: false, sending: false, sent: null, held: "", reason: "", entry: "", error: "" };
}

function memoryTurnBlock(e, memories) {
  return {
    key: svConvKey(e),
    kind: "memturn",
    head: memories.length === 1 ? phrase("1 new memory") : phrase("{n} new memories", { n: memories.length }),
    foot: phrase("The AI suggests a scope for each memory. Personal stays on this machine. Team reaches every agent of the team only when you send it, after an audit for secrets and planted instructions."),
    scopeSay: phrase("who reads this memory"),
    scopes: [{ scope: "personal", say: phrase("Personal") }, { scope: "team", say: phrase("Team") }],
    teamReady: true,
    noServerSay: phrase("Team memory needs a Hive server. Until one is set up, every memory stays on this machine."),
    sendSay: phrase("send to the team"),
    sendingSay: phrase("checking and sending…"),
    forceSay: phrase("send anyway"),
    sentSay: phrase("on the team"),
    sortingSay: phrase("the AI is deciding whether this is for the team…"),
    dropSay: phrase("Delete"),
    undoSay: phrase("Undo"),
    goneSay: phrase("deleted"),
    openSay: phrase("open in the memories panel"),
    items: memories.map(itemModel)
  };
}

function memoryTurnSaw(e, ev) {
  if (ev.parent_tool_use_id) return;
  const turn = (e.memTurn ||= freshTurn());
  const content = Array.isArray(ev.message?.content) ? ev.message.content : [];
  if (ev.type === "assistant") for (const block of content) sawToolUse(turn, block);
  if (ev.type === "user") for (const block of content) sawToolResult(turn, block, ev.tool_use_result);
}

async function post(path, body) {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    let said = {};
    try { said = await r.json(); } catch {}
    return { ok: r.ok, body: said || {} };
  } catch {
    return { ok: false, body: {} };
  }
}

async function refreshTurnBlock(e, block) {
  const said = await post("/api/memories/mine/status", { ids: block.items.map((one) => one.id) });
  if (!said.ok || !said.body?.memories) return;
  block.teamReady = said.body.team !== "no-server";
  block.items = block.items.filter((one) => !said.body.memories[one.id]?.gone);
  for (const one of block.items) {
    const seen = said.body.memories[one.id];
    if (seen && typeof seen.scope === "string") one.scope = seen.scope;
    if (seen && typeof seen.title === "string" && seen.title) { one.title = seen.title; one.shown = seen.title; }
  }
  if (!block.items.length) {
    const at = e.conv.blocks.indexOf(block);
    if (at >= 0) e.conv.blocks.splice(at, 1);
  }
  svConvShow(e);
}

function memoryTurnEnded(e) {
  const created = endTurn(e.memTurn ||= freshTurn());
  if (!created.length || !e.conv || (e.where && e.where !== "local")) return null;
  const block = svConvPush(e, memoryTurnBlock(e, created));
  setTimeout(() => {
    if (!e.conv.blocks.includes(block)) return;
    void refreshTurnBlock(e, block).then(() => memoryTurnSort(e, block));
  }, 0);
  return block;
}

function heldItem(e, shown, item) {
  const block = e.conv?.blocks.find((one) => one.key === shown.key && one.kind === "memturn");
  return block ? block.items.find((one) => one.id === item.id) || null : null;
}

const failedSay = () => phrase("did not save — try again in the memories panel");

async function memoryTurnScope(e, shown, item, wanted) {
  const one = heldItem(e, shown, item);
  if (!one || one.busy) return;
  const scope = SCOPES.includes(wanted) ? wanted : one.scope === "team" ? "personal" : "team";
  if (scope === one.scope) return;
  one.busy = true;
  one.error = "";
  one.reason = "";
  one.held = "";
  svConvShow(e);
  if (one.sent) {
    const said = await post("/api/memories/mine/take-back", { id: one.id, file: one.sent.file, entry: one.sent.entry });
    one.busy = false;
    if (said.ok) { one.scope = scope; one.sent = null; } else one.error = takeBackFailedSay(said.body);
    svConvShow(e);
    return;
  }
  const said = await post("/api/memories/mine/scope", { id: one.id, scope });
  one.busy = false;
  if (said.ok) one.scope = scope;
  else one.error = failedSay();
  svConvShow(e);
}

const takeBackFailedSay = (body) => phrase("it did not leave the team: {why}", { why: teamSay({ body }) });

async function memoryTurnSort(e, block) {
  const items = block.items.filter((one) => !one.gone && !one.sent && !one.busy);
  if (!items.length) return;
  for (const one of items) { one.busy = true; one.sorting = true; }
  svConvShow(e);
  const judged = await post("/api/memories/mine/classify", { ids: items.map((one) => one.id) });
  const verdicts = new Map((judged.ok && Array.isArray(judged.body?.verdicts) ? judged.body.verdicts : []).map((one) => [one.id, one]));
  for (const one of items) { one.busy = false; one.sorting = false; }
  const sorted = items.filter((one) => !one.gone && verdicts.has(one.id));
  if (!sorted.length) {
    for (const one of items) if (!one.gone) one.error = phrase("the AI did not decide — choose the scope");
    svConvShow(e);
    return;
  }
  const scopes = sorted.map((one) => ({ id: one.id, scope: verdicts.get(one.id).scope }));
  const saved = await post("/api/memories/mine/scope", { scopes });
  if (!saved.ok) {
    for (const one of sorted) one.error = failedSay();
    svConvShow(e);
    return;
  }
  for (const one of sorted) {
    one.scope = verdicts.get(one.id).scope;
    one.reason = String(verdicts.get(one.id).reason || "");
  }
  svConvShow(e);
}

async function memoryTurnDrop(e, shown, item) {
  const one = heldItem(e, shown, item);
  if (!one || one.busy) return;
  one.busy = true;
  one.error = "";
  svConvShow(e);
  const said = await post("/api/memories/mine/delete", { id: one.id });
  one.busy = false;
  if (said.ok) { one.gone = true; one.entry = said.body?.entry || ""; } else one.error = failedSay();
  svConvShow(e);
}

async function memoryTurnUndo(e, shown, item) {
  const one = heldItem(e, shown, item);
  if (!one || one.busy || !one.entry) return;
  one.busy = true;
  svConvShow(e);
  const said = await post("/api/memories/mine/undo", { entry: one.entry });
  one.busy = false;
  if (said.ok) { one.gone = false; one.entry = ""; one.error = ""; } else one.error = failedSay();
  svConvShow(e);
}

const heldSay = (reason) => phrase("the audit held it: {reason}", { reason: reason === AUDIT_SILENT ? phrase("audit did not answer") : String(reason || "") });

async function memoryTurnSend(e, shown, item, force = false) {
  const one = heldItem(e, shown, item);
  const block = e.conv?.blocks.find((held) => held.key === shown.key && held.kind === "memturn");
  if (!one || !block || one.busy || one.sent || one.scope !== "team") return;
  one.busy = true;
  one.sending = true;
  one.error = "";
  svConvShow(e);
  const said = await post("/api/memories/mine/send", { id: one.id, force });
  one.busy = false;
  one.sending = false;
  const state = said.body?.state;
  if (state === "ok") {
    one.sent = { file: String(said.body.file || ""), entry: String(said.body.entry || "") };
    if (said.body.localKept) one.error = phrase("“{name}” is on the team, but its personal copy is still on this machine. Delete it in the memories panel.", { name: one.title || one.name });
    one.held = "";
  } else if (state === "held") {
    one.held = heldSay(said.body.reason);
  } else {
    if (state === "no-server") block.teamReady = false;
    one.error = phrase("it did not go to the team: {why}", { why: teamSay(said) });
  }
  svConvShow(e);
}

export { createdByWrite, endTurn, freshTurn, memoryTurnBlock, memoryTurnDrop, memoryTurnEnded, memoryTurnSaw, memoryTurnScope, memoryTurnSend, memoryTurnSort, memoryTurnUndo, memoryWriteOf, sawToolResult, sawToolUse };
