import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { app, views } from "./dom.mjs";

await views();

const { connectStructured, getStructured, SV_UNBATCHED_SETTLE_MS } = await app("chat-stretches");
const { structPool } = await app("structured-seats");

globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });

const links = [];
window.hiveLink = {
  open(path, handlers) {
    const link = { path, handlers, sent: [] };
    links.push(link);
    return { send: (text) => link.sent.push(JSON.parse(text)), close() {} };
  }
};

let count = 0;

function pane() {
  const e = getStructured({ name: `link-${++count}`, where: "local" });
  document.body.appendChild(e.host);
  connectStructured(e);
  const link = links.at(-1);
  return {
    e,
    link,
    open: () => link.handlers.open(),
    frame: (body) => link.handlers.data(JSON.stringify(body)),
    asked: (type) => link.sent.filter((one) => one.type === type).length,
    shut() {
      for (const one of link.sent) link.handlers.data(JSON.stringify({ bridge_reply: { ok: false, silent: true }, cid: one.cid }));
      e.ws = null;
      e.host.remove();
      structPool.delete(e.name);
    }
  };
}

const said = (seq, text) => ({ seq, type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });

test("the pane asks the driver for its state the moment the window lands, not 1.5 s later", () => {
  const p = pane();
  try {
    p.open();
    assert.equal(p.asked("state"), 0, "the state was asked before the window was painted, and the window would overwrite it");
    p.frame([said(1, "one"), said(2, "two"), said(3, "three")]);
    assert.equal(p.e.lastSeq, 3, "the batch was not painted");
    assert.equal(p.asked("state"), 1, "the state waited for a timer instead of the window");
    p.frame([said(3, "three"), said(4, "four")]);
    assert.equal(p.e.lastSeq, 4);
    assert.equal(p.asked("state"), 1, "every batch asked again");
  } finally {
    p.shut();
  }
});

test("a single event still paints, and repeats and old events are left out", () => {
  const p = pane();
  try {
    p.open();
    p.frame([]);
    assert.equal(p.asked("state"), 1, "an empty window is still the window");
    p.frame(said(1, "one"));
    p.frame([said(2, "two"), said(1, "one"), said(3, "three")]);
    p.frame(said(2, "two"));
    assert.equal(p.e.lastSeq, 3);
    assert.deepEqual(p.e.conv.blocks.filter((block) => block.kind === "said").map((block) => block.parts.join("")), ["<p>one</p>", "<p>two</p>", "<p>three</p>"]);
  } finally {
    p.shut();
  }
});

test("a server that sends no batch still gets asked, after the old wait", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const p = pane();
  try {
    p.open();
    p.frame(said(1, "one"));
    mock.timers.tick(SV_UNBATCHED_SETTLE_MS - 1);
    assert.equal(p.asked("state"), 0);
    mock.timers.tick(1);
    assert.equal(p.asked("state"), 1);
    p.frame([said(2, "two")]);
    assert.equal(p.asked("state"), 1, "the late batch asked a second time");
  } finally {
    p.shut();
    mock.timers.reset();
  }
});
