import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { askRouter, subagentRewrite, within } from "../engine/route-door.mjs";
import { socketPathFor } from "../door.mjs";

async function door(answer) {
  const base = mkdtempSync(join(tmpdir(), "hr-"));
  const heard = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (piece) => { body += piece; });
    req.on("end", () => {
      heard.push({ path: req.url, body: JSON.parse(body || "{}") });
      answer(req, res);
    });
  });
  await new Promise((ready) => server.listen(socketPathFor({ home: base }), ready));
  return { base, heard, close: () => new Promise((done) => server.close(() => { rmSync(base, { recursive: true, force: true }); done(); })) };
}

test("the driver asks the app's door and reads its decision", async () => {
  const app = await door((req, res) => res.end(JSON.stringify({ ok: true, effort: "medium", source: "rule" })));
  try {
    const said = await askRouter({ base: app.base, path: "/api/route/turn", payload: { seat: "crm", text: "ok" } });
    assert.equal(said.effort, "medium");
    assert.deepEqual(app.heard, [{ path: "/api/route/turn", body: { seat: "crm", text: "ok" } }]);
  } finally {
    await app.close();
  }
});

test("an app that is closed, refuses or hangs gives no decision, inside the wait", async () => {
  const gone = mkdtempSync(join(tmpdir(), "hr-"));
  assert.equal(await askRouter({ base: gone, path: "/api/route/turn", payload: {} }), null);
  rmSync(gone, { recursive: true, force: true });
  const refusing = await door((req, res) => { res.statusCode = 400; res.end(JSON.stringify({ error: "no" })); });
  try {
    assert.equal(await askRouter({ base: refusing.base, path: "/api/route/turn", payload: {} }), null);
  } finally {
    await refusing.close();
  }
  const hanging = await door(() => {});
  try {
    const started = Date.now();
    assert.equal(await askRouter({ base: hanging.base, path: "/api/route/turn", payload: {}, timeoutMs: 80 }), null);
    assert.ok(Date.now() - started < 1000);
  } finally {
    hanging.close();
  }
});

test("within says late instead of waiting on a call that never settles", async () => {
  assert.deepEqual(await within(Promise.resolve(), 50), { late: false });
  const hold = setTimeout(() => {}, 1000);
  assert.deepEqual(await within(new Promise(() => {}), 20), { late: true });
  clearTimeout(hold);
});

test("the subagent hook rewrites only a call with no model, and keeps the rest of the input", () => {
  const input = { tool_name: "Agent", tool_input: { subagent_type: "Explore", prompt: "find x", description: "find" } };
  assert.deepEqual(subagentRewrite(input, { model: "haiku" }), {
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { subagent_type: "Explore", prompt: "find x", description: "find", model: "haiku" } },
  });
  assert.deepEqual(subagentRewrite({ tool_input: { model: "opus" } }, { model: "haiku" }), {});
  assert.deepEqual(subagentRewrite(input, { model: "" }), {});
  assert.deepEqual(subagentRewrite(input, null), {});
});
