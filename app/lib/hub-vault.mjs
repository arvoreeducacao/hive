import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const VAULT_ITEM = "hub-env";
const PERSONAL_VAULTS = ["Employee", "Private", "Personal"];
const OP_TIMEOUT_MS = 130000;
const PERSONAL_ACCOUNT_HOST = /^(https:\/\/)?my\.1password\./;

export function pickVault(vaults) {
  const names = (vaults || []).map((vault) => vault?.name).filter(Boolean);
  return PERSONAL_VAULTS.find((name) => names.includes(name)) || names[0] || "";
}

export function itemWithField(item, key, value) {
  const fields = (item.fields || []).filter((field) => field.label !== key);
  return { ...item, fields: [...fields, { label: key, type: "CONCEALED", value }] };
}

export function envWithValue(envText, key, value) {
  const lines = String(envText ?? "").split("\n");
  let found = false;
  const out = lines.map((line) => {
    const hit = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (!hit || hit[1] !== key) return line;
    found = true;
    return `${key}=${value}`;
  });
  if (found) return out.join("\n");
  const kept = out.join("\n").replace(/\n*$/, "");
  return `${kept}${kept ? "\n" : ""}${key}=${value}\n`;
}

export const vaultRefOf = (vault, key) => `op://${vault}/${VAULT_ITEM}/${key}`;

function lastLine(text) {
  return String(text || "").trim().split("\n").filter(Boolean).pop() || "";
}

export function preferredAccount(accounts) {
  const urls = (accounts || []).map((account) => account?.url).filter(Boolean);
  if (urls.length < 2) return "";
  return urls.find((url) => !PERSONAL_ACCOUNT_HOST.test(url)) || urls[0];
}

let chosenAccount = null;

function opEnv() {
  if (process.env.OP_ACCOUNT) return Promise.resolve(process.env);
  chosenAccount ||= new Promise((done) => {
    execFile("op", ["account", "list", "--format", "json"], { timeout: OP_TIMEOUT_MS, encoding: "utf8" }, (error, stdout) => {
      const account = error ? "" : preferredAccount(parsed(stdout));
      if (error) chosenAccount = null;
      done(account);
    });
  });
  return chosenAccount.then((account) => (account ? { ...process.env, OP_ACCOUNT: account } : process.env));
}

