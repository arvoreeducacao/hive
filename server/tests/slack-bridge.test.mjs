import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createSlackBridge, NAMES_READ, NOT_MINE, ONLY_THE_TEAM, PING_EVERY, PONG_WAIT } from "../slack/slack-bridge.mjs";
import { readChats } from "../slack/slack-hive.mjs";

const JONAS = "U0EXAMPLE01";
const BOT = "U0EXAMPLE02";

class FakeSocket {
  constructor(url) { this.url = url; this.sent = []; this.listeners = new Map(); FakeSocket.last = this; }
  on(kind, fn) { this.listeners.set(kind, fn); return this; }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  close() { this.listeners.get("close")?.(); }
  open() { this.listeners.get("open")?.(); }
  ping() { this.pings = (this.pings || 0) + 1; }
  pong() { this.listeners.get("pong")?.(); }
  terminate() { this.terminated = true; }
}

function stage({ people = [JONAS], opens = () => ({ name: "aurora", where: "local" }), says = () => ({ ok: true }), now = Date.now, users = {}, ...extra } = {}) {
  const home = mkdtempSync(join(tmpdir(), "hive-slack-bridge-"));
  const calls = [];
  const said = [];
  const fetchImpl = async (url, options) => {
    const method = url.split("/").pop();
    const body = Object.fromEntries(new URLSearchParams(options.body));
    calls.push({ method, body });
    if (method === "apps.connections.open") return { json: async () => ({ ok: true, url: "wss://slack/socket" }) };
    if (method === "auth.test") return { json: async () => ({ ok: true, user_id: BOT, user: "hive", team_id: "T1" }) };
    if (method === "users.info") return { json: async () => ({ ok: true, user: users[body.user] || { name: "jonas.barros", team_id: "T1", profile: { display_name: "Jonas" } } }) };
    if (method === "conversations.info") return { json: async () => ({ ok: true, channel: { name: "teste" } }) };
    if (method === "chat.postMessage") { said.push(body); return { json: async () => ({ ok: true, ts: "9.9", channel: body.channel.startsWith("U") ? "D77" : body.channel }) }; }
    if (method === "chat.getPermalink") return { json: async () => ({ ok: true, permalink: "https://acme.slack.com/archives/C024/p1000000" }) };
    return { json: async () => ({ ok: true }) };
  };
  const opened = [];
  const relayed = [];
  const bridge = createSlackBridge({
    home,
    keysOf: () => ({ bot: "xoxb-test", app: "xapp-test", people }),
    openChat: async (mission) => { opened.push(mission); return opens(mission); },
    say: async (seat, text) => { relayed.push({ seat, text }); return says(seat, text); },
    socketImpl: FakeSocket,
    fetchImpl,
    now,
    ...extra
  });
  return { home, bridge, calls, said, opened, relayed };
}

const envelope = (event) => JSON.stringify({ type: "events_api", envelope_id: "e1", payload: { event } });

const mention = (over = {}) => ({
  type: "app_mention", user: JONAS, text: `<@${BOT}> sobe o relatório`, ts: "1.1", channel: "C024", ...over
});

test("the bridge connects, learns who it is, and acks every envelope", async () => {
  const it = stage();
  const up = await it.bridge.tick();
  FakeSocket.last.open();
  assert.equal(up.running, false);
  assert.equal(it.bridge.botUser, BOT);
  assert.equal((await it.bridge.tick()).running, true);
  await it.bridge.take(envelope(mention()));
  assert.deepEqual(FakeSocket.last.sent, [{ envelope_id: "e1" }]);
});

