import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LIVE_CEILING, createSyncBroker } from "../sync/broker.mjs";
import { Device } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { fromB64, open, rawOfSsh, textOf, toB64 } from "../sync/crypto.mjs";
import { AGAIN_MS, LINGER_MS, OLD_ROOM, REFUSED_REST_MS, createLive, leadOf, liveOf, restOf } from "../sync/live.mjs";
import { CARD_LIFE_MS, CARD_RENEW_MS, SETTLING_MS, STARTING_MS, createLiveCards, takesChannels } from "../sync/live-cards.mjs";
import { createLiveService } from "../sync/live-service.mjs";
import { createRunner } from "../sync/runner.mjs";
import { fileStore } from "../sync/store.mjs";
import { newIdentity } from "../identity.mjs";

const START = "a".repeat(64);
const CARD = "b".repeat(64);
const NEXT = "c".repeat(64);
const CHANNEL = "dHN0LXNyY2gtY2hubA==";
const BOX = { epk: "e", nonce: "n", ct: "c" };

const row = (id, s, at, more = {}) => ({ id, online: true, title: `Chat ${id}`, parent: "", place: null, status: s ? { s, at } : null, ...more });

test("the card counts families, leads with the oldest question, and then with the first chat on the screen", () => {
  assert.equal(liveOf([row("a", "done", 1), row("b", null, 0)]), null);
  const busy = liveOf([row("a", "working", 5, { place: "2" }), row("b", "working", 9, { place: "0", status: { s: "working", at: 9, plan: { at: 1, of: 4 } } }), row("c", "working", 1, { place: "" })]);
  assert.deepEqual(busy, { waits: 0, works: 2, chat: { seat: "b", title: "Chat b", s: "works", at: 9, plan: { at: 1, of: 4 } } });
  const waiting = liveOf([row("a", "working", 5, { place: "0" }), row("b", "needs", 9, { place: "" }), row("c", "needs", 7)]);
  assert.deepEqual([waiting.waits, waiting.works, waiting.chat.seat, waiting.chat.s], [2, 1, "c", "waits"]);
});

test("a chat opened by another counts inside it, under the name the person knows, and a sleeping computer counts for nothing", () => {
  const family = [row("root", "done", 1, { place: "0" }), row("kid", "needs", 4, { parent: "root", place: "" }), row("other", "working", 5, { parent: "root", place: "" })];
  assert.deepEqual(liveOf(family), { waits: 1, works: 0, chat: { seat: "kid", title: "Chat root", s: "waits", at: 4 } });
  assert.equal(liveOf([row("a", "working", 1, { online: false })]), null);
  const alone = [row("lost", "working", 4, { parent: "gone" })];
  assert.equal(liveOf(alone), null);
  assert.equal(liveOf([row("lost", "needs", 4, { parent: "gone" })]).chat.seat, "lost");
  assert.equal(liveOf([row("x", "working", 1, { parent: "y" }), row("y", "working", 1, { parent: "x" })]), null);
});

test("the card names the request of the moment, what happens in it and how many others there are", () => {
  const wall = { now: "Fix the menu", done: 3, hot: 0, run: 1, queue: 2 };
  const busy = liveOf([row("a", null, 0, { status: { s: "working", at: 5, line: "Reading menu.tsx", plan: { at: 1, of: 4 }, wall } })]);
  assert.deepEqual(busy.chat, { seat: "a", title: "Fix the menu", s: "works", at: 5, plan: { at: 1, of: 4 }, line: "Reading menu.tsx", wall: { done: 3, hot: 0, run: 1, queue: 2 } });
  const helped = liveOf([row("a", null, 0, { status: { s: "done", at: 5, wall } }), row("kid", null, 0, { parent: "a", status: { s: "working", at: 7, line: "Running the tests", wall: { ...wall, now: "Another" } } })]);
  assert.deepEqual([helped.chat.seat, helped.chat.title, helped.chat.line], ["a", "Fix the menu", "Running the tests"]);
});

