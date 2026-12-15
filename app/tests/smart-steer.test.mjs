import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();

const { svConvFlushAll } = await app("conversation-model");
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { IS_MAC } = await app("core");
const { dispatchMode, setFollowUp, setSmartSteerOn } = await app("composer-modes");
const { MAX_TOTAL_CHARS, extractTurnContext } = await app("steer-context");

const MOD = IS_MAC ? { metaKey: true } : { ctrlKey: true };
const settle = (ms = 20) => new Promise((go) => setTimeout(go, ms));

let seq = 0;

function busySeat({ saynowReply = { ok: true }, routeReply = null } = {}) {
  const name = `smart-${++seq}`;
  st.data = { ...(st.data || {}), sessions: [{ name, where: "local", state: "working" }], drafts: st.data?.drafts || {}, spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.appendChild(e.host);
  e.turnOpen = true;
  const sent = [];
  const routed = [];
  e.ws = {
    readyState: 1,
    send(raw) {
      const cmd = JSON.parse(raw);
      sent.push(cmd);
      queueMicrotask(() => {
        if (cmd.type === "say") return void e.pending.get(cmd.cid)?.({ ok: true, queued: true, cid: cmd.cid, uuid: `u-${cmd.cid}` });
        if (cmd.type === "saynow") return void e.pending.get(cmd.cid)?.(saynowReply);
        e.pending.get(cmd.cid)?.({ ok: true });
      });
    }
  };
  svEvent(e, { type: "user", subtype: "say", cid: `ask-${seq}`, images: [], message: { role: "user", content: [{ type: "text", text: "Fix the duplicate badge on the composer queue" }] } });
  svEvent(e, { type: "assistant", message: { content: [{ type: "tool_use", id: `t-${seq}`, name: "Edit", input: { file_path: "app/assets/composer.css", old_string: "a", new_string: "b" } }] } });
  svEvent(e, { type: "assistant", message: { content: [{ type: "text", text: "I updated the badge styles in composer.css and am checking the queue spacing next." }] } });

  let resolveRoute = null;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("/api/route/steer")) {
      const payload = JSON.parse(init?.body || "{}");
      routed.push(payload);
      const body = typeof routeReply === "function"
        ? await routeReply(payload)
        : routeReply === "defer"
          ? await new Promise((resolve) => { resolveRoute = resolve; })
          : (routeReply || { ok: true, action: "queue", steer: false, source: "router", probability: 0.2 });
      return { ok: true, status: 200, json: async () => body };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  return { e, sent, routed, releaseRoute: (body) => resolveRoute?.(body), box: e.host.querySelector(".sv-composer textarea") };
}

const press = (box, mods = {}) => box.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...mods }));
const rows = (e) => (svConvFlushAll(), [...e.host.querySelectorAll(".sv-queue .sv-qitem")]);
const bubbles = (e) => (svConvFlushAll(), [...e.scroll.querySelectorAll(".sv-user")]);

test("extractTurnContext includes only the active turn, concise tool labels, and caps size", () => {
  const { e } = busySeat();
  const earlier = { key: "old", kind: "bubble", text: "Old unrelated task from an earlier turn", dataset: { cid: "old-1" } };
  const oldSaid = { key: "old-said", kind: "said", raw: "Old answer that must not leak" };
  const ctx = extractTurnContext({ conv: { blocks: [earlier, oldSaid, ...e.conv.blocks], steers: e.conv.steers } });
  svConvFlushAll();
  assert.ok(ctx.length > 0 && ctx.length <= MAX_TOTAL_CHARS);
  assert.match(ctx, /Fix the duplicate badge/);
  assert.match(ctx, /composer\.css/);
  assert.doesNotMatch(ctx, /Old unrelated task/);
  assert.doesNotMatch(ctx, /Old answer that must not leak/);
});

test("dispatchMode supports smart mode and lets the modifier force steer", () => {
  assert.equal(dispatchMode({ running: true, alternate: false, steerable: true, preferred: "smart" }), "smart");
  assert.equal(dispatchMode({ running: true, alternate: true, steerable: true, preferred: "smart" }), "steer");
  assert.equal(dispatchMode({ running: true, alternate: false, steerable: false, preferred: "smart" }), "queue");
});