test("a mention opens a chat with the person's own defaults and binds the thread", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));

  assert.equal(it.opened.length, 1);
  assert.match(it.opened[0].prompt, /sobe o relatório/);
  assert.match(it.opened[0].prompt, /#teste/);
  assert.match(it.opened[0].prompt, /reply_on_slack/);
  assert.equal(it.opened[0].errand, "slack · #teste");

  const chats = await readChats(it.home);
  assert.deepEqual(chats.map((one) => [one.channel, one.thread, one.seat]), [["C024", "1.1", "aurora"]]);
  assert.match(it.said[0].text, /aurora/);
  assert.equal(it.said[0].thread_ts, "1.1");
  assert.ok(it.calls.some((one) => one.method === "reactions.add" && one.body.name === "eyes"));
});

test("the next mention in the thread lands in the chat instead of opening another", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: `<@${BOT}> e o de escrita?`, ts: "2.2", thread_ts: "1.1", channel: "C024" }));

  assert.equal(it.opened.length, 1);
  assert.equal(it.relayed.length, 1);
  assert.equal(it.relayed[0].seat, "aurora");
  assert.match(it.relayed[0].text, /e o de escrita\?/);
  assert.ok(!it.relayed[0].text.includes(`<@${BOT}>`));
  assert.match(it.relayed[0].text, /Jonas/);
});

test("a person mentioned in the message reaches the chat with their name, not only their id", async () => {
  const it = stage({ users: { U2: { name: "caio", team_id: "T1", profile: { display_name: "Caio" } } } });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ text: `<@${BOT}> <@U2> also saw it, right <@U2>?` })));
  assert.match(it.opened[0].prompt, /^<@U2\|Caio> also saw it, right <@U2\|Caio>\?/);
  assert.equal(it.calls.filter((one) => one.method === "users.info" && one.body.user === "U2").length, 1);
});

test("a message that mentions a crowd reads only the first names, and the others keep their id", async () => {
  const it = stage();
  await it.bridge.tick();
  const crowd = Array.from({ length: NAMES_READ + 5 }, (_, at) => `<@U${100 + at}>`).join(" ");
  await it.bridge.take(envelope(mention({ text: `<@${BOT}> ${crowd}` })));
  assert.equal(it.calls.filter((one) => one.method === "users.info" && /^U1\d\d$/.test(one.body.user)).length, NAMES_READ);
  assert.ok(it.opened[0].prompt.includes(`<@U${100 + NAMES_READ}>`));
});

test("a message in a bound thread that does not mention the bot stays in slack", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  it.said.length = 0;
  it.calls.length = 0;
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "valeu, depois eu vejo", ts: "2.3", thread_ts: "1.1", channel: "C024", channel_type: "channel" }));
  await it.bridge.take(envelope({ type: "message", user: "UXPTO", text: "também quero ver", ts: "2.4", thread_ts: "1.1", channel: "C024", channel_type: "channel" }));

  assert.equal(it.opened.length, 1);
  assert.equal(it.relayed.length, 0);
  assert.equal(it.said.length, 0);
  assert.equal(it.calls.length, 0);
});

test("the opening note tells a channel how to call the chat again, and a direct message needs no such note", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  assert.match(it.said[0].text, /me marque na thread/);

  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "oi", ts: "4.5", channel: "D01", channel_type: "im" }));
  assert.doesNotMatch(it.said[1].text, /me marque/);
});

test("the channel copy of a mention that arrives before the mention itself still opens one chat", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope({ ...mention(), type: "message", channel_type: "channel" }));
  await it.bridge.take(envelope(mention()));
  assert.equal(it.opened.length, 1);
  assert.equal(it.relayed.length, 0);
});

test("the mention and the channel copy of the same message only work once", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  await it.bridge.take(envelope({ ...mention(), type: "message", channel_type: "channel" }));
  assert.equal(it.opened.length, 1);
  assert.equal(it.relayed.length, 0);
});

test("a channel message in no thread of ours is none of our business", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "papo do canal", ts: "3.3", channel: "C024", channel_type: "channel" }));
  assert.equal(it.opened.length, 0);
  assert.equal(it.said.length, 0);
});

