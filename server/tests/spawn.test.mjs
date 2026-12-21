import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openSeat, hiveDoor } from "../peer/peer.mjs";

async function hive({ structured = false } = {}) {
  const base = await mkdtemp(join(tmpdir(), "hive-spawn-"));
  await mkdir(join(base, "sessions"), { recursive: true });
  await writeFile(join(base, "sessions", "seat.json"), JSON.stringify({ session_id: "s1", cwd: "/w/hub" }));
  if (structured) {
    await mkdir(join(base, "events"), { recursive: true });
    await writeFile(join(base, "events", "seat.ndjson"), "");
  }
  return base;
}

async function fakeApp(base, answer = { ok: true, id: "n3", name: "crm-midia" }) {
  const seen = [];
  const app = createServer((req, res) => {
    let body = "";
    req.on("data", (piece) => { body += piece; });
    req.on("end", () => {
      seen.push({ path: req.url, body: body ? JSON.parse(body) : null });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((up) => app.listen({ path: hiveDoor(base) }, up));
  return { seen, close: () => new Promise((done) => app.close(done)) };
}

const envOf = (base) => ({ HIVE_SEAT: "seat", HIVE_STATE_DIR: base });

test("a mission opens a seat, and the hive is told where", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const born = await openSeat({ mission: "descobre por que o áudio do CRM fica mudo", env: envOf(base) });
  assert.equal(born.name, "crm-midia");
  assert.equal(born.where, "local");
  assert.deepEqual(app.seen.map((c) => c.path), ["/api/spawn"]);
  assert.equal(app.seen[0].body.prompt, "descobre por que o áudio do CRM fica mudo");
  assert.equal(app.seen[0].body.where, "local");
});

test("the seat carries the name and the title the caller chose", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({
    mission: "descobre por que o áudio do CRM fica mudo",
    name: "crm-audio-mudo",
    title: "  áudio   mudo no   CRM  ",
    env: envOf(base)
  });
  const body = app.seen[0].body;
  assert.equal(body.name, "crm-audio-mudo");
  assert.equal(body.title, "áudio mudo no CRM", "the title is one tidy line, whatever came in");
});

test("a title longer than the tile is cut, not refused", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "algo", title: "t".repeat(200), env: envOf(base) });
  assert.equal(app.seen[0].body.title.length, 60);
});

test("no title is no title, not an empty line in the tile", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "algo", env: envOf(base) });
  assert.equal(app.seen[0].body.title, "");
});

test("every seat of the same request carries the same line", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  for (const name of ["crm-audio-mudo", "crm-audio-teste"]) {
    await openSeat({ mission: "olha o áudio", name, errand: "  áudio mudo   no CRM ", env: envOf(base) });
  }
  assert.deepEqual(app.seen.map((c) => c.body.errand), ["áudio mudo no CRM", "áudio mudo no CRM"]);
});

test("the chat that opened the seat is part of the birth, without being asked for", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o acervo", env: envOf(base) });
  assert.equal(app.seen[0].body.by, "seat");
});

test("a seat can be opened on another chat program, with the login the person picked", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o frontend", agent: "codex", account: "rafael", where: "local", env: envOf(base) });
  assert.equal(app.seen[0].body.agent, "codex");
  assert.equal(app.seen[0].body.account, "rafael");
});

test("the account stays behind when the seat runs on the server, because the server picks its own", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o acervo", agent: "codex", account: "rafael", where: "cloud", env: envOf(base) });
  assert.equal(app.seen[0].body.agent, "codex");
  assert.equal("account" in app.seen[0].body, false);
});

test("a seat can be told how hard to think, and the hive is told the level", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "revisa o PR", agent: "codex", model: "gpt-6-luna", effort: " High ", env: envOf(base) });
  assert.equal(app.seen[0].body.effort, "high");
  assert.equal(app.seen[0].body.model, "gpt-6-luna");
});

test("no effort is no effort: the seat keeps its provider's default", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "revisa o PR", agent: "codex", env: envOf(base) });
  assert.equal("effort" in app.seen[0].body, false);
});

test("an effort that is not one word is refused before the hive sees it", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const said = await openSeat({ mission: "revisa o PR", effort: "high; rm -rf ~", env: envOf(base) });
  assert.match(said.error, /one word/);
  assert.equal(app.seen.length, 0);
});

test("a chat program the hive does not talk to opens nothing, and says which ones it does", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const said = await openSeat({ mission: "olha isso", agent: "gpt", env: envOf(base) });
  assert.match(said.error, /claude/);
  assert.equal(app.seen.length, 0);
});

test("a seat with no mission is not opened at all", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  for (const mission of ["", "   ", undefined]) {
    const born = await openSeat({ mission, env: envOf(base) });
    assert.match(born.error, /mission/);
  }
  assert.equal(app.seen.length, 0, "nothing should reach the hive");
});