test("the card carries the question, with the first answers and how many are left", () => {
  const asks = (q) => liveOf([row("a", null, 0, { status: { s: "needs", at: 5, q } })]).chat;
  assert.deepEqual(asks({ id: "q1", text: "Ship it?", options: ["Yes", "No"], answerable: true }), { seat: "a", title: "Chat a", s: "waits", at: 5, q: { id: "q1", text: "Ship it?", options: ["Yes", "No"], more: 0 } });
  assert.deepEqual(asks({ id: "q1", text: "Which?", options: ["A", "B", "C"], answerable: true }).q, { id: "q1", text: "Which?", options: ["A", "B"], more: 1 });
  assert.deepEqual(asks({ id: "q1", text: "Which ones?", options: ["A", "B"], answerable: false }).q, { id: "q1", text: "Which ones?", options: [], more: 2 });
  assert.equal(asks({ id: "q1", text: "w".repeat(300), options: [], answerable: true }).q.text.length, 160);
});

test("a chat that finished keeps the name of its last request, and says when the board waits for the person", () => {
  const last = { chat: { seat: "a", title: "Fix the menu" } };
  const wall = { now: "New menu", done: 1, hot: 0, run: 0, queue: 0 };
  assert.deepEqual(restOf(last, [row("a", null, 0, { status: { s: "done", at: 5, wall } })], 9).chat, { seat: "a", title: "New menu", s: "done", at: 9, wall: { done: 1, hot: 0, run: 0, queue: 0 } });
  assert.equal(restOf(last, [row("a", null, 0, { status: { s: "done", at: 5, wall: { ...wall, asks: true } } })], 9).chat.asks, true);
  assert.deepEqual(restOf(last, [], 9).chat, { seat: "a", title: "Fix the menu", s: "done", at: 9 });
  assert.equal(restOf(null, [], 9).chat, null);
});

test("one computer speaks for all of them", () => {
  assert.equal(leadOf([{ fingerprint: "a", kind: "pod", online: true }, { fingerprint: "c", kind: "mac", online: true }, { fingerprint: "b", kind: "mac", online: false }]), "c");
  assert.equal(leadOf([{ fingerprint: "a", kind: "pod", online: true }, { fingerprint: "b", kind: "mac", online: false }]), "a");
  assert.equal(leadOf([]), "");
});

function cardsSaying(answer = () => "sent") {
  let clock = 1000;
  const sent = [];
  const cards = {};
  const live = createLiveCards({ cards, now: () => clock, deliver: async (one) => { sent.push(one); const said = answer(one); return typeof said === "string" ? { delivery: said } : said; } });
  return { live, cards, sent, pass: (ms) => { clock += ms; } };
}

test("a card starts once, keeps the last word until the phone says where it is, and then follows it", async () => {
  const { live, sent } = cardsSaying();
  await live.tell("p", { start: START });
  assert.deepEqual(live.phones(), [{ fingerprint: "p", card: false }]);
  assert.equal((await live.show("p", BOX, false)).delivery, "sent");
  assert.equal((await live.show("p", { ...BOX, ct: "second" }, false)).delivery, "waiting");
  assert.equal((await live.show("p", { ...BOX, ct: "third" }, false)).delivery, "waiting");
  await live.tell("p", { card: CARD });
  await live.show("p", { ...BOX, ct: "fourth" }, true);
  assert.deepEqual(sent.map((one) => [one.event, one.token, one.box.ct, one.loud]), [["start", START, "c", true], ["update", CARD, "third", true], ["update", CARD, "fourth", true]]);
  assert.deepEqual(live.phones(), [{ fingerprint: "p", card: true }]);
});

test("a question that comes before the phone says where its card is still wakes the phone, and one already answered does not", async () => {
  const { live, sent } = cardsSaying();
  for (const [phone, last] of [["p", true], ["q", false]]) {
    await live.tell(phone, { start: START });
    await live.show(phone, BOX, true);
    await live.show(phone, { ...BOX, ct: "question" }, true, true);
    if (!last) await live.show(phone, { ...BOX, ct: "answered" }, true);
    await live.tell(phone, { card: CARD });
    assert.equal(sent.at(-1).asks === true, last);
  }
  await live.show("p", BOX, true, true);
  assert.deepEqual([sent.at(-1).event, sent.at(-1).asks], ["update", true]);
});