test("a direct message opens a chat with no channel to name", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "oi", ts: "4.4", channel: "D01", channel_type: "im" }));
  assert.equal(it.opened.length, 1);
  assert.equal(it.opened[0].errand, "slack · mensagem direta");

  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "e mais isso", ts: "4.6", thread_ts: "4.4", channel: "D01", channel_type: "im" }));
  assert.equal(it.opened.length, 1);
  assert.equal(it.relayed.length, 1);
  assert.match(it.relayed[0].text, /e mais isso/);
});

test("someone else's machine is not driven by someone else", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ user: "UXPTO" })));
  assert.equal(it.opened.length, 0);
  assert.equal(it.said[0].text, NOT_MINE);
});

test("the bot never answers itself, and edits and joins are not messages", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope({ type: "message", user: BOT, bot_id: "B0C3", text: "eu mesmo", ts: "5.5", channel: "D01", channel_type: "im" }));
  await it.bridge.take(envelope({ type: "message", bot_id: "B1", text: "outro robô", ts: "6.6", channel: "D01", channel_type: "im" }));
  await it.bridge.take(envelope({ type: "message", subtype: "channel_join", user: JONAS, text: "entrou", ts: "7.7", channel: "C024" }));
  assert.equal(it.opened.length, 0);
  assert.equal(it.relayed.length, 0);
  assert.equal(it.said.length, 0);
});

test("a message the person sent through a token that looks like a robot still counts", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ bot_id: "B0748" })));
  assert.equal(it.opened.length, 1);
});

test("another app writing in a bound thread is ignored without a word", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  it.said.length = 0;
  await it.bridge.take(envelope({ type: "message", user: "UBOTX", bot_id: "B77", text: "deploy ok", ts: "7.1", thread_ts: "1.1", channel: "C024" }));
  assert.equal(it.relayed.length, 0);
  assert.equal(it.said.length, 0);
});

test("a chat that is gone gives the thread a new one", async () => {
  const it = stage({ says: () => ({ ok: false, error: "that seat is not alive here anymore" }) });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: `<@${BOT}> voltei`, ts: "8.8", thread_ts: "1.1", channel: "C024" }));

  assert.equal(it.opened.length, 2);
  assert.match(it.said.map((one) => one.text).join("\n"), /não está mais aberto/);
  const chats = await readChats(it.home);
  assert.equal(chats.length, 1);
  assert.equal(chats[0].thread, "1.1");
});

test("a chat that will not open says so in the thread and binds nothing", async () => {
  const it = stage({ opens: () => ({ error: "no tmux on this machine" }) });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  assert.match(it.said[0].text, /no tmux on this machine/);
  assert.deepEqual(await readChats(it.home), []);
});

test("the seat's answer goes back to its own thread, in slack's own markup", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention()));
  it.said.length = 0;

  const sent = await it.bridge.replyFromSeat("aurora", "**pronto**: [o PR](https://x.dev/1)");
  assert.deepEqual(sent, { ok: true, channel: "C024", thread: "1.1" });
  assert.equal(it.said[0].text, "*pronto*: <https://x.dev/1|o PR>");
  assert.equal(it.said[0].thread_ts, "1.1");

  assert.match((await it.bridge.replyFromSeat("outra", "oi")).error, /did not come from slack/);
  assert.match((await it.bridge.replyFromSeat("aurora", "   ")).error, /nothing to say/);
});

test("with no tokens the bridge stays down and says why", async () => {
  const it = stage({ people: [] });
  const quiet = createSlackBridge({ home: it.home, keysOf: () => ({ bot: "", app: "", people: [] }), socketImpl: FakeSocket });
  const said = await quiet.tick();
  assert.equal(said.running, false);
  assert.match(said.why, /not connected to slack/);
});

