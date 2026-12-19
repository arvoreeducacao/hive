import { test } from "node:test";
import assert from "node:assert";
import { envWithValue, itemWithField, moveToVault, pickVault, preferredAccount, readVaultValue, vaultReasonOf, vaultSetupOf } from "../lib/hub-vault.mjs";

function fakeOp(answers) {
  const calls = [];
  const op = async (args, extra = {}) => {
    calls.push({ args, ...extra });
    const key = args.slice(0, 2).join(" ");
    const answer = typeof answers[key] === "function" ? answers[key](args, extra) : answers[key];
    return answer || { ok: false, out: "", error: `sem resposta para ${key}` };
  };
  return { op, calls };
}

test("pickVault prefere o cofre pessoal e cai no primeiro", () => {
  assert.equal(pickVault([{ name: "Shared" }, { name: "Employee" }]), "Employee");
  assert.equal(pickVault([{ name: "Private" }]), "Private");
  assert.equal(pickVault([{ name: "Time" }]), "Time");
  assert.equal(pickVault([]), "");
});

test("preferredAccount picks the work account when 1Password has several and none when it has one", () => {
  const work = { url: "acme.1password.com", email: "pessoa@acme.example" };
  const personal = { url: "my.1password.com", email: "pessoa@exemplo.com" };
  assert.equal(preferredAccount([personal, work]), "acme.1password.com");
  assert.equal(preferredAccount([work]), "");
  assert.equal(preferredAccount([personal, { url: "my.1password.eu" }]), "my.1password.com");
  assert.equal(preferredAccount(null), "");
});

test("vaultSetupOf shows the work account when the personal one comes first", { skip: !!process.env.OP_ACCOUNT }, async () => {
  const { op } = fakeOp({
    "--version": { ok: true, out: "2.43.0" },
    "account list": { ok: true, out: JSON.stringify([{ url: "my.1password.com", email: "pessoa@exemplo.com" }, { url: "acme.1password.com", email: "pessoa@acme.example" }]) },
    "vault list": { ok: true, out: JSON.stringify([{ name: "Employee" }]) }
  });
  assert.equal((await vaultSetupOf({ op })).account, "pessoa@acme.example");
});

test("itemWithField troca o campo que existe e acrescenta o novo", () => {
  const item = { id: "x", fields: [{ label: "A", type: "CONCEALED", value: "velho" }, { label: "B", type: "CONCEALED", value: "b" }] };
  assert.deepEqual(itemWithField(item, "A", "novo").fields.map((f) => [f.label, f.value]), [["B", "b"], ["A", "novo"]]);
  assert.deepEqual(itemWithField(item, "C", "c").fields.map((f) => f.label), ["A", "B", "C"]);
});

test("envWithValue troca só a linha da chave e acrescenta quando falta", () => {
  assert.equal(envWithValue("A=1\nB=2\n", "B", "op://V/hub-env/B"), "A=1\nB=op://V/hub-env/B\n");
  assert.equal(envWithValue("# c\nexport A=1", "A", "x"), "# c\nA=x");
  assert.equal(envWithValue("A=1\n", "C", "3"), "A=1\nC=3\n");
});

test("moveToVault cria o item hub-env quando ele não existe e confere a leitura", async () => {
  const { op, calls } = fakeOp({
    "vault list": { ok: true, out: JSON.stringify([{ name: "Shared" }, { name: "Employee" }]) },
    "item list": { ok: true, out: JSON.stringify([{ id: "zzz", title: "outro" }]) },
    "item create": { ok: true, out: "{}" },
    "read --no-newline": { ok: true, out: "o-segredo" }
  });
  const moved = await moveToVault({ key: "POSTHOG_API_KEY", value: "o-segredo", op });
  assert.deepEqual(moved, { ok: true, vault: "Employee", ref: "op://Employee/hub-env/POSTHOG_API_KEY" });
  const created = calls.find((c) => c.args[1] === "create");
  assert.match(created.template, /"label":"POSTHOG_API_KEY"/);
  assert.ok(calls.every((c) => !c.args.join(" ").includes("o-segredo")), "o valor nunca vai na linha de comando");
});

