import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGateway } from "../gateway/gateway.mjs";
import { createVaultStore, readVaultBatch } from "../gateway/vault-store.mjs";

const A = "op://Vault/item/A";
const B = "op://Vault/item/B";
const C = "op://Vault/item/C";

const refusalOf = (why = "authorization prompt dismissed") => Object.assign(new Error(why), { why, refused: true });

function fakeVault({ refuse = () => null, broken = [] } = {}) {
  const calls = [];
  return {
    calls,
    readOne: async (ref) => {
      calls.push(["read", ref]);
      const why = refuse(calls.length);
      if (why) throw refusalOf(why);
      if (broken.includes(ref)) throw new Error(`${ref} is broken`);
      return `value of ${ref}`;
    },
    readMany: async (refs) => {
      calls.push(["inject", ...refs]);
      const why = refuse(calls.length);
      if (why) throw refusalOf(why);
      if (refs.some((ref) => broken.includes(ref))) throw new Error("could not resolve an item");
      return new Map(refs.map((ref) => [ref, `value of ${ref}`]));
    },
  };
}

test("readVaultBatch reads every reference with one op inject and keeps multi-line values whole", async () => {
  const stored = { [A]: "line one\nline two\n", [B]: "plain" };
  const ran = [];
  let templatePath = "";
  const run = (command, args, _options, done) => {
    ran.push([command, args[0], args[1]]);
    templatePath = args[2];
    done(null, readFileSync(templatePath, "utf8").replace(/\{\{ (.+?) \}\}/g, (_, ref) => stored[ref]), "");
  };
  assert.deepEqual([...await readVaultBatch([A, B], run)], [[A, stored[A]], [B, stored[B]]]);
  assert.deepEqual(ran, [["op", "inject", "--in-file"]]);
  assert.equal(existsSync(templatePath), false);
});

test("readVaultBatch marks a dismissed window and a killed op as refusals", async () => {
  const dismissed = (_command, _args, _options, done) => done(new Error("exit 1"), "", "[ERROR] 2026/12/14 09:00:00 authorization prompt dismissed, please try again\n");
  await assert.rejects(readVaultBatch([A, B], dismissed), { refused: true });
  const killed = (_command, _args, _options, done) => done(Object.assign(new Error("Command failed"), { killed: true }), "", "");
  await assert.rejects(readVaultBatch([A, B], killed), { refused: true, why: "authorization timeout" });
  const unknownItem = (_command, _args, _options, done) => done(new Error("exit 1"), "", "[ERROR] \"x\" isn't an item in the vault\n");
  await assert.rejects(readVaultBatch([A, B], unknownItem), { refused: false });
});

test("the store asks 1Password once for every reference it was told about", async () => {
  const vault = fakeVault();
  const store = createVaultStore(vault);
  assert.deepEqual([...await store.read([A], { also: [A, B, C] })], [[A, `value of ${A}`]]);
  await store.read([B], { also: [A, B, C] });
  await store.read([C, A]);
  assert.deepEqual(vault.calls, [["inject", A, B, C]]);
});

test("reads that arrive together share one window", async () => {
  const vault = fakeVault();
  const store = createVaultStore(vault);
  await Promise.all([store.read([A], { also: [A, B] }), store.read([B], { also: [A, B] }), store.read([A, B])]);
  assert.deepEqual(vault.calls, [["inject", A, B]]);
});

test("the store never runs two op commands at the same time", async () => {
  let running = 0;
  let most = 0;
  const store = createVaultStore({ readOne: async (ref) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((done) => setTimeout(done, 5));
    running -= 1;
    return ref;
  } });
  await Promise.all([store.read([A]), store.read([B]), store.read([C])]);
  assert.equal(most, 1);
});

test("a refused batch is not retried one reference at a time", async () => {
  const vault = fakeVault({ refuse: (call) => (call === 1 ? "authorization prompt dismissed" : null) });
  const store = createVaultStore(vault);
  await assert.rejects(store.read([A], { also: [A, B] }), { message: `nao consegui ler ${A} do 1Password: authorization prompt dismissed` });
  assert.deepEqual(vault.calls, [["inject", A, B]]);
  assert.equal((await store.read([A], { also: [A, B] })).get(A), `value of ${A}`);
  assert.equal(vault.calls.length, 2);
});

test("a broken reference does not block the others", async () => {
  const vault = fakeVault({ broken: [B] });
  const store = createVaultStore(vault);
  assert.equal((await store.read([A], { also: [A, B, C] })).get(A), `value of ${A}`);
  assert.equal((await store.read([C])).get(C), `value of ${C}`);
  await assert.rejects(store.read([B]), /is broken/);
  assert.deepEqual(vault.calls, [["inject", A, B, C], ["read", A], ["read", B], ["read", C], ["read", B]]);
});

test("reading one by one stops at the first refusal", async () => {
  const vault = fakeVault({ refuse: () => "authorization timeout" });
  const store = createVaultStore({ readOne: vault.readOne });
  await assert.rejects(store.read([A, B, C]), /authorization timeout/);
  assert.deepEqual(vault.calls, [["read", A]]);
});

test("a quiet read does not open a new window after a refusal, and a loud one does", async () => {
  const vault = fakeVault({ refuse: (call) => (call === 1 ? "authorization prompt dismissed" : null) });
  const store = createVaultStore(vault);
  await assert.rejects(store.read([A], { quiet: true }), /dismissed/);
  await assert.rejects(store.read([B], { quiet: true }), /dismissed/);
  assert.equal(vault.calls.length, 1);
  await store.read([A]);
  await store.read([B], { quiet: true });
  assert.equal(vault.calls.length, 3);
});