test("slack asking to reconnect drops the socket so the next tick opens a new one", async () => {
  const it = stage();
  await it.bridge.tick();
  FakeSocket.last.open();
  const first = FakeSocket.last;
  await it.bridge.take(JSON.stringify({ type: "disconnect", reason: "refresh_requested" }));
  assert.equal(it.bridge.state().running, false);
  await it.bridge.tick();
  assert.notEqual(FakeSocket.last, first);
});

test("a socket whose other end went quiet is pinged, and one that never answers is replaced", async () => {
  let clock = 1000;
  const it = stage({ now: () => clock });
  await it.bridge.tick();
  FakeSocket.last.open();
  const first = FakeSocket.last;

  clock += PING_EVERY + 1;
  assert.equal((await it.bridge.tick()).running, true);
  assert.equal(first.pings, 1);

  clock += PONG_WAIT + 1;
  await it.bridge.tick();
  assert.equal(first.terminated, true);
  assert.notEqual(FakeSocket.last, first);
});

test("a socket that answers the ping stays", async () => {
  let clock = 1000;
  const it = stage({ now: () => clock });
  await it.bridge.tick();
  FakeSocket.last.open();
  const first = FakeSocket.last;

  clock += PING_EVERY + 1;
  await it.bridge.tick();
  first.pong();
  clock += PONG_WAIT + 1;
  assert.equal((await it.bridge.tick()).running, true);
  assert.equal(FakeSocket.last, first);
  assert.equal(first.terminated, undefined);
});

test("a mention dropped into a running thread hands the chat the thread's link, and the bridge reads none of it", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ thread_ts: "0.1" })));

  const mission = it.opened[0].prompt;
  assert.ok(mission.startsWith("sobe o relatório"));
  assert.match(mission, /The thread is at https:\/\/acme\.slack\.com\/archives\/C024/);
  assert.match(mission, /get_thread_from_link/);
  assert.ok(!it.calls.some((one) => one.method === "conversations.replies"));
});

test("files on a message are named to the chat and never downloaded by the bridge", async () => {
  const it = stage();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ text: `<@${BOT}>`, files: [{ id: "F0CLIP001", name: "tela.mov", mimetype: "video/quicktime" }] })));
  assert.match(it.opened[0].prompt, /attached to this message: tela\.mov/);

  await it.bridge.take(envelope({ type: "message", subtype: "file_share", user: JONAS, text: `<@${BOT}>`, ts: "2.2", thread_ts: "1.1", channel: "C024", files: [{ id: "F0PRINT01", name: "print.png" }] }));
  assert.match(it.relayed[0].text, /attached to this message: print\.png/);
  const asked = new Set(it.calls.map((one) => one.method));
  assert.ok([...asked].every((method) => /^[a-z]+\.[a-zA-Z.]+$/.test(method) && !method.startsWith("files.")), [...asked].join(", "));
});

const team = (over = {}) => stage({ people: [], announce: false, membersOnly: true, dmContinues: true, opens: (mission) => ({ name: `chat-${mission.thread}`, where: "cloud" }), ...over });

test("on the agent's computer anyone on the team calls it, and a guest or another workspace is turned away", async () => {
  const it = team({ users: {
    UGUEST: { name: "guest", team_id: "T1", is_restricted: true, profile: { display_name: "Convidada" } },
    UOUT: { name: "out", team_id: "T2", profile: { display_name: "De fora" } },
    UANA: { name: "ana", team_id: "T1", profile: { display_name: "Ana" } }
  } });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ user: "UGUEST", ts: "1.1" })));
  await it.bridge.take(envelope(mention({ user: "UOUT", ts: "1.2" })));
  assert.equal(it.opened.length, 0);
  assert.deepEqual(it.said.map((one) => one.text), [ONLY_THE_TEAM, ONLY_THE_TEAM]);

  await it.bridge.take(envelope(mention({ user: "UANA", ts: "1.3" })));
  assert.equal(it.opened.length, 1);
  assert.deepEqual([it.opened[0].channel, it.opened[0].thread, it.opened[0].direct], ["C024", "1.3", false]);
  assert.match(it.opened[0].prompt, /Ana \(Slack ID UANA\)/);
  assert.equal(it.said.length, 2, "no opening note on the agent's computer, the eyes are enough");
  assert.ok(it.calls.some((one) => one.method === "reactions.add" && one.body.timestamp === "1.3"));
});