test("a card the person dismissed stays away until their chats rest", async () => {
  let gone = false;
  const { live, sent } = cardsSaying(() => (gone ? "gone" : "sent"));
  await live.tell("p", { start: START, card: CARD });
  gone = true;
  assert.equal((await live.show("p", BOX, false)).delivery, "gone");
  gone = false;
  assert.equal((await live.show("p", BOX, false)).delivery, "hushed");
  await live.end("p", BOX);
  assert.equal((await live.show("p", BOX, false)).delivery, "sent");
  assert.equal(sent.at(-1).event, "start");
});

test("the phone says when its card is off the screen and when it takes no cards", async () => {
  const { live, cards, sent, pass } = cardsSaying();
  await live.tell("p", { start: START, card: "" });
  await live.show("p", BOX, false);
  await live.tell("p", { card: "" });
  assert.equal(cards.p.hushed, 0, "a card that is still on its way is not a card that was dismissed");
  await live.tell("p", { card: CARD });
  await live.tell("p", { start: START });
  assert.equal(cards.p.card.token, CARD);
  await live.tell("p", { card: "" });
  assert.equal((await live.show("p", BOX, false)).delivery, "hushed");
  await live.end("p", BOX);
  await live.show("p", BOX, false);
  pass(STARTING_MS);
  await live.tell("p", { start: "", card: "" });
  assert.deepEqual([cards.p.card, cards.p.hushed > 0, cards.p.start], [null, true, ""]);
  await live.end("p", BOX);
  assert.equal((await live.show("p", BOX, false)).delivery, "refused");
  assert.deepEqual(sent.map((one) => one.event), ["start", "start"]);
});

test("a card that left with an update of the app comes back, and one the person dismissed does not", async () => {
  const KEY = "k".repeat(43);
  let gone = false;
  const { live, sent } = cardsSaying(() => (gone ? "gone" : "sent"));
  await live.tell("p", { start: START, card: CARD });
  await live.tell("p", { start: START, card: "", key: KEY });
  assert.equal((await live.show("p", BOX, false)).delivery, "sent", "the first word of the new app takes the card down, and it is not a dismissal");
  await live.tell("p", { card: CARD, key: KEY, app: "17" });
  gone = true;
  await live.show("p", BOX, false);
  gone = false;
  assert.equal((await live.show("p", BOX, false)).delivery, "hushed");
  await live.tell("p", { card: "", key: KEY, app: "17" });
  assert.equal((await live.show("p", BOX, false)).delivery, "hushed", "opening the same app again is not an update");
  await live.tell("p", { card: "", key: KEY, app: "not a build!" });
  await live.tell("p", { start: START });
  assert.equal((await live.show("p", BOX, false)).delivery, "hushed");
  await live.tell("p", { card: "", key: KEY, app: "18" });
  assert.equal((await live.show("p", BOX, false)).delivery, "sent");
  assert.deepEqual(sent.map((one) => one.event), ["start", "update", "start"]);
});

test("a silence kept by an older server, that did not know about updates, is forgotten once", async () => {
  const sent = [];
  const cards = { p: { start: START, card: null, hushed: true, key: "k".repeat(43) }, q: { start: START, card: null, hushed: 900 } };
  const live = createLiveCards({ cards, now: () => 1000, deliver: async (one) => { sent.push(one); return { delivery: "sent" }; } });
  assert.equal((await live.show("p", BOX, false)).delivery, "sent");
  assert.equal((await live.show("q", BOX, false)).delivery, "hushed");
});

test("an ended card, an old card and a start that failed leave room for the next one", async () => {
  let answer = "sent";
  const { live, sent, cards, pass } = cardsSaying(() => answer);
  await live.tell("p", { start: START, card: CARD });
  assert.equal((await live.end("p", BOX)).delivery, "sent");
  assert.equal(cards.p.card, null);
  await live.tell("p", { card: NEXT });
  pass(CARD_LIFE_MS);
  answer = "later";
  assert.equal((await live.show("p", BOX, false)).delivery, "later");
  assert.equal(cards.p.card, null);
  answer = "gone";
  await live.show("p", BOX, false);
  assert.equal(cards.p.start, "");
  assert.deepEqual(live.phones(), []);
  assert.equal(sent.at(-1).event, "start");
  await live.tell("p", { start: "not a token" });
  assert.equal(cards.p.start, "");
});

