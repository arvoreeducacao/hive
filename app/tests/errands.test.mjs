import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { byErrand, errandOf, errandsFile, forgetOldKin, goneKin, keepErrands, noteErrand, readErrands, withErrands } from "../lib/errands.mjs";
import { freeNameAmong, slug } from "../lib/naming.mjs";
import { missionForSlack } from "../../server/slack/slack-note.mjs";

const home = () => mkdtemp(join(tmpdir(), "hive-errands-"));

test("a seat remembers which errand of yours it belongs to", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "crm-audio-mudo", errand: "áudio mudo no CRM", asked: "descobre por que o áudio do CRM fica mudo em produção", at: 5 });
  const all = readErrands(dir);
  assert.equal(all["crm-audio-mudo"].errand, "áudio mudo no CRM");
  assert.match(all["crm-audio-mudo"].asked, /^descobre por que/);
  assert.equal(all["crm-audio-mudo"].at, 5);
  await rm(dir, { recursive: true, force: true });
});

test("a seat opened from slack keeps the words of who asked, without the note written for the agent", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "seat", errand: "slack · #support", asked: missionForSlack({ text: "the report is empty", channelName: "support", person: "Marina" }) });
  assert.equal(readErrands(dir)["seat"].asked, "the report is empty");
  await rm(dir, { recursive: true, force: true });
});

test("the errand line is one tidy line, cut to fit the card", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "seat", errand: "  áudio   mudo\n  no CRM  " });
  assert.equal(readErrands(dir)["seat"].errand, "áudio mudo no CRM");
  noteErrand(dir, { seat: "seat", errand: "e".repeat(200) });
  assert.equal(readErrands(dir)["seat"].errand.length, 60);
  await rm(dir, { recursive: true, force: true });
});

test("no seat or no line is not an errand", async () => {
  const dir = await home();
  assert.match(noteErrand(dir, { seat: "", errand: "algo" }).error, /seat/);
  assert.match(noteErrand(dir, { seat: "SEAT/1", errand: "algo" }).error, /seat/);
  assert.match(noteErrand(dir, { seat: "seat", errand: "   " }).error, /line/);
  assert.deepEqual(readErrands(dir), {});
  await rm(dir, { recursive: true, force: true });
});

test("a seat opened by another chat is written down even with no request line", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "reader-capas", by: "chat-abre-chat", at: 7 });
  const all = readErrands(dir);
  assert.equal(all["reader-capas"].by, "chat-abre-chat");
  assert.equal(all["reader-capas"].errand, "");
  await rm(dir, { recursive: true, force: true });
});

test("who opened it rides to the fleet row, and a seat nobody opened has no by", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "reader-capas", errand: "acervo do reader", by: "chat-abre-chat" });
  noteErrand(dir, { seat: "chat-abre-chat", errand: "acervo do reader" });
  const rows = withErrands([{ name: "reader-capas" }, { name: "chat-abre-chat" }], readErrands(dir));
  assert.equal(rows[0].by, "chat-abre-chat");
  assert.equal("by" in rows[1], false);
  await rm(dir, { recursive: true, force: true });
});

test("the parent's request is what a child inherits when the caller wrote none", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "chat-abre-chat", errand: "acervo do reader" });
  assert.equal(errandOf(readErrands(dir), "chat-abre-chat"), "acervo do reader");
  assert.equal(errandOf(readErrands(dir), "no-such-seat"), "");
  await rm(dir, { recursive: true, force: true });
});

test("a chat cannot say it opened itself, and the opener is a seat name", async () => {
  const dir = await home();
  assert.match(noteErrand(dir, { seat: "reader-capas", by: "reader-capas" }).error, /another seat/);
  assert.match(noteErrand(dir, { seat: "reader-capas", by: "NOT/A/NAME" }).error, /another seat/);
  assert.deepEqual(readErrands(dir), {});
  await rm(dir, { recursive: true, force: true });
});