test("a new message in the same direct message carries on the last chat there, and its answer goes under the new message", async () => {
  const it = team();
  await it.bridge.tick();
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "olha o deploy", ts: "5.1", channel: "D01", channel_type: "im" }));
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "e o CI?", ts: "5.2", channel: "D01", channel_type: "im" }));
  assert.equal(it.opened.length, 1);
  assert.deepEqual(it.relayed.map((one) => one.seat), ["chat-5.1"]);
  assert.match(it.relayed[0].text, /in the thread https:/);

  const sent = await it.bridge.replyFromSeat("chat-5.1", "CI verde");
  assert.deepEqual([sent.channel, sent.thread], ["D01", "5.2"]);
  assert.equal(it.said.at(-1).thread_ts, "5.2");
});

test("with no list of people, a machine's own bot still turns away guests and other workspaces", async () => {
  const it = stage({ people: [], users: { UGUEST: { name: "guest", team_id: "T1", is_ultra_restricted: true, profile: { display_name: "Convidada" } } } });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ user: "UGUEST" })));
  assert.equal(it.opened.length, 0);
  assert.deepEqual(it.said.map((one) => one.text), [ONLY_THE_TEAM]);
  await it.bridge.take(envelope(mention({ ts: "1.5" })));
  assert.equal(it.opened.length, 1);
});

test("on someone's own machine every direct message still opens its own chat", async () => {
  const it = stage({ opens: (mission) => ({ name: `chat-${mission.thread}`, where: "local" }) });
  await it.bridge.tick();
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "um", ts: "6.1", channel: "D01", channel_type: "im" }));
  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "dois", ts: "6.2", channel: "D01", channel_type: "im" }));
  assert.equal(it.opened.length, 2);
});

test("a chat posts in another thread as the bot, the answers there come back to it, and its own thread stays its default", async () => {
  const it = team();
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ user: JONAS, ts: "7.1" })));
  const posted = await it.bridge.replyFromSeat("chat-7.1", "**corrigi** o alerta", { to: "https://acme.slack.com/archives/C0ALERTS/p1765741234123456", where: "cloud" });
  assert.deepEqual([posted.ok, posted.channel, posted.thread], [true, "C0ALERTS", "1765741234.123456"]);
  assert.deepEqual([it.said.at(-1).channel, it.said.at(-1).thread_ts, it.said.at(-1).text], ["C0ALERTS", "1765741234.123456", "*corrigi* o alerta"]);

  await it.bridge.take(envelope(mention({ user: JONAS, ts: "7.9", thread_ts: "1765741234.123456", channel: "C0ALERTS" })));
  assert.equal(it.opened.length, 1);
  assert.equal(it.relayed.at(-1).seat, "chat-7.1");

  const home = await it.bridge.replyFromSeat("chat-7.1", "feito");
  assert.deepEqual([home.channel, home.thread], ["C024", "7.1"]);
});