test("a read with nobody here uses what is held and never opens a window", async () => {
  const vault = fakeVault();
  const store = createVaultStore(vault);
  await assert.rejects(store.read([A], { asks: false }), /was not opened/);
  assert.equal(vault.calls.length, 0);
  await store.read([A]);
  const opened = vault.calls.length;
  assert.equal((await store.read([A], { asks: false })).get(A), `value of ${A}`);
  assert.equal(vault.calls.length, opened);
});

test("a fresh read replaces the value, and a refused one keeps what was held", async () => {
  let answer = "old";
  const store = createVaultStore({ readOne: async () => {
    if (answer === "refused") throw refusalOf();
    return answer;
  } });
  await store.read([A]);
  answer = "new";
  assert.equal((await store.read([A])).get(A), "old");
  assert.equal((await store.read([A], { fresh: true })).get(A), "new");
  answer = "refused";
  await assert.rejects(store.read([A], { fresh: true }), /dismissed/);
  assert.equal((await store.read([A])).get(A), "new");
});

test("forget drops only the references asked, also against a read already on its way", async () => {
  const answers = [];
  const vault = createVaultStore({ readOne: (ref) => new Promise((done) => answers.push({ ref, done })) });
  const tick = () => new Promise((done) => setImmediate(done));
  const early = vault.read([A]);
  await tick();
  assert.deepEqual(vault.forget([A, B]), [A]);
  answers.shift().done("stale");
  assert.equal((await early).get(A), "stale");
  const late = vault.read([A]);
  await tick();
  answers.shift().done("current");
  assert.equal((await late).get(A), "current");
});

function startGateway(t, { dotEnv, ...options }) {
  const dir = mkdtempSync(join(tmpdir(), "vault-store-"));
  const envFile = join(dir, ".env");
  writeFileSync(envFile, dotEnv);
  const gateway = createGateway({ hub: dir, envFile, definitions: {}, manifestDir: join(dir, ".manifest"), token: "test-token", log: () => {}, ...options });
  t.after(async () => {
    await gateway.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { gateway, envFile };
}

const post = async (port, route, payload) => {
  const res = await fetch(`http://127.0.0.1:${port}${route}`, {
    method: "POST",
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return res.json();
};

test("the first read brings every reference of the hub .env, and editing the file keeps them", async (t) => {
  const vault = fakeVault();
  const { gateway, envFile } = startGateway(t, { dotEnv: `ONE=${A}\nTWO=${B}\n`, vaultRead: vault.readOne, vaultReadMany: vault.readMany });
  const { port } = await gateway.listen(0);

  assert.deepEqual((await post(port, "/vault/read", { refs: [A] })).values, { [A]: `value of ${A}` });
  assert.deepEqual((await post(port, "/vault/read", { refs: [B] })).values, { [B]: `value of ${B}` });
  appendFileSync(envFile, "PLAIN=1\n");
  await post(port, "/vault/read", { refs: [A, B] });
  assert.deepEqual(vault.calls, [["inject", A, B]]);

  appendFileSync(envFile, `THREE=${C}\n`);
  await post(port, "/vault/read", { refs: [C] });
  assert.deepEqual(vault.calls, [["inject", A, B], ["read", C]]);
});

test("reload forgets only what it is told to, and everything when it is told nothing", async (t) => {
  const vault = fakeVault();
  const { gateway } = startGateway(t, { dotEnv: `ONE=${A}\nTWO=${B}\n`, vaultRead: vault.readOne, vaultReadMany: vault.readMany });
  const { port } = await gateway.listen(0);
  await post(port, "/vault/read", { refs: [A, B] });

  await post(port, "/reload", { forget: [] });
  await post(port, "/vault/read", { refs: [A, B] });
  assert.equal(vault.calls.length, 1);

  await post(port, "/reload", { forget: [B] });
  await post(port, "/vault/read", { refs: [A, B] });
  assert.deepEqual(vault.calls.slice(1), [["read", B]]);

  await post(port, "/reload");
  await post(port, "/vault/read", { refs: [A, B] });
  assert.deepEqual(vault.calls.slice(2), [["inject", A, B]]);
});

test("a fresh /vault/read asks 1Password again for that reference only", async (t) => {
  const vault = fakeVault();
  const { gateway } = startGateway(t, { dotEnv: `ONE=${A}\nTWO=${B}\n`, vaultRead: vault.readOne, vaultReadMany: vault.readMany });
  const { port } = await gateway.listen(0);
  await post(port, "/vault/read", { refs: [A] });
  await post(port, "/vault/read", { refs: [A], fresh: true });
  assert.deepEqual(vault.calls, [["inject", A, B], ["read", A]]);
});

test("the catalog filled at start opens one window at most when the person refuses it", async (t) => {
  const vault = fakeVault({ refuse: () => "authorization prompt dismissed" });
  const server = (name) => ({ command: process.execPath, args: ["-e", ""], env: { SECRET: `\${${name}}` } });
  const { gateway } = startGateway(t, {
    dotEnv: `ONE=${A}\nTWO=${B}\n`,
    definitions: { first: server("ONE"), second: server("TWO") },
    vaultRead: vault.readOne,
    vaultReadMany: vault.readMany,
  });
  await gateway.warmMissing();
  assert.deepEqual(vault.calls, [["inject", A, B]]);
});

test("a key written twice in .env loads only the reference that counts", async (t) => {
  const vault = fakeVault();
  const { gateway } = startGateway(t, { dotEnv: `ONE=${C}\nONE=${A}\n`, vaultRead: vault.readOne, vaultReadMany: vault.readMany });
  const { port } = await gateway.listen(0);
  await post(port, "/vault/read", { refs: [A] });
  assert.deepEqual(vault.calls, [["read", A]]);
});
