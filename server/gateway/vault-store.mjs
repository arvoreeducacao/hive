import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const VAULT_TIMEOUT_MS = 120 * 1000;

const REFUSAL = /authorization (prompt dismissed|timeout|denied)|not (currently )?signed in|desktop app|is locked|session expired/i;
const UNBATCHABLE = /[{}\r\n]/;

function opFailure(error, stderr) {
  if (error.code === "ENOENT") return { why: "o op nao esta instalado", refused: true };
  if (error.killed) return { why: "authorization timeout", refused: true };
  const why = String(stderr || error.message).trim().split("\n")[0];
  return { why, refused: REFUSAL.test(why) };
}

const unreadable = (ref, why, refused) => Object.assign(new Error(`nao consegui ler ${ref} do 1Password: ${why}`), { why, refused });

function callOp(args, run) {
  return new Promise((done, fail) => {
    run("op", args, { timeout: VAULT_TIMEOUT_MS, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) fail(opFailure(error, stderr));
      else done(stdout);
    });
  });
}

export async function readVaultRef(ref, run = execFile) {
  try {
    return await callOp(["read", "--no-newline", ref], run);
  } catch ({ why, refused }) {
    throw unreadable(ref, why, refused);
  }
}

function valuesBetween(output, mark, refs) {
  const parts = output.split(mark);
  if (parts.length !== refs.length + 2) throw new Error("op inject did not answer every reference");
  return new Map(refs.map((ref, at) => {
    const prefix = `:${at}:`;
    const part = parts[at + 1];
    const value = part.slice(prefix.length);
    if (!part.startsWith(prefix) || value === `{{ ${ref} }}`) throw new Error("op inject did not resolve every reference");
    return [ref, value];
  }));
}

export async function readVaultBatch(refs, run = execFile) {
  const mark = `hive-vault-${randomBytes(12).toString("hex")}`;
  const template = `${refs.map((ref, at) => `${mark}:${at}:{{ ${ref} }}`).join("")}${mark}:end`;
  const dir = await mkdtemp(join(tmpdir(), "hive-vault-"));
  try {
    const file = join(dir, "refs.tpl");
    await writeFile(file, template, { mode: 0o600 });
    return valuesBetween(await callOp(["inject", "--in-file", file], run), mark, refs);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function createVaultStore({ readOne = readVaultRef, readMany = null, log = () => {} } = {}) {
  const values = new Map();
  const pending = new Map();
  let queue = Promise.resolve();
  let refusal = null;

  const ask = (what) => log(`${new Date().toISOString()} asking 1Password for ${what}`);

  async function readTogether(refs, results) {
    const together = refs.filter((ref) => !UNBATCHABLE.test(ref));
    if (!readMany || together.length < 2) return;
    ask(`${together.length} references in one call`);
    try {
      const got = await readMany(together);
      for (const ref of together) results.set(ref, { value: got.get(ref) });
    } catch (error) {
      const why = error.why || error.message;
      if (error.refused) {
        for (const ref of refs) results.set(ref, { error: unreadable(ref, why, true) });
        return;
      }
      log(`1Password did not read the batch (${why}); reading one reference at a time`);
    }
  }

  async function readApart(refs, results) {
    let stopped = null;
    for (const ref of refs) {
      if (results.has(ref)) continue;
      if (stopped) {
        results.set(ref, { error: unreadable(ref, stopped.why, true) });
        continue;
      }
      ask("one reference");
      try {
        results.set(ref, { value: await readOne(ref) });
      } catch (error) {
        results.set(ref, { error });
        if (error.refused) stopped = error;
      }
    }
  }

  async function readAll(refs) {
    const results = new Map();
    await readTogether(refs, results);
    await readApart(refs, results);
    const answers = [...results.values()];
    const refused = answers.find((answer) => answer.error?.refused);
    if (refused) refusal = refused.error;
    else if (answers.some((answer) => !answer.error)) refusal = null;
    return results;
  }

  function schedule(refs) {
    const job = queue.then(() => readAll(refs));
    queue = job.catch(() => {});
    for (const ref of refs) {
      const one = job.then((results) => {
        const got = results.get(ref);
        if (got.error) throw got.error;
        return got.value;
      });
      pending.set(ref, one);
      one.then(
        (value) => {
          if (pending.get(ref) !== one) return;
          values.set(ref, value);
          pending.delete(ref);
        },
        () => {
          if (pending.get(ref) === one) pending.delete(ref);
        },
      );
    }
  }

  const unknown = (ref) => !values.has(ref) && !pending.has(ref);

  async function read(wanted, { also = [], quiet = false, fresh = false, asks = true } = {}) {
    const needed = wanted.filter((ref) => (fresh ? !pending.has(ref) : unknown(ref)));
    if (needed.length) {
      if (!asks) throw new Error("1Password was not opened since the hub started, and nobody is here to open it");
      if (quiet && refusal) throw refusal;
      schedule([...new Set([...needed, ...also.filter(unknown)])]);
    }
    const got = await Promise.all(wanted.map((ref) => (!fresh && values.has(ref) ? values.get(ref) : pending.get(ref))));
    return new Map(wanted.map((ref, at) => [ref, got[at]]));
  }

  function forget(refs) {
    const targets = refs ?? [...new Set([...values.keys(), ...pending.keys()])];
    return targets.filter((ref) => [values.delete(ref), pending.delete(ref)].some(Boolean));
  }

  return { read, forget };
}
