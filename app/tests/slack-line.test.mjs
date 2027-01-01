import { test } from "node:test";
import assert from "node:assert/strict";
import { app, views } from "./dom.mjs";
import { missionForSlack, saidOnSlack } from "../../server/slack/slack-note.mjs";

await views();
const { svEvent } = await app("chat-and-panes");
const { getStructured } = await app("chat-stretches");
const { deriveTimelineRows } = await app("timeline-rows");

const LINK = "https://example.slack.com/archives/C1/p1000000";
const look = () => ({ say: (text) => text, busy: false, steers: new Set(), unreadSteers: new Set(), autoSteers: new Map(), unfolded: new Set(), expanded: new Set(), users: new Set(), status: [], keepsSaid: true });

function chat(name, texts) {
  const e = getStructured({ name, where: "local", agent: "claude" });
  document.body.appendChild(e.host);
  texts.forEach((text, at) => svEvent(e, { type: "user", subtype: "say", seq: at + 1, cid: `c${at}`, ts: new Date((at + 1) * 1000).toISOString(), message: { content: [{ type: "text", text }] } }));
  const bubbles = e.conv.blocks.filter((one) => one.kind === "bubble");
  const rows = deriveTimelineRows(bubbles, look());
  return { e, bubbles, rowOf: (at) => rows.find((row) => row.key === bubbles[at].key) };
}

test("what comes from slack is told apart from what the person typed, with only the words of who wrote it", () => {
  const { e, bubbles, rowOf } = chat("slack-line", [
    missionForSlack({ text: "the report is empty", channelName: "support", person: "Marina", personId: "U1", link: LINK, attached: ["a.png"] }),
    saidOnSlack({ text: "the December one", person: "Caio", personId: "U2" }),
    "tell me here what it was"
  ]);
  assert.deepEqual(bubbles.map((one) => one.text), ["the report is empty", "the December one", "tell me here what it was"]);
  assert.equal(rowOf(0).slack.who, "Marina");
  assert.deepEqual(rowOf(0).slack.files, ["a.png"]);
  assert.equal(rowOf(1).slack.who, "Caio");
  assert.equal(rowOf(1).slack.place, "#support", "the later message says the channel the chat was opened from");
  assert.equal(rowOf(1).slack.link, LINK);
  assert.equal(rowOf(2).slack, undefined);
  assert.equal(e.sent.join("|"), "tell me here what it was", "the arrow up brings back only what the person typed");
  e.host.remove();
});

test("a message with only a file shows the file, and never an empty image", () => {
  const { e, bubbles, rowOf } = chat("slack-file", [saidOnSlack({ text: "(no text, only what is attached)", person: "Marina", attached: ["a.png"] })]);
  assert.equal(bubbles[0].text, "");
  assert.deepEqual(rowOf(0).slack.files, ["a.png"]);
  e.host.remove();
});
