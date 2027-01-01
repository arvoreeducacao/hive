import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { asForm, askSlack, attachedNames, callsTheBot, chatOfSeat, chatOfThread, lastChatIn, missionForSlack, placeOf, readChats, saidOnSlack, slackKeys, slackified, splitForSlack, withoutTheBot, writeChats } from "../slack/slack-hive.mjs";

const home = () => mkdtempSync(join(tmpdir(), "hive-slack-"));

test("the keys come from the hub .env when the process has none", () => {
  const file = join(home(), ".env");
  writeFileSync(file, ["OTHER=1", "HIVE_SLACK_BOT_TOKEN=xoxb-bot", "HIVE_SLACK_APP_TOKEN=\"xapp-socket\"", "HIVE_SLACK_USERS=U1, U2"].join("\n"));
  const keys = slackKeys({ env: {}, envFile: file });
  assert.equal(keys.bot, "xoxb-bot");
  assert.equal(keys.app, "xapp-socket");
  assert.deepEqual(keys.people, ["U1", "U2"]);
});

test("the process env wins over the file, and a missing file leaves the keys empty", () => {
  const file = join(home(), ".env");
  writeFileSync(file, "HIVE_SLACK_BOT_TOKEN=from-file");
  assert.equal(slackKeys({ env: { HIVE_SLACK_BOT_TOKEN: "from-env" }, envFile: file }).bot, "from-env");
  assert.deepEqual(slackKeys({ env: {}, envFile: join(home(), "nothing-here") }), { bot: "", app: "", people: [], api: "https://slack.com/api", relayed: false });
});

test("every call is form encoded, because the web api refuses json on most methods", async () => {
  let seen = null;
  const fetchImpl = async (url, options) => {
    seen = { url, type: options.headers["content-type"], body: options.body };
    return { json: async () => ({ ok: true, user_id: "U9" }) };
  };
  const said = await askSlack("users.info", "xoxb-bot", { user: "U9", empty: "" }, { fetchImpl });
  assert.equal(said.user_id, "U9");
  assert.match(seen.type, /x-www-form-urlencoded/);
  assert.equal(seen.body, "user=U9");
  assert.equal(seen.url, "https://slack.com/api/users.info");
});

test("a refusal comes back as an error a caller can read", async () => {
  const fetchImpl = async () => ({ status: 200, json: async () => ({ ok: false, error: "not_in_channel" }) });
  assert.deepEqual(await askSlack("chat.postMessage", "xoxb", {}, { fetchImpl }), { ok: false, error: "not_in_channel" });
  assert.deepEqual(await askSlack("chat.postMessage", "", {}, { fetchImpl }), { ok: false, error: "no slack token on this machine" });
});

test("asForm drops what slack has no room for", () => {
  assert.equal(asForm({ a: 1, b: "", c: null, d: undefined, e: "x y" }).toString(), "a=1&e=x+y");
});

test("a thread finds its chat, and a chat finds its thread", async () => {
  const dir = home();
  await writeChats(dir, [
    { channel: "C1", thread: "1.1", seat: "aurora" },
    { channel: "C1", thread: "2.2", seat: "bolha" }
  ]);
  const chats = await readChats(dir);
  assert.equal(chatOfThread(chats, "C1", "2.2").seat, "bolha");
  assert.equal(chatOfThread(chats, "C2", "2.2"), null);
  assert.equal(chatOfSeat(chats, "aurora").thread, "1.1");
  assert.equal(chatOfSeat(chats, "ninguem"), null);
});

test("the newest chat of a seat is the one that answers", async () => {
  const dir = home();
  await writeChats(dir, [
    { channel: "C1", thread: "1.1", seat: "aurora" },
    { channel: "C9", thread: "9.9", seat: "aurora" }
  ]);
  assert.equal(chatOfSeat(await readChats(dir), "aurora").channel, "C9");
});

test("a chats file that is not there reads as no chats", async () => {
  assert.deepEqual(await readChats(join(home(), "nothing")), []);
});