const channelled = () => {
  let opened = 0;
  let answer = "sent";
  const it = cardsSaying((one) => (one.event === "start" && one.broadcast ? { delivery: answer, ...(answer === "sent" ? { channel: `${CHANNEL}${opened++}` } : {}) } : answer));
  return { ...it, say: (next) => { answer = next; } };
};
const steps = (sent) => sent.map((one) => [one.event, one.channel || one.token]);
const settle = () => new Promise((done) => setImmediate(done));

test("only an iPhone with iOS 18 or later follows a channel", () => {
  assert.equal(takesChannels("FieldApp/16 CFNetwork/3860.100.1 Darwin/25.0.0"), true);
  assert.equal(takesChannels("FieldApp/16 CFNetwork/1568.100.1 Darwin/24.0.0"), true);
  assert.equal(takesChannels("FieldApp/16 CFNetwork/1498.700.2 Darwin/23.6.0"), false);
  for (const other of [undefined, "", "Mozilla/5.0", "Darwin/x"]) assert.equal(takesChannels(other), false);
});

test("a card on a channel is followed at once, with nobody waiting for the phone to wake up", async () => {
  const { live, cards, sent, pass } = channelled();
  await live.tell("p", { start: START, card: "", channels: true });
  assert.equal((await live.show("p", BOX, true)).delivery, "sent");
  assert.equal(sent[0].broadcast, true);
  assert.equal((await live.show("p", { ...BOX, ct: "second" }, false)).delivery, "early", "the phone may still be joining the channel, so the computer says it again");
  pass(SETTLING_MS);
  assert.equal((await live.show("p", { ...BOX, ct: "second" }, false)).delivery, "sent");
  await live.tell("p", { start: START, channels: true });
  assert.equal(cards.p.card.channel, `${CHANNEL}0`, "a card with no token to tell is still there");
  assert.equal((await live.end("p", BOX)).delivery, "sent");
  assert.equal(cards.p.card, null);
  assert.deepEqual(steps(sent), [["start", START], ["update", `${CHANNEL}0`], ["update", `${CHANNEL}0`], ["end", `${CHANNEL}0`]]);
  await live.show("p", BOX, true);
  await settle();
  assert.deepEqual(steps(sent).slice(4), [["start", START], ["close", `${CHANNEL}0`]], "the channel of a card closes when the next one starts");
  assert.deepEqual(cards.p.spent, []);
});

test("what changed while the card was starting goes to its channel", async () => {
  const cards = {};
  const sent = [];
  let started;
  const live = createLiveCards({ cards, now: () => 1000, deliver: (one) => {
    sent.push(one);
    return one.event === "start" ? new Promise((done) => { started = () => done({ delivery: "sent", channel: CHANNEL }); }) : Promise.resolve({ delivery: "sent" });
  } });
  await live.tell("p", { start: START, channels: true });
  const showing = live.show("p", BOX, true);
  assert.equal((await live.show("p", { ...BOX, ct: "second" }, false)).delivery, "waiting");
  started();
  await showing;
  assert.deepEqual(sent.map((one) => [one.event, one.box.ct]), [["start", "c"], ["update", "second"]]);
});

test("a dismissed card on a channel stays away until the chats rest, and a channel that is lost starts another card", async () => {
  const { live, cards, sent, say, pass } = channelled();
  await live.tell("p", { start: START, channels: true });
  await live.show("p", BOX, true);
  await live.tell("p", { card: "" });
  assert.ok(cards.p.card, "a card still on its way is not a card that was dismissed");
  pass(STARTING_MS);
  await live.tell("p", { card: "" });
  assert.deepEqual([cards.p.card, cards.p.spent], [null, [`${CHANNEL}0`]]);
  assert.equal((await live.show("p", BOX, false)).delivery, "hushed");
  await live.end("p", BOX);
  await live.show("p", BOX, true);
  say("gone");
  assert.equal((await live.show("p", BOX, false)).delivery, "gone");
  say("sent");
  assert.equal((await live.show("p", BOX, false)).delivery, "sent");
  assert.equal(sent.at(-1).event, "start");
});