test("a chat whose name ran past forty letters still owns the chats it opens", async () => {
  const dir = await home();
  const base = slug("users example hive shots mission missing piece of the plan");
  const opener = freeNameAmong(base, new Set([base]));
  assert.ok(opener.length > 40);
  assert.equal(noteErrand(dir, { seat: "crm-my-day", errand: "redesign my day", by: opener }).error, undefined);
  assert.equal(noteErrand(dir, { seat: opener, errand: "redesign my day" }).error, undefined);
  const rows = withErrands([{ name: "crm-my-day" }, { name: opener }], readErrands(dir));
  assert.equal(rows[0].by, opener);
  assert.equal(rows[1].errand, "redesign my day");
  await rm(dir, { recursive: true, force: true });
});

test("a chat that closed stays visible while the chat that opened it is alive", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "chat-abre-chat", errand: "acervo" });
  noteErrand(dir, { seat: "reader-capas", errand: "acervo", by: "chat-abre-chat" });
  noteErrand(dir, { seat: "reader-onix", errand: "acervo", by: "chat-abre-chat" });
  const all = readErrands(dir);
  all["reader-capas"].endedAt = 1000;
  all["reader-capas"].prs = ["https://github.com/acme/hive/pull/833"];

  const kin = goneKin(all, [{ name: "chat-abre-chat" }, { name: "reader-onix" }]);
  assert.deepEqual(kin.map((one) => one.name), ["reader-capas"]);
  assert.equal(kin[0].by, "chat-abre-chat");
  assert.equal(kin[0].prs.length, 1);

  assert.deepEqual(goneKin(all, [{ name: "reader-onix" }]), []);
  await rm(dir, { recursive: true, force: true });
});

test("a name that is born again does not inherit the kin of the one that died", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "olha-o-acervo", errand: "acervo" });
  noteErrand(dir, { seat: "capas", errand: "acervo", by: "olha-o-acervo" });
  const all = readErrands(dir);
  all["capas"].endedAt = 1000;
  await writeFile(errandsFile(dir), JSON.stringify(all));

  forgetOldKin(dir, "olha-o-acervo");
  assert.deepEqual(Object.keys(readErrands(dir)).sort(), ["olha-o-acervo"]);
  assert.deepEqual(goneKin(readErrands(dir), [{ name: "olha-o-acervo" }]), []);
  await rm(dir, { recursive: true, force: true });
});

test("a chat that is still running keeps its line when the name it hangs from is reused", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "pai", errand: "acervo" });
  noteErrand(dir, { seat: "vivo", errand: "acervo", by: "pai" });
  forgetOldKin(dir, "pai");
  assert.deepEqual(Object.keys(readErrands(dir)).sort(), ["pai", "vivo"]);
  await rm(dir, { recursive: true, force: true });
});

test("a chat nobody opened leaves no ghost behind", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "sozinho", errand: "acervo" });
  const all = readErrands(dir);
  all["sozinho"].endedAt = 1000;
  assert.deepEqual(goneKin(all, [{ name: "outro" }]), []);
  await rm(dir, { recursive: true, force: true });
});

test("a file that is not an errand index reads as empty instead of throwing", async () => {
  const dir = await home();
  await writeFile(errandsFile(dir), "not json at all");
  assert.deepEqual(readErrands(dir), {});
  await writeFile(errandsFile(dir), JSON.stringify(["a", "b"]));
  assert.deepEqual(readErrands(dir), {});
  await rm(dir, { recursive: true, force: true });
});

const alive = (...names) => names.map((name) => ({ name, prs: [] }));

test("a seat that closed does not take the request with it — it is stamped, not deleted", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "ped-42", errand: "PED-42" });
  noteErrand(dir, { seat: "crm-audio", errand: "áudio mudo" });
  const left = keepErrands(dir, alive("crm-audio"), { now: 1000 });
  assert.equal(left.dropped, 0);
  assert.deepEqual(Object.keys(left.errands).sort(), ["crm-audio", "ped-42"], "the closed request was forgotten");
  assert.equal(left.errands["ped-42"].endedAt, 1000, "the closed one is not stamped with when it ended");
  assert.equal(left.errands["crm-audio"].endedAt, 0, "a living seat was stamped as closed");
  await rm(dir, { recursive: true, force: true });
});

