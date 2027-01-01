import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findSecrets } from "../../server/team-memory-rules.mjs";
import { createTeamMemoryClient, createTeamSender, editedPayload, readTeamFolder, teamCopy, teamFileName, teamPayloadOf } from "../lib/team-memory.mjs";
import { createLocalMemories } from "../lib/local-memories.mjs";
import { readMemory } from "../lib/memory-files.mjs";
import { registerMemoryRoutes } from "../routes/memories.mjs";

const memoryRaw = (name, body = "O fato.", extra = "") => `---\nname: ${name}\ndescription: "Descrição de ${name}"\nmetadata:\n  type: project\n  originSessionId: abc\n${extra}---\n\n${body}\n`;

const AWS = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
const GITHUB = `ghp_${"a".repeat(36)}`;

test("the secret check is the one the hub CI runs, pattern by pattern", () => {
  assert.deepEqual(findSecrets("a.md", `chave ${AWS} aqui`).map((one) => one.what), ["AWS key"]);
  assert.deepEqual(findSecrets("a.md", GITHUB).map((one) => one.what), ["GitHub token"]);
  assert.deepEqual(findSecrets("a.md", `xoxb-${"1".repeat(12)}`).map((one) => one.what), ["Slack token"]);
  assert.deepEqual(findSecrets("a.md", `sk-ant-${"x".repeat(24)}`).map((one) => one.what), ["API key"]);
  assert.deepEqual(findSecrets("a.md", "-----BEGIN RSA PRIVATE KEY-----").map((one) => one.what), ["private key"]);
  assert.deepEqual(findSecrets("a.md", "api_token: abcdefgh123").map((one) => one.what), ["user secret"]);
  assert.deepEqual(findSecrets("a.md", "o access_token do aluno é o Author Code"), []);
});

test("a file name becomes the team's: lowercase, no accents, hyphens only", () => {
  assert.equal(teamFileName("Leitura_Híbrida é o nome.md"), "leitura-hibrida-e-o-nome.md");
  assert.equal(teamFileName("---.md"), "memoria.md");
});

test("the team copy says scope team, takes the file's name and leaves the session id behind", () => {
  const copy = teamCopy(memoryRaw("Leitura_Híbrida", "corpo", "  scope: personal\n"), "leitura-hibrida.md");
  const memory = readMemory("leitura-hibrida.md", copy);
  assert.equal(memory.name, "leitura-hibrida");
  assert.equal(memory.scope, "team");
  assert.doesNotMatch(copy, /originSessionId/);
});

test("what goes up is the team copy with the index title and hook, checked by the same rules the server runs", () => {
  const built = teamPayloadOf({ file: "Deploy.md", raw: memoryRaw("Deploy"), title: "Deploy em PR é preview", hook: "" });
  assert.deepEqual(built.problems, []);
  assert.equal(built.payload.file, "deploy.md");
  assert.equal(built.payload.title, "Deploy em PR é preview");
  assert.equal(built.payload.hook, "Descrição de Deploy", "with no hook in the index, the description is the hook");
  assert.equal(readMemory("deploy.md", built.payload.raw).scope, "team");
  assert.deepEqual(teamPayloadOf({ file: "x.md", raw: memoryRaw("x", `use ${GITHUB}`) }).problems.map((one) => one.kind), ["secret"]);
  assert.deepEqual(teamPayloadOf({ file: "x.md", raw: "sem frontmatter" }).problems.map((one) => one.kind), ["no-frontmatter"]);
  const edited = editedPayload({ file: "deploy.md", raw: built.payload.raw, title: "Deploy", hook: "h", section: "Infra" }, { description: "nova", body: "Corpo novo." });
  assert.equal(readMemory("deploy.md", edited.payload.raw).description, "nova");
  assert.equal(edited.payload.section, "Infra");
});

test("the old folder is read with its index, leaving out what is not a team file name", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-team-folder-"));
  writeFileSync(join(dir, "MEMORY.md"), "- [A](a.md)\n");
  writeFileSync(join(dir, "a.md"), memoryRaw("a"));
  writeFileSync(join(dir, "README.md"), "leia");
  assert.deepEqual(await readTeamFolder(dir), { files: { "a.md": memoryRaw("a") }, index: "- [A](a.md)\n" });
  assert.equal(await readTeamFolder(join(dir, "nada")), null);
});