test("a name that is not a seat name is refused before the hive sees it", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const born = await openSeat({ mission: "olha o PED-42", name: "Não Vale/Isso", env: envOf(base) });
  assert.match(born.error, /lowercase/);
  assert.equal(app.seen.length, 0);
});

test("where only accepts the two places there are", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "roda o load test", where: "cloud", env: envOf(base) });
  await openSeat({ mission: "roda o load test", where: "marte", env: envOf(base) });
  assert.deepEqual(app.seen.map((c) => c.body.where), ["cloud", "local"]);
});

test("a hive that refuses says why, and no seat is claimed", async (t) => {
  const base = await hive();
  const app = await fakeApp(base, { error: "write the mission or give it a name" });
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const born = await openSeat({ mission: "algo", env: envOf(base) });
  assert.match(born.error, /write the mission/);
  assert.equal(born.name, undefined);
});

test("without a hive on this machine, nothing is opened", async () => {
  const base = await hive();
  const born = await openSeat({ mission: "algo", env: envOf(base) });
  assert.match(born.error, /no hive answering/);
  await rm(base, { recursive: true, force: true });
});

test("a native chat opens a native chat", async (t) => {
  const base = await hive({ structured: true });
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o acervo", env: envOf(base) });
  assert.equal(app.seen[0].body.structured, true);
});

test("a terminal chat opens a terminal chat", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o acervo", env: envOf(base) });
  assert.equal(app.seen[0].body.structured, false);
});

test("with no chat to take after, the seat opens the way the person opens one by hand", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o acervo", env: { HIVE_STATE_DIR: base } });
  assert.equal(app.seen[0].body.structured, true);
});

async function hiveOn(agent) {
  const base = await hive({ structured: true });
  await writeFile(join(base, "sessions", "seat.json"), JSON.stringify({ session_id: "s1", cwd: "/w/hub", agent }));
  return base;
}

const agyModels = [
  { value: "gemini-4-neon", label: "Gemini 4 Neon" },
  { value: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
  { value: "gemini-pro-orchestrator-neon", label: "Gemini Pro Orchestrator Neon" }
];

test("a chat on another program that names no program opens its child on the same one", async (t) => {
  const base = await hiveOn("antigravity");
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "desenha o menu", env: envOf(base), catalog: async () => agyModels });
  assert.equal(app.seen[0].body.agent, "antigravity", "the child would open on Claude and the router would pick a Claude model for it");
});

test("a Claude chat that names no program still leaves the program to the hive", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "olha o acervo", env: envOf(base) });
  assert.equal(app.seen[0].body.agent, undefined);
});

test("a short model name that matches one model of the program becomes that model", async (t) => {
  const base = await hiveOn("antigravity");
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const asked = [];

  await openSeat({ mission: "desenha o menu", model: "Hydrogen", env: envOf(base), catalog: async (agent, cwd) => { asked.push({ agent, cwd }); return agyModels; } });
  assert.equal(app.seen[0].body.model, "gemini-4-hydrogen");
  assert.deepEqual(asked, [{ agent: "antigravity", cwd: "/w/hub" }]);
});

test("a model the program does not run is refused with the list, and nothing opens", async (t) => {
  const base = await hiveOn("antigravity");
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const born = await openSeat({ mission: "desenha o menu", model: "sonnet", env: envOf(base), catalog: async () => agyModels });
  assert.match(born.error, /antigravity has no model called "sonnet"/);
  assert.match(born.error, /gemini-4-neon, gemini-4-hydrogen, gemini-pro-orchestrator-neon/);
  assert.equal(app.seen.length, 0);
});

test("when the models cannot be read, the model goes through as written", async (t) => {
  const base = await hiveOn("antigravity");
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  await openSeat({ mission: "desenha o menu", model: "gemini-4-hydrogen", env: envOf(base), catalog: async () => { throw new Error("agy is not signed in"); } });
  assert.equal(app.seen[0].body.model, "gemini-4-hydrogen");
});

test("Claude models and seats on the server are not looked up", async (t) => {
  const base = await hiveOn("antigravity");
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  let looked = 0;
  const catalog = async () => { looked++; return agyModels; };

  await openSeat({ mission: "olha o acervo", agent: "claude", model: "sonnet", env: envOf(base), catalog });
  await openSeat({ mission: "olha o acervo", where: "cloud", model: "hydrogen", env: envOf(base), catalog });
  assert.equal(looked, 0);
  assert.equal(app.seen[0].body.model, "sonnet");
  assert.equal(app.seen[1].body.model, "hydrogen");
});

test("a short name that matches more than one model is refused with the ones it matches", async (t) => {
  const base = await hiveOn("antigravity");
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });

  const born = await openSeat({ mission: "desenha o menu", model: "neon", env: envOf(base), catalog: async () => agyModels });
  assert.match(born.error, /"neon" matches more than one antigravity model — name one of: gemini-4-neon, gemini-pro-orchestrator-neon/);
  assert.equal(app.seen.length, 0);
});
