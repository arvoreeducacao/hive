import { test } from "node:test";
import assert from "node:assert/strict";
import { app, views, state } from "./dom.mjs";

await views();
const { openSeatPicker, closeSeatPicker } = await app("chat-and-panes");
const { providerTransferState } = await app("provider-transfer");
const { getStructured } = await app("chat-stretches");
const st = await state();

let sequence = 0;
function bench(t) {
  const e = getStructured({ name: `transfer-${++sequence}`, where: "local", agent: "claude", model: "opus" });
  document.body.appendChild(e.host);
  e.agent = "claude";
  e.model = "opus";
  e.catalog = [{ value: "opus", label: "Opus" }];
  st.providers = [{ id: "claude", ready: true }, { id: "codex", ready: true }, { id: "kimi", ready: false }];
  t.after(() => { closeSeatPicker(e); e.host.remove(); });
  return e;
}

test("the existing picker browses another available provider without changing the active model", async (t) => {
  const e = bench(t);
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => ({ models: [{ value: "gpt", label: "GPT test" }] }) });
  t.after(() => { globalThis.fetch = original; });
  openSeatPicker(e, "model");
  assert.equal(e.menu.el.querySelector('[aria-label="kimi"]'), null);
  e.menu.el.querySelector('[aria-label="codex"]').click();
  await new Promise((done) => setTimeout(done, 0));
  assert.match(e.menu.el.textContent, /GPT test/);
  assert.equal(e.agent, "claude");
  assert.equal(e.model, "opus");
});

test("progress keeps the draft and failures leave the composer available", (t) => {
  const e = bench(t);
  const input = e.host.querySelector("textarea");
  input.value = "Continue with the same API";
  providerTransferState(e, { phase: "starting", agent: "codex" });
  assert.equal(e.host.querySelector('[role="status"]').hidden, false);
  assert.equal(e.host.querySelector(".sv-composer").getAttribute("aria-busy"), "true");
  assert.equal(input.value, "Continue with the same API");
  providerTransferState(e, { phase: "failed", error: "model unavailable" });
  assert.equal(e.providerTransfer, null);
  assert.equal(e.host.querySelector(".sv-composer").getAttribute("aria-busy"), "false");
  assert.match(e.host.querySelector('[role="status"]').textContent, /model unavailable/);
  assert.equal(input.value, "Continue with the same API");
});

test("reconnecting after an old transfer keeps the current model and active turn", async (t) => {
  const e = bench(t);
  const { watchProviderTransfer } = await app("provider-transfer");
  e.agent = "codex";
  e.model = "newer-model";
  e.turnOpen = true;
  const catalog = e.catalog;
  e.ws = { readyState: 1, send(text) {
    const cmd = JSON.parse(text);
    assert.equal(cmd.op, "transferStatus");
    e.pending.get(cmd.cid)({ ok: true, data: { id: "old", phase: "done", agent: "codex", model: "old-model" } });
    e.pending.delete(cmd.cid);
  } };
  await watchProviderTransfer(e);
  assert.equal(e.model, "newer-model");
  assert.equal(e.turnOpen, true);
  assert.equal(e.catalog, catalog);
  assert.equal(e.providerTransfer, null);
});

test("switching away from a chat during a provider transfer keeps watching and clears the bar on done", async (t) => {
  const e = bench(t);
  const { watchProviderTransfer } = await app("provider-transfer");
  e.agent = "antigravity";
  e.model = "gemini-4-neon";
  providerTransferState(e, { agent: "claude", model: "opus", phase: "preparing" });
  e.host.remove();
  assert.equal(e.host.isConnected, false);
  let calls = 0;
  e.ws = { readyState: 1, send(text) {
    const cmd = JSON.parse(text);
    if (cmd.op === "transferStatus") {
      calls += 1;
      e.pending.get(cmd.cid)({ ok: true, data: { id: "t1", phase: "done", agent: "claude", model: "opus" } });
      e.pending.delete(cmd.cid);
      return;
    }
    e.pending.get(cmd.cid)?.({ ok: true, data: { models: [{ value: "opus", label: "Opus" }] } });
    e.pending.delete(cmd.cid);
  } };
  const job = await watchProviderTransfer(e);
  assert.equal(calls, 1);
  assert.equal(job.phase, "done");
  assert.equal(e.providerTransfer, null);
  assert.equal(e.agent, "claude");
  assert.equal(e.model, "opus");
  assert.equal(e.host.querySelector('[role="status"]').hidden, true);
  assert.equal(e.host.querySelector(".sv-composer").getAttribute("aria-busy"), "false");
});