export async function runOp(args, { template } = {}) {
  const env = await opEnv();
  if (template === undefined) {
    return new Promise((done) => {
      const child = execFile("op", args, { env, timeout: OP_TIMEOUT_MS, encoding: "utf8" }, (error, stdout, stderr) => {
        done(error ? { ok: false, out: "", error: error.code === "ENOENT" ? "ENOENT" : lastLine(stderr || error.message) } : { ok: true, out: stdout, error: "" });
      });
      child.stdin.end();
    });
  }
  const dir = await mkdtemp(join(tmpdir(), "hive-op-"));
  const fifo = join(dir, "item.json");
  try {
    await new Promise((done, fail) => execFile("mkfifo", ["-m", "600", fifo], (error) => (error ? fail(error) : done())));
    const answer = new Promise((done) => {
      const child = spawn("op", [...args, `--template=${fifo}`], { env, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      let err = "";
      const timer = setTimeout(() => child.kill(), OP_TIMEOUT_MS);
      child.stdout.on("data", (chunk) => { out += chunk; });
      child.stderr.on("data", (chunk) => { err += chunk; });
      child.on("error", (error) => { clearTimeout(timer); done({ ok: false, out: "", error: error.code === "ENOENT" ? "ENOENT" : error.message }); });
      child.on("close", (code) => { clearTimeout(timer); done(code === 0 ? { ok: true, out, error: "" } : { ok: false, out: "", error: lastLine(err) }); });
    });
    const writer = createWriteStream(fifo);
    writer.on("error", () => {});
    writer.end(template);
    return await answer;
  } catch (error) {
    return { ok: false, out: "", error: error.message };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

async function hubItemOf(vault, op) {
  const listed = await op(["item", "list", "--vault", vault, "--format", "json"]);
  if (!listed.ok) return { error: listed.error, reason: "vault-failed" };
  const named = (parsed(listed.out) || []).filter((one) => one?.title === VAULT_ITEM);
  if (named.length > 1) return { error: `the ${vault} vault has ${named.length} items named ${VAULT_ITEM}: keep one and archive the others`, reason: "vault-duplicate" };
  if (!named.length) return { item: null };
  const current = await op(["item", "get", named[0].id, "--vault", vault, "--format", "json"]);
  const item = current.ok ? parsed(current.out) : null;
  return item ? { item } : { error: current.error || `1Password did not return the ${VAULT_ITEM} item`, reason: "vault-failed" };
}

const GATEWAY_VAULT_REFUSED = 502;

export function vaultReasonOf(text) {
  return String(text || "").trim().replace(/^.*\[ERROR\] \S+ \S+ /, "").replace(/^could not read secret '[^']*': /, "");
}

export async function readVaultValue(value, { op = runOp, gateway } = {}) {
  const text = String(value ?? "").trim();
  if (!text.startsWith("op://")) return { value: text };
  if (gateway) {
    try {
      return { value: await gateway(text) };
    } catch (wrong) {
      if (wrong?.status === GATEWAY_VAULT_REFUSED) return { value: "", error: vaultReasonOf(wrong.message) };
      if (wrong?.name === "TimeoutError") return { value: "", error: "1Password is still waiting for approval" };
    }
  }
  const back = await op(["read", "--no-newline", text]);
  if (back.ok) return { value: back.out };
  return { value: "", error: back.error === "ENOENT" ? "the op command is not installed" : vaultReasonOf(back.error) || "1Password did not answer" };
}

export async function moveToVault({ key, value, op = runOp }) {
  if (!value) return { error: `${key} has no value in the .env to move` };
  if (value.startsWith("op://")) return { error: `${key} is already in 1Password` };
  const listed = await op(["vault", "list", "--format", "json"]);
  if (!listed.ok) return { error: listed.error === "ENOENT" ? "the op command is not installed" : listed.error, reason: listed.error === "ENOENT" ? "no-op" : "vault-failed" };
  const vault = pickVault(parsed(listed.out));
  if (!vault) return { error: "1Password shows no vault", reason: "vault-failed" };
  const found = await hubItemOf(vault, op);
  if (found.error) return found;
  const { item } = found;
  const saved = item
    ? await op(["item", "edit", item.id, "--vault", vault, "--format", "json"], { template: JSON.stringify(itemWithField(item, key, value)) })
    : await op(["item", "create", "--vault", vault, "--format", "json"], { template: JSON.stringify(itemWithField({ title: VAULT_ITEM, category: "API_CREDENTIAL", fields: [] }, key, value)) });
  if (!saved.ok) return { error: saved.error, reason: "vault-failed" };
  const ref = vaultRefOf(vault, key);
  const back = await op(["read", "--no-newline", ref]);
  if (!back.ok || back.out !== value) return { error: "1Password saved the value, but reading it back did not match", reason: "vault-failed" };
  return { ok: true, vault, ref };
}

export async function vaultSetupOf({ op = runOp } = {}) {
  const version = await op(["--version"]);
  if (!version.ok) return { installed: false, signedIn: false, vault: "", account: "" };
  const accounts = await op(["account", "list", "--format", "json"]);
  const known = parsed(accounts.out) || [];
  const account = (known.find((one) => one?.url === (process.env.OP_ACCOUNT || preferredAccount(known))) || known[0])?.email || "";
  if (!account) return { installed: true, signedIn: false, vault: "", account: "", integration: false };
  const listed = await op(["vault", "list", "--format", "json"]);
  return { installed: true, integration: true, signedIn: listed.ok, account, vault: listed.ok ? pickVault(parsed(listed.out)) : "" };
}