test("moveToVault edita o item que existe por template, sem o valor na linha de comando", async () => {
  const { op, calls } = fakeOp({
    "vault list": { ok: true, out: JSON.stringify([{ name: "Employee" }]) },
    "item list": { ok: true, out: JSON.stringify([{ id: "zzz", title: "outro" }, { id: "abc", title: "hub-env" }]) },
    "item get": { ok: true, out: JSON.stringify({ id: "abc", title: "hub-env", fields: [{ label: "OUTRA", type: "CONCEALED", value: "x" }] }) },
    "item edit": { ok: true, out: "{}" },
    "read --no-newline": { ok: true, out: "o-segredo" }
  });
  const moved = await moveToVault({ key: "SENTRY_ACCESS_TOKEN", value: "o-segredo", op });
  assert.equal(moved.ok, true);
  assert.deepEqual(calls.find((c) => c.args[1] === "get").args.slice(0, 3), ["item", "get", "abc"]);
  const edited = calls.find((c) => c.args[1] === "edit");
  assert.deepEqual(edited.args.slice(0, 3), ["item", "edit", "abc"]);
  assert.deepEqual(JSON.parse(edited.template).fields.map((f) => f.label), ["OUTRA", "SENTRY_ACCESS_TOKEN"]);
  assert.ok(calls.every((c) => !c.args.join(" ").includes("o-segredo")));
});

test("moveToVault recusa valor vazio, valor que já está no cofre e leitura que não confere", async () => {
  assert.match((await moveToVault({ key: "A", value: "" })).error, /no value/);
  assert.match((await moveToVault({ key: "A", value: "op://V/i/A" })).error, /already in 1Password/);
  const { op } = fakeOp({
    "vault list": { ok: true, out: JSON.stringify([{ name: "Employee" }]) },
    "item list": { ok: true, out: "[]" },
    "item create": { ok: true, out: "{}" },
    "read --no-newline": { ok: true, out: "outro" }
  });
  assert.match((await moveToVault({ key: "A", value: "o-segredo", op })).error, /did not match/);
});

test("moveToVault refuses and writes nothing when the vault already has more than one hub-env item", async () => {
  const { op, calls } = fakeOp({
    "vault list": { ok: true, out: JSON.stringify([{ name: "Employee" }]) },
    "item list": { ok: true, out: JSON.stringify([{ id: "a", title: "hub-env" }, { id: "b", title: "hub-env" }]) }
  });
  const moved = await moveToVault({ key: "A", value: "o-segredo", op });
  assert.equal(moved.reason, "vault-duplicate");
  assert.match(moved.error, /2 items named hub-env/);
  assert.ok(calls.every((c) => !["get", "create", "edit"].includes(c.args[1])));
});

test("moveToVault does not create a second hub-env item when 1Password fails to return the existing one", async () => {
  const { op, calls } = fakeOp({
    "vault list": { ok: true, out: JSON.stringify([{ name: "Employee" }]) },
    "item list": { ok: true, out: JSON.stringify([{ id: "a", title: "hub-env" }]) },
    "item get": { ok: false, out: "", error: "authorization prompt dismissed" }
  });
  const moved = await moveToVault({ key: "A", value: "o-segredo", op });
  assert.deepEqual(moved, { error: "authorization prompt dismissed", reason: "vault-failed" });
  assert.ok(calls.every((c) => c.args[1] !== "create"));
});

test("moveToVault explica quando o op não está instalado", async () => {
  const { op } = fakeOp({ "vault list": { ok: false, out: "", error: "ENOENT" } });
  assert.deepEqual(await moveToVault({ key: "A", value: "v", op }), { error: "the op command is not installed", reason: "no-op" });
});

test("vaultSetupOf separa sem op, sem integração e conectado", async () => {
  assert.deepEqual(await vaultSetupOf({ op: fakeOp({}).op }), { installed: false, signedIn: false, vault: "", account: "" });
  const semConta = fakeOp({ "--version": { ok: true, out: "2.42.0" }, "account list": { ok: true, out: "[]" } });
  assert.equal((await vaultSetupOf({ op: semConta.op })).integration, false);
  const ok = fakeOp({ "--version": { ok: true, out: "2.42.0" }, "account list": { ok: true, out: JSON.stringify([{ email: "pessoa@exemplo.com" }]) }, "vault list": { ok: true, out: JSON.stringify([{ name: "Employee" }]) } });
  assert.deepEqual(await vaultSetupOf({ op: ok.op }), { installed: true, integration: true, signedIn: true, account: "pessoa@exemplo.com", vault: "Employee" });
});