test("a live provider_changed event clears an active transfer immediately even when the chat is off screen", async (t) => {
  const e = bench(t);
  const { svEvent } = await app("chat-and-panes");
  e.agent = "antigravity";
  e.model = "gemini-4-neon";
  providerTransferState(e, { agent: "claude", model: "opus", phase: "preparing" });
  e.host.remove();
  assert.equal(e.host.isConnected, false);
  e.ws = { readyState: 1, send(text) {
    const cmd = JSON.parse(text);
    e.pending.get(cmd.cid)?.({ ok: true, data: { models: [{ value: "opus", label: "Opus" }] } });
    e.pending.delete(cmd.cid);
  } };
  svEvent(e, { type: "driver", subtype: "provider_changed", agent: "claude", model: "opus" });
  assert.equal(e.providerTransfer, null);
  assert.equal(e.agent, "claude");
  assert.equal(e.model, "opus");
  assert.equal(e.host.querySelector('[role="status"]').hidden, true);
  assert.equal(e.host.querySelector(".sv-composer").getAttribute("aria-busy"), "false");
});

test("a live started_fresh event resolves an awaited clean fresh start without waiting for the next poll", async (t) => {
  const e = bench(t);
  const { startFresh } = await app("provider-transfer");
  const { svEvent } = await app("chat-and-panes");
  e.ws = { readyState: 1, send(text) {
    const cmd = JSON.parse(text);
    if (cmd.op === "startFresh") {
      e.pending.get(cmd.cid)({ ok: true, data: { id: "f1", fresh: true, phase: "preparing" } });
      e.pending.delete(cmd.cid);
      return;
    }
    if (cmd.op === "transferStatus") {
      e.pending.get(cmd.cid)({ ok: true, data: { id: "f1", fresh: true, phase: "starting" } });
      e.pending.delete(cmd.cid);
      setTimeout(() => svEvent(e, { type: "driver", subtype: "started_fresh", history: "", clean: true }), 10);
      return;
    }
    e.pending.get(cmd.cid)?.({ ok: true });
    e.pending.delete(cmd.cid);
  } };
  const started = Date.now();
  const job = await startFresh(e, { clean: true });
  assert.equal(job?.phase, "done");
  assert.equal(e.providerTransfer, null);
  assert.equal(e.host.querySelector('[role="status"]').hidden, true);
  assert.ok(Date.now() - started < 500, "should settle immediately on started_fresh rather than waiting for the 1s poll");
});

test("mounting a chat with an unresolved transfer resumes watching and clears the bar", async (t) => {
  const e = bench(t);
  const { mountStructured } = await app("chat-stretches");
  providerTransferState(e, { agent: "claude", model: "opus", phase: "preparing" });
  e.host.remove();
  const well = document.createElement("div");
  document.body.appendChild(well);
  t.after(() => well.remove());
  let polled = false;
  e.ws = { readyState: 1, send(text) {
    const cmd = JSON.parse(text);
    if (cmd.op === "transferStatus") {
      polled = true;
      e.pending.get(cmd.cid)({ ok: true, data: { id: "t2", phase: "done", agent: "claude", model: "opus" } });
      e.pending.delete(cmd.cid);
      return;
    }
    e.pending.get(cmd.cid)?.({ ok: true, data: { models: [{ value: "opus", label: "Opus" }] } });
    e.pending.delete(cmd.cid);
  } };
  mountStructured({ name: e.name, where: "local", agent: "claude", model: "opus" }, well);
  await e.transferWatch;
  assert.equal(polled, true);
  assert.equal(e.providerTransfer, null);
  assert.equal(e.host.querySelector('[role="status"]').hidden, true);
});