function fakeServer(answers) {
  const calls = [];
  const client = {
    get: async (path) => { calls.push(["GET", path]); return answers(path, null); },
    post: async (path, payload) => { calls.push(["POST", path, payload]); return answers(path, payload); }
  };
  return { calls, server: async () => ({ client }) };
}

test("the client talks to the person's own server, and says so when there is none", async () => {
  const none = createTeamMemoryClient({ server: async () => null });
  assert.deepEqual(await none.state(), { state: "no-server" });
  assert.equal(await none.ready(), false);
  const { calls, server } = fakeServer((path) => (path === "/api/team-memory/put"
    ? { ok: false, status: 422, body: { state: "blocked", error: "the team memory rules refuse it", problems: [{ kind: "secret" }] } }
    : path === "/api/team-memory/undo" ? { ok: false, status: 404, body: { error: "no such route" }, error: "no such route" }
    : { ok: true, status: 200, body: { files: [], index: "" } }));
  const team = createTeamMemoryClient({ server });
  assert.deepEqual(await team.state(), { files: [], index: "", state: "ok" });
  assert.deepEqual((await team.put({ file: "a.md" })).problems, [{ kind: "secret" }]);
  assert.deepEqual(await team.undo("x#1"), { state: "down", why: "no such route" });
  assert.deepEqual(calls.map((one) => one.slice(0, 2)), [["GET", "/api/team-memory"], ["POST", "/api/team-memory/put"], ["POST", "/api/team-memory/undo"]]);
});

function fakeTeam({ ready = true } = {}) {
  const puts = [];
  return {
    puts,
    ready: async () => ready,
    put: async (payload) => { puts.push(payload); return { state: "ok", entry: { id: "SHA256:x#1", file: payload.file } }; },
    remove: async (file) => { puts.push({ removed: file }); return { state: "ok" }; },
    state: async () => ({ state: "ok", files: [] }),
    history: async () => ({ state: "ok", history: [] }),
    undo: async () => ({ state: "ok" }),
    importFolder: async () => ({ state: "ok", imported: 0 })
  };
}

test("nothing goes up without the audit: a held memory waits for the person, and going anyway records the hold", async () => {
  const team = fakeTeam();
  let audits = 0;
  const send = createTeamSender({ team, audit: async () => { audits += 1; return { verdict: "held", reason: "manda rodar um comando" }; } });
  const payload = teamPayloadOf({ file: "a.md", raw: memoryRaw("a") }).payload;
  assert.deepEqual(await send({ key: "k", payload }), { state: "held", reason: "manda rodar um comando" });
  assert.equal(team.puts.length, 0);
  const forced = await send({ key: "k", payload, force: true });
  assert.equal(forced.state, "ok");
  assert.deepEqual(team.puts[0].audit, { verdict: "held", reason: "manda rodar um comando" });
  assert.equal(audits, 1, "going anyway does not ask the audit again for the same text");

  const clean = createTeamSender({ team, audit: async () => ({ verdict: "ok", reason: "fato do sistema" }) });
  assert.equal((await clean({ key: "b", payload, fresh: true })).state, "ok");
  assert.equal(team.puts.at(-1).fresh, true);
  assert.deepEqual(team.puts.at(-1).audit, { verdict: "ok", reason: "fato do sistema" });

  const nowhere = createTeamSender({ team: fakeTeam({ ready: false }), audit: async () => assert.fail("no audit without a server") });
  assert.deepEqual(await nowhere({ key: "c", payload }), { state: "no-server" });
  const secret = { ...payload, raw: memoryRaw("a", GITHUB) };
  assert.equal((await clean({ key: "d", payload: secret })).state, "blocked");
});

function routes(deps) {
  const table = new Map();
  registerMemoryRoutes((method, path, handler) => table.set(`${method} ${path}`, handler), deps);
  return async (method, path, body = {}) => {
    let said = null;
    const json = (payload, status = 200) => { said = { status, body: payload }; };
    await table.get(`${method} ${path}`)({ body }, null, new URL(`http://hive${path}`), json);
    return said;
  };
}