test("readVaultValue hands back a plain value without asking 1Password", async () => {
  const { op, calls } = fakeOp({});
  assert.deepEqual(await readVaultValue("  xoxp-plain ", { op }), { value: "xoxp-plain" });
  assert.deepEqual(await readVaultValue(undefined, { op }), { value: "" });
  assert.equal(calls.length, 0);
});

test("readVaultValue reads an op:// reference from 1Password", async () => {
  const { op, calls } = fakeOp({ "read --no-newline": { ok: true, out: "xoxp-from-vault" } });
  assert.deepEqual(await readVaultValue("op://Employee/hub-env/SLACK_USER_TOKEN", { op }), { value: "xoxp-from-vault" });
  assert.deepEqual(calls[0].args, ["read", "--no-newline", "op://Employee/hub-env/SLACK_USER_TOKEN"]);
});

test("readVaultValue takes the value the gateway already holds and never opens its own 1Password session", async () => {
  const { op, calls } = fakeOp({});
  const asked = [];
  const gateway = async (ref) => { asked.push(ref); return "xoxp-from-gateway"; };
  assert.deepEqual(await readVaultValue("op://Employee/hub-env/SLACK_USER_TOKEN", { op, gateway }), { value: "xoxp-from-gateway" });
  assert.deepEqual(asked, ["op://Employee/hub-env/SLACK_USER_TOKEN"]);
  assert.equal(calls.length, 0);
});

test("readVaultValue reports the gateway's 1Password refusal without asking 1Password a second time", async () => {
  const { op, calls } = fakeOp({});
  const gateway = async () => {
    throw Object.assign(new Error("nao consegui ler op://V/hub-env/K do 1Password: [ERROR] 2026/12/02 10:47:25 could not read secret 'op://V/hub-env/K': authorization timeout"), { status: 502 });
  };
  assert.deepEqual(await readVaultValue("op://V/hub-env/K", { op, gateway }), { value: "", error: "authorization timeout" });
  assert.equal(calls.length, 0);
});

test("readVaultValue falls back to its own op read when the gateway is down or does not know the reference", async () => {
  for (const wrong of [new TypeError("fetch failed"), Object.assign(new Error("unknown reference"), { status: 403 })]) {
    const { op, calls } = fakeOp({ "read --no-newline": { ok: true, out: "xoxp-from-op" } });
    const gateway = async () => { throw wrong; };
    assert.deepEqual(await readVaultValue("op://V/hub-env/K", { op, gateway }), { value: "xoxp-from-op" });
    assert.equal(calls.length, 1);
  }
});

test("vaultReasonOf keeps only why 1Password refused", () => {
  assert.equal(vaultReasonOf("[ERROR] 2026/12/02 11:22:13 could not read secret 'op://V/hub-env/K': error initializing client: connection reset"), "error initializing client: connection reset");
  assert.equal(vaultReasonOf("authorization prompt dismissed"), "authorization prompt dismissed");
  assert.equal(vaultReasonOf(""), "");
});

test("readVaultValue says why when 1Password cannot answer, and never hands back the reference", async () => {
  const missing = fakeOp({ "read --no-newline": { ok: false, out: "", error: "ENOENT" } });
  assert.deepEqual(await readVaultValue("op://V/hub-env/K", { op: missing.op }), { value: "", error: "the op command is not installed" });
  const locked = fakeOp({ "read --no-newline": { ok: false, out: "", error: "authorization prompt dismissed" } });
  assert.deepEqual(await readVaultValue("op://V/hub-env/K", { op: locked.op }), { value: "", error: "authorization prompt dismissed" });
});

test("readVaultValue does not open a second window while the gateway is still waiting for approval", async () => {
  const { op, calls } = fakeOp({ "read --no-newline": { ok: true, out: "xoxp-from-op" } });
  const gateway = async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };
  assert.deepEqual(await readVaultValue("op://V/hub-env/K", { op, gateway }), { value: "", error: "1Password is still waiting for approval" });
  assert.equal(calls.length, 0);
});