test("the request keeps the PR its seat had, so what came back survives the chat closing", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "ped-42", errand: "PED-42" });
  keepErrands(dir, [{ name: "ped-42", prs: ["https://github.com/a/b/pull/812"] }], { now: 500, prsOf: (n) => (n === "ped-42" ? ["https://github.com/a/b/pull/812"] : []) });
  const gone = keepErrands(dir, [], { now: 900 });
  assert.deepEqual(gone.errands["ped-42"].prs, ["https://github.com/a/b/pull/812"]);
  assert.equal(gone.errands["ped-42"].endedAt, 900);
  await rm(dir, { recursive: true, force: true });
});

test("a request closed two weeks ago is let go, so the file does not grow forever", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "velho", errand: "coisa de agosto" });
  keepErrands(dir, [], { now: 1000 });
  const later = keepErrands(dir, [], { now: 1000 + 15 * 24 * 60 * 60 * 1000 });
  assert.equal(later.dropped, 1);
  assert.deepEqual(Object.keys(later.errands), []);
  await rm(dir, { recursive: true, force: true });
});

test("nothing to stamp and nothing to drop is not a write", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "ped-42", errand: "PED-42" });
  keepErrands(dir, alive("ped-42"), { now: 10 });
  const again = keepErrands(dir, alive("ped-42"), { now: 20 });
  assert.equal(again.dropped, 0);
  assert.equal(again.errands["ped-42"].endedAt, 0);
  await rm(dir, { recursive: true, force: true });
});

test("the fleet carries the errand on each seat, and leaves the others alone", () => {
  const seats = [{ name: "ped-42" }, { name: "solto" }];
  const carried = withErrands(seats, { "ped-42": { errand: "PED-42", asked: "toca o PED-42" } });
  assert.equal(carried[0].errand, "PED-42");
  assert.equal(carried[0].asked, "toca o PED-42");
  assert.equal(carried[1].errand, undefined);
});

test("fifteen seats become four errands, and what has no errand stays loose", () => {
  const seats = [
    { name: "a", errand: "áudio mudo no CRM", asked: "descobre o áudio" },
    { name: "b", errand: "áudio mudo no CRM" },
    { name: "c", errand: "PED-42" },
    { name: "d" },
    { name: "e" }
  ];
  const { errands, loose } = byErrand(seats);
  assert.equal(errands.length, 2);
  assert.deepEqual(errands.map((one) => one.seats.length), [2, 1]);
  assert.equal(errands[0].asked, "descobre o áudio", "the sentence comes from whichever seat carries it");
  assert.deepEqual(loose.map((s) => s.name), ["d", "e"]);
});

test("no seats at all is no errands, not a crash", () => {
  assert.deepEqual(byErrand(undefined), { errands: [], loose: [] });
  assert.deepEqual(withErrands(undefined, {}), []);
});

test("a seat born in a race remembers the size of the race, and a lone seat remembers nothing of the kind", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "login-1", errand: "fix the login", at: 1, race: { i: 1, of: 3 } });
  noteErrand(dir, { seat: "login-2", errand: "fix the login", at: 1, race: 3 });
  noteErrand(dir, { seat: "alone", errand: "something else", at: 1 });
  const all = readErrands(dir);
  assert.equal(all["login-1"].race, 3);
  assert.equal(all["login-2"].race, 3);
  assert.equal("race" in all["alone"], false);

  const carried = withErrands([{ name: "login-1" }, { name: "alone" }], all);
  assert.equal(carried[0].race, 3);
  assert.equal("race" in carried[1], false);

  await rm(dir, { recursive: true, force: true });
});

test("what a caller does to the errands it read stays with that caller", async () => {
  const dir = await home();
  noteErrand(dir, { seat: "seat", errand: "the request" });
  const mine = readErrands(dir);
  mine.other = { errand: "made up" };
  delete mine.seat;
  assert.deepEqual(Object.keys(readErrands(dir)), ["seat"]);
  await writeFile(errandsFile(dir), JSON.stringify({ hand: { errand: "written by hand" } }));
  assert.deepEqual(Object.keys(readErrands(dir)), ["hand"], "a file another process wrote is not seen");
  await rm(dir, { recursive: true, force: true });
});
