import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";

const { JOIN_HOST, SEAT_HOST, PROMPT_KIND, joinLinkOf, seatLinkOf, promptLinkOf, linkOf, deliverLink } = createRequire(import.meta.url)("../main/deeplink.js");
const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const SRC = new URL("../src/app/", import.meta.url);
const app = readdirSync(SRC).filter((one) => one.endsWith(".js")).map((one) => readFileSync(new URL(one, SRC), "utf8")).join("\n");

test("every kind of link the app understands has a door on the page", () => {
  const openers = /const OPENER = \{([^}]*)\}/.exec(main);
  assert.ok(openers, "main.js lost the table that says which page function opens which link");
  for (const kind of [JOIN_HOST, SEAT_HOST]) {
    const named = new RegExp(`\\b${kind}: "(hive\\w+)"`).exec(openers[1]);
    assert.ok(named, `a ${kind} link arrives and nothing opens it`);
    assert.match(app, new RegExp(`window\\.${named[1]}\\s*=`), `${named[1]} is promised in main.js and missing from the app`);
  }
});

const KEY = `SHA256:${"a".repeat(43)}`;
const INVITE = `hive://join?at=${encodeURIComponent("https://hive-ada.hive.example")}&key=${encodeURIComponent(KEY)}&token=t1`;

test("an invite link opens the door screen with the invite in hand", () => {
  assert.deepEqual(joinLinkOf(INVITE), { link: INVITE, at: "https://hive-ada.hive.example" });
  assert.deepEqual(linkOf(INVITE), { kind: "join", asked: { link: INVITE, at: "https://hive-ada.hive.example" } });
});

test("an invite missing a piece opens nothing", () => {
  assert.equal(joinLinkOf(`hive://join?key=${encodeURIComponent(KEY)}&token=t1`), null);
  assert.equal(joinLinkOf(`hive://join?at=${encodeURIComponent("https://hive-ada.hive.example")}&token=t1`), null);
  assert.equal(joinLinkOf(`hive://join?at=${encodeURIComponent("https://hive-ada.hive.example")}&key=${encodeURIComponent(KEY)}`), null);
  assert.equal(joinLinkOf(`hive://join?at=not-a-url&key=${encodeURIComponent(KEY)}&token=t1`), null);
  assert.equal(joinLinkOf(`hive://join?at=${encodeURIComponent("file:///etc/passwd")}&key=${encodeURIComponent(KEY)}&token=t1`), null);
  assert.equal(joinLinkOf(`hive://join/anything?at=${encodeURIComponent("https://hive-ada.hive.example")}&key=${encodeURIComponent(KEY)}&token=t1`), null);
  assert.equal(joinLinkOf(`hive://join?at=${encodeURIComponent("https://hive-ada.hive.example")}&key=not-a-key&token=t1`), null);
  assert.equal(joinLinkOf("hive://seat/fix-the-report"), null);
  assert.equal(joinLinkOf(`https://hive-ada.hive.example/join?key=${encodeURIComponent(KEY)}&token=t1`), null);
});

test("a link of a kind the app does not know opens nothing", () => {
  assert.equal(linkOf("hive://pedido/PED-448"), null);
  assert.equal(linkOf("hive://shelf/a-page?tab=telas&v=2"), null);
});

test("a seat link names the chat to bring forward", () => {
  assert.equal(seatLinkOf("hive://seat/fix-the-report"), "fix-the-report");
  assert.equal(seatLinkOf("hive://seat/Fix_the.report"), "Fix_the.report");
  assert.deepEqual(linkOf("hive://seat/fix-the-report"), { kind: "seat", asked: "fix-the-report" });
});

test("a seat link that is not a seat name opens nothing", () => {
  assert.equal(seatLinkOf("hive://seat/"), null);
  assert.equal(seatLinkOf("hive://seat/.."), null);
  assert.equal(seatLinkOf("hive://seat/a/b"), null);
  assert.equal(seatLinkOf("hive://seat/a%22%29%3Balert(1)"), null);
  assert.equal(seatLinkOf(`hive://seat/${"a".repeat(81)}`), null);
  assert.equal(seatLinkOf("hive://pedido/PED-448"), null);
});

function pageThatWakesUp(after) {
  let asked = 0;
  return {
    offer: async () => { asked += 1; return asked > after; },
    tries: () => asked
  };
}

test("a link waits for the page to wake up, then is taken once", async () => {
  const page = pageThatWakesUp(3);
  const taken = await deliverLink({ asked: { seat: "fix-the-report" }, offer: page.offer, again: (retry) => retry() });
  assert.equal(taken, true);
  assert.equal(page.tries(), 4);
});

test("a page that never wakes up stops being asked", async () => {
  const page = pageThatWakesUp(Infinity);
  const taken = await deliverLink({ asked: { seat: "fix-the-report" }, offer: page.offer, again: (retry) => retry(), max: 5 });
  assert.equal(taken, false);
  assert.equal(page.tries(), 6);
});

test("a window that throws is a page not ready, not a lost link", async () => {
  let asked = 0;
  const offer = async () => { asked += 1; if (asked < 3) throw new Error("no window yet"); return true; };
  const taken = await deliverLink({ asked: { seat: "fix-the-report" }, offer, again: (retry) => retry() });
  assert.equal(taken, true);
  assert.equal(asked, 3);
});

test("a prompt link goes to the page whole, so the page reads and cleans it; a plain chat link is still a chat link", () => {
  const raw = "hive://new?prompt=review%20the%20queue&repo=o/r";
  assert.deepEqual(linkOf(raw), { kind: PROMPT_KIND, asked: { link: raw } });
  assert.deepEqual(promptLinkOf("hive://seat/fix-login?prompt=x"), { link: "hive://seat/fix-login?prompt=x" });
  assert.deepEqual(linkOf("hive://seat/fix-login"), { kind: SEAT_HOST, asked: "fix-login" });
  assert.equal(promptLinkOf("hive://new/extra?prompt=x"), null);
  assert.equal(promptLinkOf("hive://seat/a%20b?prompt=x"), null);
  assert.equal(promptLinkOf("https://example.com/new?prompt=x"), null);
});

test("the window hands a prompt link to the page's own opener", () => {
  assert.match(main, /prompt: "hiveOpenPromptLink"/);
  assert.match(app, /window\.hiveOpenPromptLink = /);
});
