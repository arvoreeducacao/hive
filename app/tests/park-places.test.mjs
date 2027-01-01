import { test } from "node:test";
import assert from "node:assert/strict";
import { createPlaces, fromOthers, keptPlace, keptWatch, listenEvery, placeFrom, printOf, settled, toolToWatch, watchFired } from "../lib/park-places.mjs";
import { askHubTool } from "../lib/hub-tool.mjs";

const LINK = "https://team.slack.com/archives/C0123ABC/p1798560940774369";
const NOW = 1798570000;

test("a place is a Slack message, a direct conversation or a WhatsApp number, and nothing else", () => {
  assert.deepEqual(placeFrom(LINK), { kind: "slack", channel: "C0123ABC", ts: "1798560940.774369", from: 1798560940.774369, link: LINK });
  const inThread = placeFrom(`${LINK}?thread_ts=1798560000.000100&cid=C0123ABC`);
  assert.deepEqual([inThread.ts, inThread.from], ["1798560000.000100", 1798560940.774369], "the thread is the parent's, and the wait starts at the linked message");
  assert.equal(placeFrom("https://team.slack.com/archives/D0123ABC").ts, "");
  assert.deepEqual(placeFrom("whatsapp: +55 (11) 99999-0000"), { kind: "whatsapp", target: "5511999990000@s.whatsapp.net", from: 0 });
  assert.equal(placeFrom("whatsapp:12036304@g.us").target, "12036304@g.us");
  for (const wrong of ["", "tomorrow", "https://example.com/archives/C0123ABC/p1798560940774369", "whatsapp:Theo", "+5511999990000"]) assert.equal(placeFrom(wrong), null, wrong);
});

test("what is kept of a place and of a watch survives the file, and a broken one is dropped", () => {
  const place = { kind: "slack", channel: "C1", ts: "1798560940.774369", direct: false, link: LINK, name: "#fair", after: 12.5 };
  assert.deepEqual(keptPlace(place), place);
  assert.deepEqual(keptPlace({ kind: "whatsapp", target: "5511999990000", name: "Clara", after: "x" }), { kind: "whatsapp", target: "5511999990000@s.whatsapp.net", name: "Clara", after: 0 });
  for (const wrong of [null, {}, { kind: "slack", channel: "../x" }, { kind: "whatsapp", target: "Clara" }]) assert.equal(keptPlace(wrong), null);
  assert.deepEqual(keptWatch({ server: "crm", tool: "get_deal", arguments: { id: 7 }, has: "", print: "abc" }), { server: "crm", tool: "get_deal", arguments: { id: 7 }, has: "", print: "abc" });
  assert.equal(keptWatch(undefined), null);
});

test("only a tool that reads can be watched", () => {
  assert.equal(toolToWatch(undefined).watch, null);
  assert.match(toolToWatch({ server: "crm" }).error, /server and the tool/);
  for (const tool of ["send_channel_message", "createIssue", "deal-update", "get_and_delete", "run_pipeline"]) assert.match(toolToWatch({ server: "x", tool }).error, /only reads/, tool);
  for (const tool of ["get_deal", "list_runs", "getRunStatus", "run_select_query", "settings"]) assert.equal(toolToWatch({ server: "x", tool }).watch.tool, tool);
  assert.deepEqual(toolToWatch({ server: "x", tool: "get_deal", arguments: [1] }).watch.arguments, {});
});

test("a watch fires when the answer changes, or when it says what the chat waits for", () => {
  const watch = { has: "", print: printOf("open") };
  assert.equal(watchFired(watch, " open\n"), false, "spaces are not a change");
  assert.equal(watchFired(watch, "closed"), true);
  assert.equal(watchFired({ ...watch, has: "Won" }, "still open, seen at 10:00"), false);
  assert.equal(watchFired({ ...watch, has: "Won" }, "stage: won"), true);
});

test("a burst is one answer: it settles once it is quiet, or after five minutes of talk", () => {
  assert.equal(settled([], 1000), false);
  assert.equal(settled([{ at: 990 }], 1000), false);
  assert.equal(settled([{ at: 950 }], 1000), true);
  assert.equal(settled([{ at: 900 }, { at: 990 }], 1000), false);
  assert.equal(settled([{ at: 690 }, { at: 990 }], 1000), true);
  assert.deepEqual(fromOthers([{ mine: true }, { app: true }, { who: "Theo" }]), [{ who: "Theo" }]);
  assert.ok(listenEvery({ at: 0 }, 60_000) < listenEvery({ at: 0 }, 24 * 60 * 60 * 1000));
});