test("the mission opens with their own words, so the chat is named after the ask", () => {
  const said = missionForSlack({ text: "sobe o gráfico de leitura", channelName: "teste", person: "Jonas" });
  assert.ok(said.startsWith("sobe o gráfico de leitura"));
  assert.match(said, /#teste/);
  assert.match(said, /reply_on_slack/);
  assert.match(said, /sobe o gráfico de leitura/);
  assert.match(missionForSlack({ text: "oi", person: "Jonas", direct: true }), /a direct message/);
  assert.match(said, /Only the messages in the thread that mention the bot come back/);
  assert.doesNotMatch(missionForSlack({ text: "oi", person: "Jonas", direct: true }), /mention the bot/);
});

test("only a mention of this bot calls it", () => {
  assert.equal(callsTheBot({ type: "app_mention", text: "oi" }, "U1"), true);
  assert.equal(callsTheBot({ type: "message", text: "<@U1> sobe" }, "U1"), true);
  assert.equal(callsTheBot({ type: "message", text: "sobe" }, "U1"), false);
  assert.equal(callsTheBot({ type: "message", text: "<@U2> sobe" }, "U1"), false);
  assert.equal(callsTheBot({ type: "message", text: "<@U1> sobe" }, ""), false);
});

test("a relayed message names who said it and repeats the way back", () => {
  const said = saidOnSlack({ text: "e agora?", person: "Jonas" });
  assert.match(said, /Jonas/);
  assert.match(said, /reply_on_slack/);
  assert.match(said, /e agora\?/);
});

test("the bot's own handle is taken out of what the person said", () => {
  assert.equal(withoutTheBot("<@U1> sobe o  deploy", "U1"), "sobe o deploy");
  assert.equal(withoutTheBot("<@U1>", "U1"), "");
  assert.equal(withoutTheBot("olá <@U2>", "U1"), "olá <@U2>");
  assert.equal(withoutTheBot("<@U1> the list:\n• one  \n• two\n\n\n\nthanks", "U1"), "the list:\n• one\n• two\n\nthanks", "the lines they wrote stay lines");
});

test("markdown becomes slack's own", () => {
  assert.equal(slackified("**pronto**"), "*pronto*");
  assert.equal(slackified("[o PR](https://x.dev/1)"), "<https://x.dev/1|o PR>");
  assert.equal(slackified("## título"), "*título*");
  assert.equal(slackified("- um\n- dois"), "• um\n• dois");
});

test("a long answer is cut on whitespace, never mid word", () => {
  const whole = `${"a".repeat(30)} ${"b".repeat(30)} ${"c".repeat(30)}`;
  const pieces = splitForSlack(whole, 50);
  assert.equal(pieces.length, 3);
  assert.equal(pieces.join(" "), whole);
  assert.deepEqual(splitForSlack("   "), []);
  assert.deepEqual(splitForSlack("curto"), ["curto"]);
});

test("a mission points at the thread and tells the chat to read it, files included, with its own Slack tool", () => {
  const said = missionForSlack({
    text: "e agora?",
    channelName: "teste",
    person: "Jonas",
    link: "https://acme.slack.com/archives/C1/p1",
    attached: ["tela.mov"]
  });
  assert.ok(said.startsWith("e agora?"));
  assert.match(said, /attached to this message: tela\.mov/);
  assert.match(said, /The thread is at https:\/\/acme\.slack\.com\/archives\/C1\/p1\./);
  assert.match(said, /get_thread_from_link/);
  assert.match(said, /download_file/);
  assert.match(missionForSlack({ text: "oi", channel: "D01", thread: "4.4", direct: true }), /channel D01, thread 4\.4/);
});

test("a relayed message names its files and how to get them, and a file needs an id to count", () => {
  assert.match(saidOnSlack({ text: "olha", person: "Jonas", attached: ["print.png"] }), /attached to this message: print\.png — read the thread again with your Slack tool/);
  assert.doesNotMatch(saidOnSlack({ text: "olha", person: "Jonas" }), /attached/);
  assert.deepEqual(attachedNames({ files: [{ id: "F1", name: "a.png" }, { id: "F2", title: "b" }, null, { name: "no id" }] }), ["a.png", "b"]);
});

test("a place to post is a message link, a channel or a person", () => {
  assert.deepEqual(placeOf("https://acme.slack.com/archives/C024/p1765741234123456"), { channel: "C024", thread: "1765741234.123456", message: "1765741234.123456" });
  assert.deepEqual(placeOf("https://acme.slack.com/archives/C024/p1765741299000001?thread_ts=1765741234.123456&cid=C024"), { channel: "C024", thread: "1765741234.123456", message: "1765741299.000001" });
  assert.deepEqual(placeOf("<https://acme.slack.com/archives/C024/p1765741234123456>"), { channel: "C024", thread: "1765741234.123456", message: "1765741234.123456" });
  assert.deepEqual(placeOf("C0EXAMPLE01"), { channel: "C0EXAMPLE01", thread: "" });
  assert.deepEqual(placeOf("@U0EXAMPLE01"), { channel: "U0EXAMPLE01", thread: "" });
  assert.equal(placeOf("https://example.com/archives/C024/p1765741234123456"), null);
  assert.equal(placeOf("#infra-alerts"), null);
  assert.equal(placeOf(""), null);
});

test("a chat's own thread wins over the threads it posted in, and a direct message channel remembers its last chat", () => {
  const chats = [
    { channel: "C1", thread: "1.1", seat: "aurora" },
    { channel: "C2", thread: "2.2", seat: "aurora", posted: true },
    { channel: "D1", thread: "3.3", seat: "boreal" },
    { channel: "D1", thread: "4.4", seat: "aurora", posted: true }
  ];
  assert.equal(chatOfSeat(chats, "aurora").thread, "1.1");
  assert.equal(chatOfSeat([chats[1], chats[3]], "aurora").thread, "4.4");
  assert.equal(lastChatIn(chats, "D1").seat, "aurora");
  assert.equal(lastChatIn(chats, "D9"), null);
});

test("who said it carries their slack id, and a link in the relay says where to answer", () => {
  assert.match(missionForSlack({ text: "oi", person: "Ana", personId: "U9" }), /Ana \(Slack ID U9\)/);
  const said = saidOnSlack({ text: "e agora?", person: "Ana", personId: "U9", link: "https://acme.slack.com/archives/D1/p1000000000000001" });
  assert.match(said, /Ana \(Slack ID U9\) said this in the thread https:\/\/acme\.slack\.com\/archives\/D1\/p1000000000000001 — answer with reply_on_slack, to set to that link/);
  assert.match(saidOnSlack({ text: "e agora?" }), /^\[slack\] They said this in the same thread — answer with reply_on_slack:/);
});
