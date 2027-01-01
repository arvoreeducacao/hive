import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";

import { createBroker, guestMay } from "../server.mjs";
import { attachStream, createBrokerClient } from "../client.mjs";
import { newIdentity } from "../identity.mjs";

const junk = [];
const scratch = () => { const d = mkdtempSync(join(tmpdir(), "hive-team-memory-door-")); junk.push(d); return d; };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const raw = (name, body = `Corpo de ${name}.`) => `---\nname: ${name}\ndescription: "sobre ${name}"\nmetadata:\n  type: project\n---\n\n${body}\n`;

async function stand(name) {
  const home = scratch();
  const probe = createBroker({ home, name, launch: () => { throw new Error("no driver in this test"); } });
  await new Promise((done) => probe.http.listen(0, "127.0.0.1", done));
  const port = probe.http.address().port;
  probe.http.close();
  probe.sessions.stop();
  const url = `http://127.0.0.1:${port}`;
  const broker = createBroker({ home, name, publicUrl: url, launch: () => { throw new Error("no driver in this test"); } });
  await new Promise((done) => broker.http.listen(port, "127.0.0.1", done));
  return { home, url, broker };
}

async function paired(held, kind, name) {
  const code = held.broker.roster.open({ kind }).code;
  const me = newIdentity(name);
  const done = await fetch(`${held.url}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, key: me.publicSsh, name }) });
  assert.equal((await done.json()).paired, true);
  return { me, client: createBrokerClient({ url: held.url, identity: me, audience: held.broker.identity.fingerprint }) };
}

const asServer = (from, to) => createBrokerClient({ url: to.url, identity: from.broker.identity, audience: to.broker.identity.fingerprint });

async function until(check, what) {
  for (let round = 0; round < 100; round += 1) {
    if (await check()) return;
    await wait(30);
  }
  assert.fail(what);
}

let ana;
let bia;
let caio;
let anaMac;
let biaMac;

before(async () => {
  ana = await stand("ana");
  bia = await stand("bia");
  caio = await stand("caio");
  anaMac = await paired(ana, "mac", "ana mac");
  biaMac = await paired(bia, "mac", "bia mac");
  const caioMac = await paired(caio, "mac", "caio mac");
  const toBia = await anaMac.client.post("/api/invites", {});
  assert.equal((await biaMac.client.post("/api/join", { link: toBia.body.link })).ok, true);
  const toCaio = await biaMac.client.post("/api/invites", {});
  assert.equal((await caioMac.client.post("/api/join", { link: toCaio.body.link })).ok, true);
});

after(() => {
  for (const one of [ana, bia, caio]) {
    one?.broker?.peers?.stop?.();
    one?.broker?.sessions?.stop();
    one?.broker?.http?.close();
  }
  for (const d of junk) rmSync(d, { recursive: true, force: true });
});

test("a paired server only trades entries: it reads and sends the log, and never writes the memory as an owner", async () => {
  assert.equal(guestMay("GET", "/api/peer-team-memory"), true);
  assert.equal(guestMay("POST", "/api/peer-team-memory"), true);
  assert.equal(guestMay("DELETE", "/api/peer-team-memory"), false);
  for (const path of ["/api/team-memory", "/api/team-memory/history"]) assert.equal(guestMay("GET", path), false, path);
  for (const leaf of ["put", "delete", "undo", "import", "forget-author"]) assert.equal(guestMay("POST", `/api/team-memory/${leaf}`), false, leaf);

  const them = asServer(bia, ana);
  assert.equal((await them.post("/api/team-memory/put", { file: "x.md", raw: raw("x"), title: "x", audit: { verdict: "ok", reason: "" } })).status, 403);
  assert.equal((await them.get("/api/team-memory")).status, 403);
  assert.equal((await them.get("/api/peer-team-memory?heads=%7B%7D")).ok, true);
  assert.equal((await anaMac.client.get("/api/peer-team-memory?heads=%7B%7D")).status, 403, "a mac of the owner is not a paired server");
});

test("a memory sent by the owner is signed, pushed to the paired server, written for its seats, and the owners hear of it", async () => {
  const heard = [];
  const stream = attachStream({ open: () => new WebSocket(biaMac.client.streamUrl()), onEnvelope: (envelope) => heard.push(envelope) });
  try {
    await until(() => stream.up, "the owner's stream never came up");
    const sent = await anaMac.client.post("/api/team-memory/put", { file: "deploy.md", raw: raw("deploy"), title: "Deploy", hook: "preview", section: "Infra", audit: { verdict: "ok", reason: "" }, fresh: true });
    assert.equal(sent.ok, true, sent.error);
    assert.equal(sent.body.entry.author, ana.broker.identity.fingerprint);
    assert.equal((await anaMac.client.post("/api/team-memory/put", { file: "deploy.md", raw: raw("deploy"), title: "Deploy", audit: { verdict: "ok", reason: "" }, fresh: true })).status, 409);

    await until(async () => (await biaMac.client.get("/api/team-memory")).body?.files?.some((one) => one.file === "deploy.md"), "the entry never reached the paired server");
    const state = (await biaMac.client.get("/api/team-memory")).body;
    assert.equal(state.index, "## Infra\n- [Deploy](deploy.md) — preview\n");
    await until(() => existsSync(join(bia.home, "team-memory", "MEMORY.md")), "the paired server never wrote the memory for its seats");
    assert.equal(readFileSync(join(bia.home, "team-memory", "deploy.md"), "utf8"), raw("deploy"));
    await until(() => heard.some((one) => one.kind === "team-memory"), "the owner's devices were not told the memory changed");

    const history = (await biaMac.client.get("/api/team-memory/history")).body.history;
    assert.equal(history[0].authorName, "ana");
    assert.equal(history[0].via, ana.broker.identity.fingerprint);
  } finally {
    stream.stop();
  }
});

test("a teammate edits, deletes and undoes directly, and refused content answers with what the rules found", async () => {
  const put = await biaMac.client.post("/api/team-memory/put", { file: "crm.md", raw: raw("crm"), title: "CRM", audit: { verdict: "held", reason: "fala de uma pessoa" } });
  assert.equal(put.ok, true, put.error);
  const blocked = await biaMac.client.post("/api/team-memory/put", { file: "crm.md", raw: raw("crm", `AKIA${"A".repeat(16)}`), title: "CRM", audit: { verdict: "ok", reason: "" } });
  assert.equal(blocked.status, 422);
  assert.equal(blocked.body.problems[0].kind, "secret");
  const gone = await biaMac.client.post("/api/team-memory/delete", { file: "crm.md" });
  assert.equal(gone.ok, true, gone.error);
  const back = await biaMac.client.post("/api/team-memory/undo", { id: gone.body.entry.id });
  assert.equal(back.ok, true, back.error);
  assert.ok((await biaMac.client.get("/api/team-memory")).body.files.some((one) => one.file === "crm.md"));
  assert.equal((await biaMac.client.post("/api/team-memory/delete", { file: "nunca.md" })).status, 404);
});

test("a server catches up through its peer, including what a third server wrote, and keeps who relayed it", async () => {
  await until(async () => (await anaMac.client.get("/api/team-memory")).body?.files?.length >= 1, "ana lost her own memory");
  assert.equal(await caio.broker.teamMemoryRelay.pullAll() >= 1, true);
  const files = caio.broker.teamMemory.state().files;
  assert.ok(files.some((one) => one.file === "deploy.md" && one.authorName === "ana"), "the entry ana wrote never came through bia");
  const row = caio.broker.teamMemory.history().find((one) => one.file === "deploy.md");
  assert.equal(row.via, bia.broker.identity.fingerprint);
});

test("the import route takes the old folder once and answers with what it brought", async () => {
  const folder = { "srp.md": raw("srp"), "ruim.md": "sem frontmatter" };
  const first = await anaMac.client.post("/api/team-memory/import", { files: folder, index: "## Banco\n- [SRP](srp.md) — vínculo\n" });
  assert.equal(first.ok, true, first.error);
  assert.equal(first.body.imported, 1);
  assert.equal(first.body.entries, undefined, "the answer does not carry the whole log back");
  assert.deepEqual(first.body.skipped.map((one) => one.file), ["ruim.md"]);
  const again = await anaMac.client.post("/api/team-memory/import", { files: folder, index: "" });
  assert.equal(again.body.imported, 0);
});