test("opening a place says its name and from when to listen, and why it cannot", async () => {
  const slack = {
    place: async (channel) => {
      if (channel === "C404") throw Object.assign(new Error("channel_not_found"), { slack: "channel_not_found" });
      return channel.startsWith("D") ? { name: "Theo", direct: true } : { name: "#fair", direct: false };
    },
    answers: async () => []
  };
  const whatsapp = { open: async () => ({ name: "Clara", mineAt: NOW - 60 }), read: async () => { throw new Error("not listening"); } };
  const places = createPlaces({ slack, whatsapp });
  const thread = await places.open(LINK, NOW);
  assert.deepEqual([thread.place.name, thread.place.after, thread.place.link, "from" in thread.place], ["#fair", 1798560940.774369, LINK, false]);
  assert.equal((await places.open(LINK, NOW + 10 * 24 * 60 * 60)).place.after, NOW + 9 * 24 * 60 * 60, "an old thread is read one day back at most");
  assert.equal((await places.open("https://team.slack.com/archives/D1", NOW)).place.after, NOW);
  assert.match((await places.open("https://team.slack.com/archives/C1", NOW)).error, /link the message/);
  assert.match((await places.open("https://team.slack.com/archives/C404/p1798560940774369", NOW)).error, /Slack: channel_not_found/);
  assert.match((await places.open("later", NOW)).error, /cannot listen to "later"/);
  const clara = await places.open("whatsapp:+5511999990000", NOW);
  assert.deepEqual([clara.place.name, clara.place.after], ["Clara", NOW - 60]);
  assert.deepEqual(await places.read(clara.place), { error: "not listening" });
  assert.deepEqual(await places.look({ server: "x", tool: "get" }), { error: "no hub on this machine to ask" });
});

function gateway(answers) {
  const asked = [];
  return {
    asked,
    fetchImpl: async (url, { headers, body }) => {
      asked.push({ url, unattended: headers["x-hive-unattended"], ...JSON.parse(body).params });
      const { status = 200, text } = answers[Math.min(asked.length, answers.length) - 1];
      return { status, ok: status < 400, text: async () => text };
    }
  };
}

test("a tool of the hub is asked in one call, and the words of its answer come back", async () => {
  const good = gateway([{ text: 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"open"},{"type":"image"}]}}\n\n' }]);
  assert.equal(await askHubTool({ server: "crm", tool: "get_deal", args: { id: 7 }, token: "t", port: 1, fetchImpl: good.fetchImpl }), "open");
  assert.deepEqual(good.asked, [{ url: "http://127.0.0.1:1/mcp/crm", unattended: undefined, name: "get_deal", arguments: { id: 7 } }]);
  const remote = gateway([{ status: 404, text: "{}" }, { text: '{"id":1,"result":{"content":[{"type":"text","text":"page"}]}}' }]);
  assert.equal(await askHubTool({ server: "wiki", tool: "read", token: "t", port: 1, unattended: true, fetchImpl: remote.fetchImpl }), "page");
  assert.deepEqual(remote.asked.map((one) => [one.url.split("/mcp/")[1], one.unattended]), [["wiki", "1"], ["remote/wiki", "1"]]);
});

test("a tool that refuses, a server that is not there and a hub with no token say so", async () => {
  const ask = (answers, over = {}) => askHubTool({ server: "crm", tool: "get_deal", token: "t", port: 1, fetchImpl: gateway(answers).fetchImpl, ...over });
  await assert.rejects(ask([{ text: '{"id":1,"result":{"isError":true,"content":[{"type":"text","text":"no such deal"}]}}' }]), /no such deal/);
  await assert.rejects(ask([{ text: '{"id":1,"error":{"message":"1Password was not opened"}}' }]), /1Password was not opened/);
  await assert.rejects(ask([{ status: 404, text: '{"error":"no"}' }]), /no server called crm/);
  await assert.rejects(ask([{ status: 500, text: "oops" }]), /answered 500/);
  await assert.rejects(ask([], { token: "" }), /no hub on this machine/);
  await assert.rejects(ask([], { server: "../vault/read" }), /as the hub lists them/);
});