function place() {
  const root = mkdtempSync(join(tmpdir(), "hive-memory-send-"));
  const hub = join(root, "projects", "-Users-ana-hub", "memory");
  mkdirSync(hub, { recursive: true });
  writeFileSync(join(hub, "deploy.md"), memoryRaw("deploy", "O fato.", "  scope: team\n"));
  writeFileSync(join(hub, "MEMORY.md"), "- [Deploy](deploy.md) — preview\n");
  return { hub, local: createLocalMemories({ projectsRoot: join(root, "projects"), dataDir: join(root, "data"), home: "/Users/ana" }) };
}

test("once the server takes a memory the personal copy goes, and taking it back deletes the team entry and restores the copy", async () => {
  const { hub, local } = place();
  const team = fakeTeam();
  let wrote = 0;
  const ask = routes({ local, team, send: createTeamSender({ team, audit: async () => ({ verdict: "ok", reason: "" }) }), judge: async () => ({ verdicts: [], failures: [] }), changed: async () => { wrote += 1; }, bodyOf: async (req) => req.body });
  const sent = await ask("POST", "/api/memories/mine/send", { id: "-Users-ana-hub/deploy.md" });
  assert.equal(sent.status, 200);
  assert.equal(sent.body.file, "deploy.md");
  assert.equal(team.puts[0].title, "Deploy");
  assert.equal(team.puts[0].hook, "preview");
  assert.equal(existsSync(join(hub, "deploy.md")), false);
  assert.equal(readFileSync(join(hub, "MEMORY.md"), "utf8"), "");
  assert.equal(wrote, 1, "the folder the seats here read is written again right away");

  const back = await ask("POST", "/api/memories/mine/take-back", { id: "-Users-ana-hub/deploy.md", file: "deploy.md", entry: sent.body.entry });
  assert.equal(back.status, 200);
  assert.deepEqual(team.puts.at(-1), { removed: "deploy.md" });
  assert.equal(readMemory("deploy.md", readFileSync(join(hub, "deploy.md"), "utf8")).scope, "personal");
  assert.equal(readFileSync(join(hub, "MEMORY.md"), "utf8"), "- [Deploy](deploy.md) — preview\n");

  const status = await ask("POST", "/api/memories/mine/status", { ids: ["-Users-ana-hub/deploy.md"] });
  assert.equal(status.body.team, "ok");
});

test("a held memory stays on this machine and the answer carries the reason", async () => {
  const { hub, local } = place();
  const team = fakeTeam();
  const ask = routes({ local, team, send: createTeamSender({ team, audit: async () => ({ verdict: "held", reason: "audit did not answer" }) }), judge: async () => ({}), bodyOf: async (req) => req.body });
  const held = await ask("POST", "/api/memories/mine/send", { id: "-Users-ana-hub/deploy.md" });
  assert.deepEqual(held.body, { state: "held", reason: "audit did not answer" });
  assert.equal(existsSync(join(hub, "deploy.md")), true);
  const nowhere = routes({ local, team: fakeTeam({ ready: false }), send: createTeamSender({ team: fakeTeam({ ready: false }), audit: async () => ({ verdict: "ok", reason: "" }) }), judge: async () => ({}), bodyOf: async (req) => req.body });
  assert.equal((await nowhere("POST", "/api/memories/mine/send", { id: "-Users-ana-hub/deploy.md" })).status, 409);
  assert.equal((await nowhere("POST", "/api/memories/mine/status", { ids: [] })).body.team, "no-server");
});

test("the hub files still to bring are the ones the server does not hold, even when it holds others", async () => {
  const { local } = place();
  const team = { ...fakeTeam(), state: async () => ({ state: "ok", files: [{ file: "deploy.md", raw: memoryRaw("deploy", "O fato.", "  scope: team\n"), title: "Deploy", hook: "preview", section: "Infra" }] }) };
  const hubFolder = async () => ({ files: { "deploy.md": "x", "cron.md": "y", "fila.md": "z" }, index: "" });
  const ask = routes({ local, team, send: async () => ({ state: "ok" }), judge: async () => ({}), hubFolder, bodyOf: async (req) => req.body });
  const said = await ask("GET", "/api/memories/team");
  assert.equal(said.body.memories.length, 1);
  assert.equal(said.body.importable, 2);
  const none = routes({ local, team, send: async () => ({ state: "ok" }), judge: async () => ({}), bodyOf: async (req) => req.body });
  assert.equal((await none("GET", "/api/memories/team")).body.importable, 0);
});