test("an old card lets its channel go, one that does not close is tried again, and a phone that leaves closes its own", async () => {
  let opened = 0;
  let closing = "later";
  const { live, cards, sent, pass } = cardsSaying((one) => (one.event === "start" ? { delivery: "sent", channel: `${CHANNEL}${opened++}` } : one.event === "close" ? closing : "sent"));
  const closed = () => sent.filter((one) => one.event === "close").map((one) => one.channel);
  await live.tell("p", { start: START, channels: true });
  await live.show("p", BOX, true);
  pass(CARD_LIFE_MS);
  assert.deepEqual(live.phones(), [{ fingerprint: "p", card: false }]);
  await live.show("p", BOX, true);
  await settle();
  assert.deepEqual([closed(), cards.p.spent], [[`${CHANNEL}0`], [`${CHANNEL}0`]]);
  closing = "sent";
  live.drop("p");
  await settle();
  assert.equal(cards.p, undefined);
  assert.deepEqual(closed(), [`${CHANNEL}0`, `${CHANNEL}0`, `${CHANNEL}1`]);
  live.drop("nobody");
});

test("a card leaves the screen and another takes its place before iOS ends it and leaves it there frozen", async () => {
  const { live, cards, sent, say, pass } = channelled();
  await live.tell("p", { start: START, channels: true });
  await live.show("p", BOX, true);
  pass(CARD_RENEW_MS - 1);
  await live.show("p", BOX, false);
  pass(1);
  say("later");
  assert.equal((await live.show("p", BOX, false)).delivery, "later");
  assert.equal(cards.p.card.channel, `${CHANNEL}0`, "the old card is still there, so no other one starts beside it");
  say("sent");
  assert.equal((await live.show("p", BOX, false)).delivery, "sent");
  await settle();
  assert.deepEqual(steps(sent).slice(1), [["update", `${CHANNEL}0`], ["end", `${CHANNEL}0`], ["end", `${CHANNEL}0`], ["start", START], ["close", `${CHANNEL}0`]]);
  assert.equal(cards.p.card.channel, `${CHANNEL}1`);
  const old = cardsSaying();
  await old.live.tell("p", { start: START });
  await old.live.show("p", BOX, true);
  await old.live.tell("p", { card: CARD });
  old.pass(CARD_RENEW_MS);
  await old.live.show("p", BOX, false);
  assert.deepEqual(steps(old.sent), [["start", START], ["end", CARD], ["start", START]]);
});

test("a phone with no channels, or a service that opens none, keeps the old way", async () => {
  const old = channelled();
  await old.live.tell("p", { start: START, channels: false });
  await old.live.show("p", BOX, true);
  assert.equal(old.sent[0].broadcast, false);
  assert.equal((await old.live.show("p", BOX, false)).delivery, "waiting");
  const none = cardsSaying(() => "sent");
  await none.live.tell("p", { start: START, channels: true });
  await none.live.show("p", BOX, true);
  assert.equal((await none.live.show("p", { ...BOX, ct: "second" }, false)).delivery, "waiting");
  await none.live.tell("p", { card: CARD });
  assert.deepEqual(steps(none.sent), [["start", START], ["update", CARD]]);
});