test("smart mode auto-steers when Jev says the queued message fits the active turn", async () => {
  setFollowUp("smart");
  const { e, sent, routed, box } = busySeat({
    routeReply: { ok: true, action: "steer", steer: true, source: "router", probability: 0.92, reason: "fits the active turn, steered in now" }
  });
  box.value = "looks like there are 2 badges here";
  press(box);
  await settle();
  assert.equal(routed.length, 1);
  assert.equal(routed[0].text, "looks like there are 2 badges here");
  assert.match(routed[0].context, /Fix the duplicate badge/);
  assert.deepEqual(sent.map((one) => one.type), ["say", "saynow"]);
  assert.equal(rows(e).length, 0);
  const hit = bubbles(e).find((el) => el.textContent.includes("looks like there are 2 badges here"));
  assert.ok(hit, "promoted message appears in the conversation");
  const mark = hit.querySelector(".tl-steer-mark.auto");
  assert.ok(mark, "auto-steered bubble carries the auto steer badge");
  assert.match(mark.textContent, /Auto-steered · waiting to be read/);
  assert.match(mark.title, /92%/);

  svEvent(e, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-1", content: "ok" }] } });
  svEvent(e, { type: "assistant", message: { content: [{ type: "text", text: "Good catch, removing the duplicate badge now." }] } });
  await settle();
  const settledMark = bubbles(e).find((el) => el.textContent.includes("looks like there are 2 badges here"))?.querySelector(".tl-steer-mark.auto");
  assert.equal(settledMark?.textContent.trim(), "Auto-steered");
});

test("smart mode keeps unrelated follow-ups in the queue with a quiet Next turn badge", async () => {
  setFollowUp("smart");
  const { e, sent, routed, box } = busySeat({
    routeReply: { ok: true, action: "queue", steer: false, source: "router", probability: 0.18, reason: "reads as a next step, kept in the queue" }
  });
  box.value = "after that, open a PR";
  press(box);
  await settle();
  assert.equal(routed.length, 1);
  assert.deepEqual(sent.map((one) => one.type), ["say"]);
  assert.equal(rows(e).length, 1);
  const badge = rows(e)[0].querySelector(".cp-q-route.queued");
  assert.ok(badge);
  assert.equal(badge.textContent.trim(), "Next turn");
  assert.match(badge.title, /18%/);
});

test("smart mode shows checking state while Jev runs and discards late answers if the user removes the item", async () => {
  setFollowUp("smart");
  const { e, sent, releaseRoute, box } = busySeat({ routeReply: "defer" });
  box.value = "wait, use the other icon";
  press(box);
  await settle();
  assert.equal(rows(e).length, 1);
  assert.ok(rows(e)[0].querySelector(".cp-q-bubble.checking"));
  assert.ok(rows(e)[0].querySelector(".cp-q-route.checking"));

  rows(e)[0].querySelector('[data-act="q-drop"]').click();
  await settle();
  assert.equal(rows(e).length, 0);

  releaseRoute({ ok: true, action: "steer", steer: true, source: "router", probability: 0.96 });
  await settle();
  assert.deepEqual(sent.map((one) => one.type), ["say", "unsay"], "a removed message is never steered after cancellation");
});

test("when the driver refuses mid-turn steer, smart mode quietly keeps the item queued without errors", async () => {
  setFollowUp("smart");
  const { e, sent, box } = busySeat({
    saynowReply: { ok: false, error: "Gemini cannot take a message in the middle of a turn" },
    routeReply: { ok: true, action: "steer", steer: true, source: "router", probability: 0.95 }
  });
  box.value = "also fix the padding";
  press(box);
  await settle();
  assert.deepEqual(sent.map((one) => one.type), ["say", "saynow"]);
  assert.equal(rows(e).length, 1, "message stays safely in the queue");
  assert.equal(e.steerRefused, true, "marks provider as non-steerable for subsequent messages");
  const warnings = (svConvFlushAll(), [...e.scroll.querySelectorAll(".sv-meta.warn")]);
  assert.equal(warnings.length, 0, "no error banner is shown on silent fallback");
});

test("mod+enter in smart mode bypasses the router and steers immediately", async () => {
  setFollowUp("smart");
  const { e, sent, routed, box } = busySeat();
  box.value = "stop touching the migration";
  press(box, MOD);
  await settle();
  assert.equal(routed.length, 0);
  assert.deepEqual(sent.map((one) => one.type), ["say", "saynow"]);
  assert.equal(rows(e).length, 0);
});

test("when auto-steer is disabled in router settings, smart mode queues without calling the router", async () => {
  setFollowUp("smart");
  setSmartSteerOn(false);
  try {
    const { e, sent, routed, box } = busySeat();
    box.value = "check the spacing too";
    press(box);
    await settle();
    assert.equal(routed.length, 0);
    assert.deepEqual(sent.map((one) => one.type), ["say"]);
    assert.equal(rows(e).length, 1);
  } finally {
    setSmartSteerOn(true);
    setFollowUp("smart");
  }
});

test("image-only messages stay queued without calling the text-only router", async () => {
  setFollowUp("smart");
  const { e, sent, routed } = busySeat();
  e.type("[Image #1]", ["/tmp/shot.png"]);
  await settle();
  assert.equal(routed.length, 0);
  assert.deepEqual(sent.map((one) => one.type), ["say"]);
  assert.equal(rows(e).length, 1);
  assert.equal(rows(e)[0].querySelector(".cp-q-route"), null);
});
