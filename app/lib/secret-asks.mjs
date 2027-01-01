import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { codeSize } from "./secret-code.mjs";

export const SECRET_TTL_MS = 24 * 60 * 60 * 1000;
export const SECRET_WAIT_MAX_MS = 30 * 60 * 1000;
export const SECRET_LABEL_MAX = 80;
export const SECRET_WHY_MAX = 400;
export const SECRET_VALUE_MAX = 16384;
export const SECRET_URL_MAX = 2048;
export const FILL_FIELDS_MAX = 8;
export const FILL_NAME_MAX = 40;
const SEAT_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

const oneLine = (text, max) => String(text || "").replace(/\s+/g, " ").trim().slice(0, max);

export function secretUrlOf(text) {
  const typed = String(text || "").trim();
  if (!typed || typed.length > SECRET_URL_MAX) return "";
  try {
    const url = new URL(typed);
    return (url.protocol === "https:" || url.protocol === "http:") && url.host ? url.href : "";
  } catch {
    return "";
  }
}

export function createSecretAsks({ dir, keep = null, fill = null, now = () => Date.now(), token = () => randomBytes(12).toString("hex") }) {
  const asks = new Map();

  function ensureDir() {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
  }

  function open({ seat, label, why = "", url = "", code = 0, envKey = "", place = null }) {
    if (!SEAT_NAME.test(String(seat || ""))) return { error: "a secret is asked by a seat of this hive" };
    const said = oneLine(label, SECRET_LABEL_MAX);
    if (!said) return { error: "say what secret you need, in a few words" };
    const link = secretUrlOf(url);
    if (String(url || "").trim() && !link) return { error: "the page of a secret is an http(s) address" };
    const key = String(envKey || "").trim();
    if (key && !ENV_KEY.test(key)) return { error: "an .env key is letters, numbers and _, and does not start with a number" };
    if (key.startsWith("HIVE_")) return { error: "a HIVE_ key belongs to the hive — it is not asked through a card" };
    if (key && !keep) return { error: "this hive cannot write the hub .env — ask without env_key and use the file" };
    const id = token();
    asks.set(id, { id, seat, label: said, why: oneLine(why, SECRET_WHY_MAX), url: link, code: key ? 0 : codeSize(code), envKey: key, replaces: !!(key && place?.replaces), vault: !!(key && place?.vault), state: "pending", at: now(), path: "", kept: "", reloaded: false, busy: false });
    return { ask: view(asks.get(id)) };
  }

  function openFill({ seat, why = "", page, mark, item = "", account = "", fields }) {
    if (!SEAT_NAME.test(String(seat || ""))) return { error: "a secret is asked by a seat of this hive" };
    if (!fill) return { error: "this hive cannot fill a page" };
    const id = token();
    asks.set(id, {
      id, seat, label: oneLine(item || fields.map((one) => one.name).join(", "), SECRET_LABEL_MAX), why: oneLine(why, SECRET_WHY_MAX), url: "", envKey: "", state: "pending", at: now(), path: "", kept: "", busy: false,
      fill: { page: String(page || ""), mark, item: oneLine(item, SECRET_LABEL_MAX), account: oneLine(account, SECRET_LABEL_MAX), fields, choices: [], filled: [], note: "" }
    });
    return { ask: view(asks.get(id)) };
  }

  async function answerFill(ask, { values, pick }) {
    const { fields, item, account, choices } = ask.fill;
    const pasted = Array.isArray(values) ? values.map((one) => String(one ?? "")) : null;
    if (pasted && (pasted.length !== fields.length || pasted.some((one) => !one.trim()))) return { error: "an empty field fills nothing" };
    if (pasted?.some((one) => one.length > SECRET_VALUE_MAX)) return { error: "this secret is too long" };
    if (!pasted && !item) return { error: "paste the values to fill" };
    const picked = choices[Number.isInteger(pick) ? pick : -1] || null;
    if (!pasted && choices.length && !picked) return { error: "choose one of the items" };
    ask.busy = true;
    try {
      const found = pasted ? { values: fill.shape(fields, pasted) } : await fill.read({ query: item, account, fields, picked });
      if (found.error) return { error: found.error };
      if (ask.state !== "pending") return { error: `this request is already ${ask.state}` };
      if (found.choices) {
        ask.fill.choices = found.choices;
        return { ask: view(ask) };
      }
      const done = await fill.type({ seat: ask.seat, mark: ask.fill.mark, fields, values: found.values });
      ask.fill.filled = done.filled || [];
      ask.fill.note = done.error || "";
      ask.state = done.error ? "failed" : "filled";
      ask.doneAt = now();
      return done.error ? { error: done.error } : { ask: view(ask) };
    } catch (wrong) {
      return { error: String(wrong?.message || wrong) };
    } finally {
      ask.busy = false;
    }
  }

  async function answer({ id, value, vault, values, pick }) {
    const ask = asks.get(String(id || ""));
    if (!ask) return { error: "this request is gone" };
    if (ask.state !== "pending") return { error: `this request is already ${ask.state}` };
    if (ask.busy) return { error: "this request is being saved" };
    if (ask.fill) return answerFill(ask, { values, pick });
    const secret = ask.envKey ? String(value ?? "").trim() : String(value ?? "");
    if (!secret) return { error: "an empty secret saves nothing" };
    if (secret.length > SECRET_VALUE_MAX) return { error: "this secret is too long" };
    if (ask.envKey) return keepInHub(ask, secret, vault === undefined ? ask.vault : !!vault);
    ensureDir();
    const path = join(dir, `${ask.seat}-${ask.id}`);
    writeFileSync(path, secret, { mode: 0o600, flag: "wx" });
    chmodSync(path, 0o600);
    ask.state = "saved";
    ask.path = path;
    ask.doneAt = now();
    return { ask: view(ask) };
  }

  async function keepInHub(ask, secret, vault) {
    if (/[\r\n]/.test(secret)) return { error: "a value for the .env is a single line" };
    ask.busy = true;
    const kept = await Promise.resolve(keep({ key: ask.envKey, value: secret, vault })).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
    ask.busy = false;
    if (!kept?.ok) return { error: kept?.error || "the hive could not write the hub .env" };
    if (ask.state !== "pending") return { ask: view(ask) };
    ask.state = "saved";
    ask.kept = kept.kept;
    ask.reloaded = !!kept.reloaded;
    ask.doneAt = now();
    return { ask: view(ask) };
  }

  function decline({ id }) {
    const ask = asks.get(String(id || ""));
    if (!ask) return { error: "this request is gone" };
    if (ask.state !== "pending") return { error: `this request is already ${ask.state}` };
    ask.state = "declined";
    ask.doneAt = now();
    return { ask: view(ask) };
  }

  function cancel({ id, seat }) {
    const ask = asks.get(String(id || ""));
    if (!ask || ask.seat !== seat) return { error: "this request is gone" };
    if (ask.state === "pending") {
      ask.state = "cancelled";
      ask.doneAt = now();
    }
    return { ask: view(ask) };
  }

  function status({ id, seat }) {
    const ask = asks.get(String(id || ""));
    if (!ask || (seat && ask.seat !== seat)) return { error: "this request is gone" };
    return { ask: { ...view(ask), path: ask.path, ...(ask.kept ? { kept: ask.kept, reloaded: ask.reloaded } : {}), ...(ask.fill ? { filled: ask.fill.filled, note: ask.fill.note } : {}) } };
  }

  const pending = () => [...asks.values()].filter((one) => one.state === "pending").map(view);

  function sweep() {
    const limit = now() - SECRET_TTL_MS;
    for (const [id, ask] of asks) if ((ask.doneAt || ask.at) < limit) asks.delete(id);
    if (!existsSync(dir)) return 0;
    let gone = 0;
    for (const name of readdirSync(dir)) {
      const file = join(dir, name);
      try {
        if (statSync(file).mtimeMs < limit) { rmSync(file, { force: true }); gone += 1; }
      } catch {}
    }
    return gone;
  }

  return { open, openFill, answer, decline, cancel, status, pending, sweep };
}

function view(ask) {
  return {
    id: ask.id, seat: ask.seat, label: ask.label, why: ask.why, state: ask.state, at: ask.at,
    ...(ask.url ? { url: ask.url } : {}),
    ...(ask.code ? { code: ask.code } : {}),
    ...(ask.envKey ? { envKey: ask.envKey, replaces: ask.replaces, vault: ask.vault } : {}),
    ...(ask.fill ? { fill: { page: ask.fill.page, item: ask.fill.item, fields: ask.fill.fields.map(({ name, said, host, code }) => ({ name, said, host, ...(code ? { code } : {}) })), choices: ask.fill.choices.map(({ title, hint, vault }) => ({ title, hint, vault })) } } : {})
  };
}