test("the service gets the card beside the notices, sealed, and a service that does not know it is left alone", async () => {
  const tokenFile = join(mkdtempSync(join(tmpdir(), "hive-live-")), "token");
  writeFileSync(tokenFile, "first\n");
  const asked = [];
  const saying = (body, status = 200) => new Response(JSON.stringify(body), { status });
  let answer = saying({ delivery: "gone" });
  const deliver = createLiveService({ noticeUrl: "http://notices.example/v1/notices", tokenFile, fetchImpl: async (url, init) => { asked.push([init.method, url, init.headers.authorization, JSON.parse(init.body)]); if (answer instanceof Error) throw answer; return answer; } });
  const one = { token: CARD, event: "update", box: BOX, loud: false };
  assert.deepEqual(await deliver(one), { delivery: "gone" });
  assert.deepEqual(asked, [["POST", "http://notices.example/v1/live", "Bearer first", one]]);
  answer = saying({ delivery: "sent", channel: CHANNEL });
  assert.deepEqual(await deliver({ token: START, event: "start", box: BOX, loud: true, broadcast: true }), { delivery: "sent", channel: CHANNEL });
  for (const channel of [undefined, 7, "a b\r\nc: d"]) {
    answer = saying({ delivery: "sent", channel });
    assert.deepEqual(await deliver(one), { delivery: "sent" });
  }
  answer = saying({ delivery: "sent" });
  assert.deepEqual(await deliver({ channel: CHANNEL, event: "close" }), { delivery: "sent" });
  assert.deepEqual(asked.at(-1), ["DELETE", "http://notices.example/v1/live", "Bearer first", { channel: CHANNEL }]);
  for (const [status, delivery] of [[404, "away"], [400, "refused"], [503, "later"]]) {
    answer = saying({}, status);
    assert.deepEqual(await deliver(one), { delivery });
  }
  answer = new Error("no road");
  assert.deepEqual(await deliver(one), { delivery: "later" });
  assert.equal(createLiveService({ tokenFile }), null);
  assert.equal(createLiveService({ noticeUrl: "http://notices.example/v1/notices" }), null);
});

test("a computer follows its chats on the phone, from the first step to the rest", async () => {
  let clock = 10 * 60 * 1000;
  const asked = [];
  let rows = [row("a", "working", clock)];
  const device = await Device.create({ name: "phone" });
  let delivery = "sent";
  const mac = {
    fingerprint: "m",
    board: async () => ({ hosts: [{ fingerprint: "m", kind: "mac", online: true }], rows }),
    call: async (method, path, payload) => {
      if (method === "GET") return { phones: [{ fingerprint: "p", card: false, agreer: toB64(device.rawAgreer) }] };
      asked.push({ ...payload, said: JSON.parse(textOf(await open(device.agreer.privateKey, device.rawAgreer, payload.box))) });
      return { delivery };
    }
  };
  const live = createLive({ device: mac, now: () => clock });
  await live.look();
  await live.look();
  assert.deepEqual(asked.map((one) => [one.event, one.loud, one.said.works, one.said.chat.title]), [["show", true, 1, "Chat a"]]);
  clock += AGAIN_MS;
  await live.look();
  assert.deepEqual([asked.length, asked[1].loud], [2, false]);
  rows = [row("a", "needs", clock)];
  await live.look();
  assert.deepEqual([asked[2].loud, asked[2].said.waits, asked[2].said.chat.s], [true, 1, "waits"]);
  rows = [row("a", "done", clock)];
  await live.look();
  assert.deepEqual(asked[3].said, { waits: 0, works: 0, chat: { seat: "a", title: "Chat a", s: "done", at: clock } });
  clock += LINGER_MS;
  await live.look();
  await live.look();
  assert.deepEqual(asked.slice(4).map((one) => one.event), ["end"]);
  rows = [row("a", "needs", clock)];
  delivery = "away";
  await live.look();
  await live.look();
  assert.equal(asked.length, 6);
  delivery = "sent";
  clock += REFUSED_REST_MS;
  await live.look();
  assert.equal(asked.length, 7);
});

test("a card that left the phone is sent again while nothing changes in the chat, and only once", async () => {
  const phone = await Device.create({ name: "phone" });
  const asked = [];
  let card = false;
  let at = 1;
  const live = createLive({ now: () => 1000, device: { fingerprint: "m", board: async () => ({ hosts: [{ fingerprint: "m", kind: "mac", online: true }], rows: [row("a", "needs", at)] }), call: async (method, path, payload) => {
    if (method === "GET") return { phones: [{ fingerprint: "p", card, agreer: toB64(phone.rawAgreer) }] };
    asked.push(payload.event);
    return { delivery: "hushed" };
  } } });
  const looks = async (times) => { for (let one = 0; one < times; one++) await live.look(); return asked.length; };
  assert.equal(await looks(2), 1);
  card = true;
  assert.equal(await looks(2), 1);
  card = false;
  assert.equal(await looks(3), 2, "the phone lost the card with an update of the app, and the question is still there");
  card = true;
  at = 2;
  assert.equal(await looks(1), 3);
  card = false;
  assert.equal(await looks(3), 4, "the card left right after something new was sent to it");
});