test("a chat with no thread of its own writes to a person directly, and their answer in that conversation comes back to it", async () => {
  const it = team();
  await it.bridge.tick();
  assert.match((await it.bridge.replyFromSeat("hive-agent", "oi")).error, /pass to with the thread's link/);
  const sent = await it.bridge.replyFromSeat("hive-agent", "posso rodar a migration?", { to: JONAS, where: "cloud" });
  assert.deepEqual([sent.channel, sent.thread], ["D77", "9.9"]);
  assert.equal(it.said.at(-1).channel, JONAS);
  assert.equal(it.said.at(-1).thread_ts, undefined);

  await it.bridge.take(envelope({ type: "message", user: JONAS, text: "pode", ts: "9.10", channel: "D77", channel_type: "im" }));
  assert.equal(it.opened.length, 0);
  assert.deepEqual([it.relayed[0].seat, it.relayed[0].text.split("\n")[1]], ["hive-agent", "pode"]);
  assert.equal((await it.bridge.replyFromSeat("hive-agent", "rodando")).thread, "9.10");
  assert.match((await it.bridge.replyFromSeat("hive-agent", "x", { to: "#geral" })).error, /neither a link/);
});

test("a mention still gets the eyes at once and counts as picked up", async () => {
  const picks = [];
  const it = stage({ people: [], picked: (one) => picks.push(one), opens: () => ({ name: "chat-a", where: "cloud" }) });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ ts: "8.1" })));
  assert.deepEqual(it.calls.filter((one) => one.method === "reactions.add").map((one) => one.body.name), ["eyes"]);
  assert.deepEqual(picks.map((one) => [one.ts, one.seat]), [["8.1", "chat-a"]]);
});

test("opening the app's home tab is passed on, and other tabs are not", async () => {
  const opened = [];
  const it = stage({ homeOpened: (user) => opened.push(user) });
  await it.bridge.tick();
  await it.bridge.take(envelope({ type: "app_home_opened", user: JONAS, tab: "home" }));
  await it.bridge.take(envelope({ type: "app_home_opened", user: JONAS, tab: "messages" }));
  assert.deepEqual(opened, [JONAS]);
});

test("a chat reacts with the emoji it picks, on the message it answers, never the same one twice in a row", async () => {
  const it = stage({ people: [], eyes: false, announce: false, opens: (mission) => ({ name: `chat-${mission.thread}`, where: "cloud" }) });
  await it.bridge.tick();
  await it.bridge.take(envelope(mention({ ts: "8.1", text: `<@${BOT}> valeu pelo deploy!` })));
  assert.equal(it.calls.filter((one) => one.method === "reactions.add").length, 0, "no eyes when the chat picks its own reactions");

  const quiet = await it.bridge.replyFromSeat("chat-8.1", "", { react: ":pray:" });
  assert.deepEqual([quiet.ok, quiet.reacted], [true, "pray"]);
  assert.deepEqual(it.said, [], "a reaction alone writes nothing");

  const again = await it.bridge.replyFromSeat("chat-8.1", "", { react: "pray" });
  assert.match(again.error, /used :pray: on your last reaction too/);

  const both = await it.bridge.replyFromSeat("chat-8.1", "subiu, pode testar", { react: "partyparrot" });
  assert.deepEqual([both.ok, both.reacted, it.said.length], [true, "partyparrot", 1]);

  const linked = await it.bridge.replyFromSeat("chat-8.1", "", { react: "grimacing", to: "https://acme.slack.com/archives/C0ALERT/p1765741299000001?thread_ts=1765741234.123456" });
  assert.equal(linked.reacted, "grimacing");

  const bad = await it.bridge.replyFromSeat("chat-8.1", "segue", { react: "not an emoji!" });
  assert.equal(bad.ok, true);
  assert.match(bad.reactionError, /one emoji name/);

  const reactions = it.calls.filter((one) => one.method === "reactions.add").map((one) => [one.body.channel, one.body.timestamp, one.body.name]);
  assert.deepEqual(reactions, [["C024", "8.1", "pray"], ["C024", "8.1", "partyparrot"], ["C0ALERT", "1765741299.000001", "grimacing"]]);
  assert.match((await it.bridge.replyFromSeat("nobody", "", { react: "tada" })).error, /no message to react to/);
  const twice = await Promise.all([it.bridge.replyFromSeat("chat-8.1", "", { react: "fire" }), it.bridge.replyFromSeat("chat-8.1", "", { react: "fire" })]);
  assert.deepEqual(twice.map((one) => !!one.ok).sort(), [false, true], "two chats racing with the same emoji: only one goes");
});
