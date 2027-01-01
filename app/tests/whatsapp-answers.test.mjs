import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWhatsappReader, sameNumber, whatsappListening, whatsappTarget } from "../lib/whatsapp-answers.mjs";

const sqlite = await import("node:sqlite").catch(() => null);
const LONG = "5511999990000@s.whatsapp.net";
const SHORT = "551199990000@s.whatsapp.net";

function store(fill) {
  const folder = mkdtempSync(join(tmpdir(), "hive-whatsapp-"));
  const db = new sqlite.DatabaseSync(join(folder, "messages.db"));
  db.exec(`
    CREATE TABLE messages (id TEXT PRIMARY KEY, jid TEXT, direction TEXT, body TEXT, media_type TEXT, push_name TEXT, timestamp INTEGER, sender_jid TEXT, deleted_at INTEGER);
    CREATE TABLE chats (jid TEXT PRIMARY KEY, push_name TEXT, name TEXT);
    CREATE TABLE contacts (jid TEXT PRIMARY KEY, push_name TEXT, lid TEXT, name TEXT);
    CREATE TABLE lid_mappings (lid TEXT PRIMARY KEY, pn TEXT);
  `);
  let id = 0;
  const wrote = (row) => db.prepare("INSERT INTO messages VALUES (?,?,?,?,?,?,?,?,?)").run(String(id += 1), row.jid, row.direction || "in", row.body || "", row.media || null, row.push || null, row.at, row.sender || null, row.deleted || null);
  fill(db, wrote);
  db.close();
  return folder;
}

test("a number is read with its country code, and a Brazilian mobile with and without the ninth digit", () => {
  assert.equal(whatsappTarget("+55 11 99999-0000"), LONG);
  assert.equal(whatsappTarget("77@lid"), "77@lid");
  assert.equal(whatsappTarget("Clara"), "");
  assert.deepEqual(sameNumber(LONG), [LONG, SHORT]);
  assert.deepEqual(sameNumber(SHORT), [SHORT, LONG]);
  assert.deepEqual(sameNumber("12025550100@s.whatsapp.net"), ["12025550100@s.whatsapp.net"]);
});

test("the answers of a number come from every address it has, with who wrote and what kind of message it was", { skip: !sqlite }, async () => {
  const folder = store((db, wrote) => {
    db.prepare("INSERT INTO lid_mappings VALUES (?,?)").run("77@lid", SHORT);
    db.prepare("INSERT INTO contacts VALUES (?,?,?,?)").run(SHORT, "clara_", "77@lid", "Clara");
    wrote({ jid: SHORT, direction: "out", body: "5 pm works?", at: 100 });
    wrote({ jid: SHORT, body: "one second", at: 110 });
    wrote({ jid: "77@lid", media: "voice_note", at: 120 });
    wrote({ jid: SHORT, media: "reaction", body: "👍", at: 130 });
    wrote({ jid: SHORT, body: "wrong chat", deleted: 1, at: 135 });
    wrote({ jid: SHORT, direction: "out", body: "thanks", at: 140 });
    wrote({ jid: "12025550100@s.whatsapp.net", body: "somebody else", at: 150 });
  });
  try {
    const reader = createWhatsappReader({ folder });
    assert.deepEqual(await reader.open(LONG), { name: "Clara", mineAt: 140 });
    const said = await reader.read(LONG, 100);
    assert.deepEqual(said.map((one) => [one.at, one.mine, one.who, one.text]), [[110, false, "Clara", "one second"], [120, false, "Clara", "(voice message)"], [140, true, "", "thanks"]]);
    assert.deepEqual(await reader.read(LONG, 140), []);
    await assert.rejects(reader.open("4915100000000@s.whatsapp.net"), /no WhatsApp conversation/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("in a group each answer says who wrote it", { skip: !sqlite }, async () => {
  const folder = store((db, wrote) => {
    db.prepare("INSERT INTO chats VALUES (?,?,?)").run("9@g.us", null, "Fair");
    db.prepare("INSERT INTO contacts VALUES (?,?,?,?)").run("88@lid", "theo", "88@lid", "Theo");
    wrote({ jid: "9@g.us", body: "approved", sender: "88@lid", at: 10 });
    wrote({ jid: "9@g.us", body: "me too", sender: "99@lid", push: "Ana", at: 20 });
  });
  try {
    const reader = createWhatsappReader({ folder });
    assert.equal((await reader.open("9@g.us")).name, "Fair");
    assert.deepEqual((await reader.read("9@g.us", 0)).map((one) => one.who), ["Theo", "Ana"]);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("a machine with no WhatsApp, or with it stopped, says so instead of waiting for nothing", async () => {
  const folder = mkdtempSync(join(tmpdir(), "hive-whatsapp-"));
  try {
    await assert.rejects(createWhatsappReader({ folder }).open(LONG), /not connected/);
    assert.equal(whatsappListening(folder), true, "an older one leaves no process number, so it is not judged");
    writeFileSync(join(folder, "daemon.json"), JSON.stringify({ pid: 4242 }));
    assert.equal(whatsappListening(folder, () => {}), true);
    assert.equal(whatsappListening(folder, () => { throw Object.assign(new Error("no"), { code: "EPERM" }); }), true);
    assert.equal(whatsappListening(folder, () => { throw Object.assign(new Error("gone"), { code: "ESRCH" }); }), false);
    writeFileSync(join(folder, "messages.db"), "");
    writeFileSync(join(folder, "daemon.json"), JSON.stringify({ pid: 2 ** 22 + 12345 }));
    await assert.rejects(createWhatsappReader({ folder }).open(LONG), /not listening/);
    rmSync(join(folder, "daemon.json"));
    await assert.rejects(createWhatsappReader({ folder, sqlite: async () => { throw new Error("no such module"); } }).open(LONG), /Node 22\.13/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