test("a server that takes less gets the short card, and a new question wakes the phone", async () => {
  const phone = await Device.create({ name: "phone" });
  const wall = { now: "Fix the menu", done: 3, hot: 0, run: 0, queue: 2 };
  const works = (line) => row("a", null, 0, { status: { s: "working", at: 1, line, wall } });
  const asking = (id) => row("a", null, 0, { status: { s: "needs", at: 2, wall, q: { id, text: "é".repeat(160), options: ["é".repeat(120), "ã".repeat(120)], answerable: true } } });
  const follow = (room) => {
    const asked = [];
    const held = { rows: [works("Reading")] };
    const live = createLive({ now: () => 1000, device: { fingerprint: "m", board: async () => ({ hosts: [{ fingerprint: "m", kind: "mac", online: true }], rows: held.rows }), call: async (method, path, payload) => {
      if (method === "GET") return { phones: [{ fingerprint: "p", card: true, agreer: toB64(phone.rawAgreer) }], ...(room ? { room } : {}) };
      asked.push({ ...payload, said: JSON.parse(textOf(await open(phone.agreer.privateKey, phone.rawAgreer, payload.box))) });
      return { delivery: "sent" };
    } } });
    return { asked, look: async (...rows) => { held.rows = rows; await live.look(); return asked.at(-1); } };
  };
  const now = follow(LIVE_CEILING);
  assert.equal("asks" in (await now.look(works("Reading"))), false);
  const first = await now.look(asking("q1"));
  assert.deepEqual([first.asks, first.loud, first.said.chat.q.options.length], [true, true, 2]);
  assert.ok(first.box.ct.length > OLD_ROOM && first.box.ct.length <= LIVE_CEILING);
  assert.equal((await now.look(asking("q2"))).asks, true, "another question of the same chat is news too");
  const back = await now.look(works("Writing"));
  assert.deepEqual([back.loud, "asks" in back], [true, false]);
  const quiet = await now.look(works("Testing"));
  assert.deepEqual([quiet.loud, quiet.said.chat.line], [false, "Testing"]);
  const old = follow(0);
  const short = await old.look(asking("q1"));
  assert.deepEqual(short.said, { waits: 1, works: 0, chat: { seat: "a", title: "Fix the menu", s: "waits", at: 2 } });
  assert.ok(short.box.ct.length <= OLD_ROOM);
  assert.equal("asks" in short, false, "a computer that just started does not wake the phone for a question it already knew");
});

test("a computer that is not the first one, and a hive with no card service, say nothing", async () => {
  const asked = [];
  const quiet = (hosts, call) => createLive({ device: { fingerprint: "m", board: async () => ({ hosts, rows: [row("a", "needs", 1)] }), call } });
  await quiet([{ fingerprint: "b", kind: "mac", online: true }, { fingerprint: "m", kind: "mac", online: true }], async (method) => { asked.push(method); return { phones: [{ fingerprint: "p", card: false }] }; }).look();
  assert.deepEqual(asked, ["GET"]);
  const none = quiet([], async (method) => { asked.push(method); throw Object.assign(new Error("no"), { status: 404 }); });
  await none.look();
  await none.look();
  assert.deepEqual(asked, ["GET", "GET"]);
});

test("the card goes from the computer to its own phone, and nobody on the way reads it", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-live-"));
  const base = join(root, "state");
  mkdirSync(join(base, "events"), { recursive: true });
  mkdirSync(join(base, "sessions"), { recursive: true });
  const keepBoard = (...items) => writeFileSync(join(base, "sessions", "favo.json"), JSON.stringify({ board: { on: true, items } }));
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const sent = [];
  const broker = createSyncBroker({ dataDir: join(root, "broker"), audience: pod.fingerprint, owner: "jonas", deliverLive: async (one) => { sent.push(one); return { delivery: "sent" }; }, trusted: (one) => (one === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null) });
  const fetchImpl = localFetch(broker);
  const file = join(base, "events", "favo.ndjson");
  const line = (seq, event) => `${JSON.stringify({ seq, ts: new Date(seq * 1000).toISOString(), ...event })}\n`;
  writeFileSync(file, line(1, { type: "user", subtype: "say", message: { content: "go" } }));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const runner = createRunner({ device, base, seats: async () => [{ name: "favo", title: "The favo" }], say: async () => ({ ok: true }), pollMs: 30, fleetMs: 60, liveMs: 30 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  const guest = await Device.create({ name: "guest", fetchImpl });
  const until = async (check) => {
    for (let tries = 0; tries < 300; tries += 1) {
      const found = await check();
      if (found) return found;
      await new Promise((done) => setTimeout(done, 15));
    }
    throw new Error("waited too long");
  };
  const read = async (one) => JSON.parse(textOf(await open(phone.agreer.privateKey, phone.rawAgreer, one.box)));
  try {
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    await guest.pair("http://sync/sync", (await device.openCode({ person: "maria" })).code);
    await phone.call("POST", "/live/phone", { start: START });
    await guest.call("POST", "/live/phone", { start: NEXT });
    await runner.start();
    await until(() => sent.length);
    assert.deepEqual([sent[0].event, sent[0].token], ["start", START]);
    assert.deepEqual(await read(sent[0]), { waits: 0, works: 1, chat: { seat: "favo", title: "The favo", s: "works", at: 1000, line: "Thinking…" } });
    keepBoard({ id: 1, title: "Fix the menu", words: "the menu", state: "doing", log: [{ at: 1, what: "doing" }] }, { id: 2, title: "Colours", words: "colours", state: "queued" });
    await phone.call("POST", "/live/phone", { card: CARD });
    appendFileSync(file, line(4, { type: "driver", subtype: "question", id: "q1", questions: [{ question: "Ship it today?", options: [{ label: "Yes" }, { label: "No" }] }] }));
    const asked = await until(async () => { const last = sent.at(-1); return last.event === "update" && (await read(last)).waits ? last : null; });
    assert.deepEqual([asked.token, asked.loud, asked.asks], [CARD, true, true]);
    assert.deepEqual((await read(asked)).chat, { seat: "favo", title: "Fix the menu", s: "waits", at: 4000, q: { id: "q1", text: "Ship it today?", options: ["Yes", "No"], more: 0 }, wall: { done: 0, hot: 0, run: 0, queue: 1 } });
    assert.ok(sent.every((one) => one.token !== NEXT), "a guest's phone never gets the owner's card");
    const passed = JSON.stringify(sent) + readFileSync(join(root, "broker", "state.json"), "utf8");
    assert.ok(!["The favo", "Fix the menu", "Ship it today?"].some((words) => passed.includes(words)));
    await assert.rejects(phone.call("GET", "/live"), /only a computer/);
    await assert.rejects(device.call("POST", "/live/phone", { start: START }), /its own card/);
    await assert.rejects(device.call("POST", "/live", { to: guest.fingerprint, event: "show", box: asked.box }), /no phone of that person/);
    await assert.rejects(device.call("POST", "/live", { to: phone.fingerprint, event: "show", box: { ...asked.box, ct: "a".repeat(LIVE_CEILING + 1) } }), /sealed for its phone/);
    assert.equal((await device.call("GET", "/live")).phones.length, 1);
    assert.equal(fromB64((await device.call("GET", "/live")).phones[0].agreer).length, 32);
    const cardKey = await Device.create({ name: "card key", fetchImpl });
    const before = sent.length;
    await phone.call("POST", "/live/phone", { key: "not a key" });
    assert.equal((await device.call("GET", "/live")).phones[0].agreer, toB64(phone.rawAgreer));
    await phone.call("POST", "/live/phone", { key: toB64(cardKey.rawAgreer) });
    const again = await until(() => sent.slice(before).find((one) => one.box));
    assert.equal(JSON.parse(textOf(await open(cardKey.agreer.privateKey, cardKey.rawAgreer, again.box))).waits, 1);
    await assert.rejects(read(again), "the key of the phone itself does not open a card sealed for the key of its cards");
  } finally {
    runner.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});
