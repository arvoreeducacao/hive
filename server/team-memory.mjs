import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { fingerprintOf, framed, signBytes, verifyBytes } from "./identity.mjs";
import { INDEX_LINE, MEMORY_INDEX, indexLineFor } from "./memory-files.mjs";
import { checkIndexSize, checkTeamEntry, isTeamFile } from "./team-memory-rules.mjs";

export const ENTRY_CEILING = 20_000;
export const RATE_CEILING = 200;
export const RATE_WINDOW_MS = 24 * 3600 * 1000;
export const FUTURE_SLACK_MS = 10 * 60 * 1000;
export const SINCE_ROOM = 512 * 1024;
export const HISTORY_ROOM = 200;
export const PENDING_CEILING = 2000;
export const PENDING_TOTAL_CEILING = 5000;
export const PULL_EVERY_MS = 5 * 60 * 1000;
export const PULL_ROUNDS = 20;
export const ACCEPT_CEILING = 2000;
export const SKIP_HEAD = Number.MAX_SAFE_INTEGER;
export const VERDICTS = ["ok", "held"];
export const OPS = ["put", "delete"];

const FINGERPRINT = /^SHA256:[A-Za-z0-9+/]{43}$/;
const NAME_ROOM = 40;
const REASON_ROOM = 300;
const LOGGED_ROOM = 1000;
const HEADING = /^##\s+(.+?)\s*#*\s*$/;

export const entryId = (author, seq) => `${author}#${seq}`;

export const authorFile = (author) => `${String(author).replace(/^SHA256:/, "").replace(/\//g, "_").replace(/\+/g, "-")}.jsonl`;

export const OK_AUDIT = Object.freeze({ verdict: "ok", reason: "" });
export const IMPORT_AUDIT = Object.freeze({ verdict: "ok", reason: "imported from the hub folder" });

const text = (value) => (typeof value === "string" ? value : "");

export function entryBytes(entry) {
  return framed(
    "hive-team-memory-v1",
    entry.id, entry.author, entry.authorKey, entry.authorName, entry.seq, entry.at,
    entry.op, entry.file, entry.raw, entry.section, entry.title, entry.hook,
    entry.audit?.verdict, entry.audit?.reason, entry.undoes
  );
}

export function cleanEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const audit = entry.audit && typeof entry.audit === "object" ? entry.audit : {};
  return {
    id: text(entry.id),
    author: text(entry.author),
    authorKey: text(entry.authorKey),
    authorName: text(entry.authorName),
    seq: entry.seq,
    at: entry.at,
    op: text(entry.op),
    file: text(entry.file),
    raw: text(entry.raw),
    section: text(entry.section),
    title: text(entry.title),
    hook: text(entry.hook),
    audit: { verdict: text(audit.verdict), reason: text(audit.reason) },
    undoes: text(entry.undoes),
    sig: text(entry.sig)
  };
}

export function shapeProblem(entry) {
  if (!entry) return "unreadable entry";
  if (!FINGERPRINT.test(entry.author)) return "the author is not a key fingerprint";
  if (!Number.isSafeInteger(entry.seq) || entry.seq < 1) return "the sequence number is not a positive integer";
  if (!Number.isSafeInteger(entry.at) || entry.at < 1) return "the time is not a positive integer";
  if (entry.id !== entryId(entry.author, entry.seq)) return "the id does not match the author and the sequence";
  if (fingerprintOf(entry.authorKey) !== entry.author) return "the key does not match the author";
  if (entry.authorName.length > NAME_ROOM) return "the author name is too long";
  if (!OPS.includes(entry.op)) return "unknown operation";
  if (!isTeamFile(entry.file)) return "the file name is not a team memory name";
  if (entry.op === "delete" && (entry.raw || entry.title || entry.hook || entry.section)) return "a delete carries content";
  if (!VERDICTS.includes(entry.audit.verdict) || entry.audit.reason.length > REASON_ROOM) return "the audit is unreadable";
  if (entry.undoes && entry.undoes.length > 200) return "the undone id is too long";
  if (Buffer.byteLength(JSON.stringify(entry)) > ENTRY_CEILING) return `the entry is past ${ENTRY_CEILING} bytes`;
  return "";
}

export function ruleProblems(entry) {
  if (entry.op !== "put") return [];
  return checkTeamEntry(entry);
}

export const signatureHolds = (entry) => verifyBytes(entry.authorKey, entry.sig, entryBytes(entry));

export const ordered = (a, b) => (a.at - b.at) || (a.author < b.author ? -1 : a.author > b.author ? 1 : 0) || (a.seq - b.seq);

export function readIndex(index) {
  const out = [];
  let section = "";
  for (const line of String(index ?? "").replace(/\r\n/g, "\n").split("\n")) {
    const heading = HEADING.exec(line);
    if (heading) { section = heading[1]; continue; }
    if (/^#\s/.test(line)) { section = ""; continue; }
    const found = INDEX_LINE.exec(line);
    if (found) out.push({ section, title: found[1].trim(), file: found[2], hook: (found[3] || "").trim() });
  }
  return out;
}

export function indexOf(files) {
  const groups = new Map();
  for (const one of files) {
    if (!one.title.trim()) continue;
    const held = groups.get(one.section) || [];
    held.push(indexLineFor(one));
    groups.set(one.section, held);
  }
  const out = [...(groups.get("") || [])];
  for (const [section, lines] of groups) {
    if (!section) continue;
    if (out.length) out.push("");
    out.push(`## ${section}`, ...lines);
  }
  return out.length ? `${out.join("\n")}\n` : "";
}

export function inIndexOrder(files) {
  const byCreation = [...files].sort((a, b) => (a.created - b.created) || (a.file < b.file ? -1 : 1));
  const rank = new Map([["", -1]]);
  for (const one of byCreation) if (!rank.has(one.section)) rank.set(one.section, rank.size);
  return byCreation.sort((a, b) => (rank.get(a.section) - rank.get(b.section)) || (a.created - b.created) || (a.file < b.file ? -1 : 1));
}

function writeAtomic(path, body) {
  const temporary = `${path}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temporary, body);
  renameSync(temporary, path);
}

function readOrNull(path) {
  try { return readFileSync(path, "utf8"); } catch { return null; }
}

export function materializeTeamMemory(dir, { files = [], index = "" } = {}) {
  mkdirSync(dir, { recursive: true });
  const wanted = new Map();
  for (const one of Array.isArray(files) ? files : []) {
    if (isTeamFile(one?.file) && typeof one.raw === "string") wanted.set(one.file, one.raw);
  }
  wanted.set(MEMORY_INDEX, String(index ?? ""));
  let written = 0;
  let removed = 0;
  for (const [name, body] of wanted) {
    const path = join(dir, name);
    if (readOrNull(path) === body) continue;
    writeAtomic(path, body);
    written += 1;
  }
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".md") || wanted.has(name)) continue;
    try { unlinkSync(join(dir, name)); removed += 1; } catch {}
  }
  return { written, removed };
}

export function createTeamMemory({
  dir,
  identity,
  name = () => "",
  refused = () => false,
  onChange = () => {},
  now = () => Date.now(),
  log = () => {},
  rateCeiling = RATE_CEILING,
  rateWindowMs = RATE_WINDOW_MS,
  waitingCeiling = PENDING_TOTAL_CEILING
}) {
  const logs = new Map();
  const records = new Map();
  const pending = new Map();
  const logged = new Set();
  const turnedAway = new Set();
  const forgottenFile = join(dir, "forgotten.json");
  let forgotten = new Set();
  let view = null;

  mkdirSync(dir, { recursive: true });
  load();

  function load() {
    try {
      const held = JSON.parse(readFileSync(forgottenFile, "utf8"));
      if (Array.isArray(held)) forgotten = new Set(held.filter((one) => FINGERPRINT.test(String(one))));
    } catch {}
    for (const file of readdirSync(dir).filter((one) => one.endsWith(".jsonl")).sort()) {
      const lines = String(readOrNull(join(dir, file)) || "").split("\n").filter(Boolean);
      const sound = [];
      for (const line of lines) {
        let record = null;
        try { record = JSON.parse(line); } catch {}
        const entry = cleanEntry(record?.entry);
        if (!entry || shapeProblem(entry) || authorFile(entry.author) !== file || forgotten.has(entry.author)) break;
        const log = logs.get(entry.author) || [];
        if (entry.seq !== log.length + 1) break;
        keep(entry, { via: text(record.via), receivedAt: Number(record.receivedAt) || entry.at });
        sound.push(line);
      }
      if (sound.length === lines.length) continue;
      writeAtomic(join(dir, file), sound.length ? `${sound.join("\n")}\n` : "");
      log(`team memory: ${file} had ${lines.length - sound.length} unreadable records at its end; they were cut, and the peers will send them again`);
    }
  }

  function keep(entry, { via, receivedAt }) {
    const record = { entry, via, receivedAt };
    const log = logs.get(entry.author) || [];
    log.push(record);
    logs.set(entry.author, log);
    records.set(entry.id, record);
    view = null;
    return record;
  }

  function store(entry, extra) {
    appendFileSync(join(dir, authorFile(entry.author)), `${JSON.stringify({ entry, ...extra })}\n`);
    return keep(entry, extra);
  }

  const headOf = (author) => logs.get(author)?.length || 0;

  const waitingTotal = () => [...pending.values()].reduce((sum, one) => sum + one.size, 0);

  function heads() {
    return Object.fromEntries([...logs].map(([author, log]) => [author, log.length]));
  }

  function wanted() {
    const out = heads();
    for (const author of [...forgotten, ...turnedAway]) out[author] = SKIP_HEAD;
    return out;
  }

  function lately(author) {
    const log = logs.get(author) || [];
    const since = now() - rateWindowMs;
    let count = 0;
    for (let at = log.length - 1; at >= 0 && log[at].receivedAt > since; at -= 1) count += 1;
    return count;
  }

  function say(id, why) {
    if (logged.has(`${id} ${why}`)) return;
    if (logged.size > LOGGED_ROOM) logged.clear();
    logged.add(`${id} ${why}`);
    log(`team memory: refused ${id || "an entry"} — ${why}`);
  }

  function admit(entry, via) {
    const shape = shapeProblem(entry);
    if (shape) return { refused: shape };
    if (forgotten.has(entry.author) || refused(entry.author)) {
      turnedAway.add(entry.author);
      return { refused: "that author is refused here" };
    }
    if (!signatureHolds(entry)) return { refused: "the signature does not match the entry" };
    const rules = ruleProblems(entry);
    if (rules.length) return { refused: `the team memory rules refuse it (${rules.map((one) => one.kind).join(", ")})`, problems: rules };
    const head = headOf(entry.author);
    if (entry.seq <= head) {
      const held = logs.get(entry.author)[entry.seq - 1].entry;
      return held.sig === entry.sig ? { known: true } : { refused: "another entry already holds that place in the author's log" };
    }
    if (entry.seq > head + 1) {
      const waiting = pending.get(entry.author) || new Map();
      if (waiting.size >= PENDING_CEILING || waitingTotal() >= waitingCeiling) return { refused: "too many entries are already waiting for their gaps", later: true };
      waiting.set(entry.seq, { entry, via });
      pending.set(entry.author, waiting);
      return { gap: true };
    }
    if (entry.at > now() + FUTURE_SLACK_MS) return { refused: "it is dated in the future", later: true };
    if (lately(entry.author) >= rateCeiling) return { refused: `the author is past ${rateCeiling} entries in a day`, later: true };
    store(entry, { via, receivedAt: now() });
    return { stored: true };
  }

  function drain(author) {
    const waiting = pending.get(author);
    const stored = [];
    while (waiting?.size) {
      const next = waiting.get(headOf(author) + 1);
      if (!next) break;
      waiting.delete(next.entry.seq);
      const said = admit(next.entry, next.via);
      if (!said.stored) break;
      stored.push(next.entry);
    }
    if (waiting && !waiting.size) pending.delete(author);
    return stored;
  }

  function accept(list, { via = "" } = {}) {
    const out = { accepted: [], refused: [], gaps: 0 };
    for (const one of (Array.isArray(list) ? list : []).slice(0, ACCEPT_CEILING)) {
      const entry = cleanEntry(one);
      const said = admit(entry, via);
      if (said.refused) {
        say(entry?.id, said.refused);
        out.refused.push({ id: entry?.id || "", why: said.refused });
        continue;
      }
      if (said.stored) out.accepted.push(entry, ...drain(entry.author));
    }
    out.gaps = [...pending.values()].reduce((sum, one) => sum + one.size, 0);
    if (out.accepted.length) onChange({ entries: out.accepted, via });
    return out;
  }

  function since(theirs, { room = SINCE_ROOM, share = room / 4 } = {}) {
    const asked = theirs && typeof theirs === "object" ? theirs : {};
    const entries = [];
    let used = 0;
    let more = false;
    for (const author of [...logs.keys()].sort()) {
      const from = Number.isSafeInteger(asked[author]) && asked[author] > 0 ? asked[author] : 0;
      let mine = 0;
      for (const record of logs.get(author).slice(from)) {
        const size = Buffer.byteLength(JSON.stringify(record.entry));
        if (mine && (mine + size > share || used + size > room)) { more = true; break; }
        if (used + size > room) { more = true; break; }
        entries.push(record.entry);
        used += size;
        mine += size;
      }
    }
    return { entries, more };
  }

  function merged() {
    if (view) return view;
    const all = [...records.values()].map((one) => one.entry).sort(ordered);
    const current = new Map();
    const created = new Map();
    const before = new Map();
    for (const entry of all) {
      before.set(entry.id, current.get(entry.file) || null);
      current.set(entry.file, entry);
      if (entry.op === "put" && !created.has(entry.file)) created.set(entry.file, entry.at);
    }
    view = { all, current, created, before };
    return view;
  }

  function liveFiles(over = null) {
    const { current, created } = merged();
    const live = new Map([...current].filter(([, entry]) => entry.op === "put"));
    if (over) {
      if (over.op === "put") live.set(over.file, { ...over, at: over.at ?? now() });
      else live.delete(over.file);
    }
    return inIndexOrder([...live.values()].map((entry) => ({
      file: entry.file,
      raw: entry.raw,
      section: entry.section,
      title: entry.title,
      hook: entry.hook,
      author: entry.author,
      authorName: entry.authorName,
      at: entry.at,
      id: entry.id,
      audit: entry.audit,
      created: created.get(entry.file) ?? entry.at
    })));
  }

  function state() {
    const files = liveFiles();
    return { files, index: indexOf(files), heads: heads() };
  }

  const isLive = (file) => merged().current.get(file)?.op === "put";

  function append(spec) {
    const author = identity.fingerprint;
    const latest = merged().current.get(spec.file);
    const seq = headOf(author) + 1;
    const entry = {
      id: entryId(author, seq),
      author,
      authorKey: String(identity.publicSsh || "").trim(),
      authorName: String(name() || "").slice(0, NAME_ROOM),
      seq,
      at: Math.max(now(), (spec.at || 0), latest ? latest.at + 1 : 0),
      op: spec.op,
      file: text(spec.file),
      raw: spec.op === "put" ? text(spec.raw) : "",
      section: spec.op === "put" ? text(spec.section).trim() : "",
      title: spec.op === "put" ? text(spec.title).trim() : "",
      hook: spec.op === "put" ? text(spec.hook).trim() : "",
      audit: { verdict: VERDICTS.includes(spec.audit?.verdict) ? spec.audit.verdict : "held", reason: text(spec.audit?.reason).slice(0, REASON_ROOM) },
      undoes: text(spec.undoes),
      sig: ""
    };
    entry.sig = signBytes(identity.secret, entryBytes(entry));
    const said = admit(entry, "");
    if (!said.stored) {
      const why = said.refused || "the entry did not take";
      return { state: said.problems ? "blocked" : /past \d+ entries/.test(why) ? "rate" : "bad", error: why, problems: said.problems || [] };
    }
    onChange({ entries: [entry], via: "" });
    return { state: "ok", entry };
  }

  function put({ file, raw, section = "", title = "", hook = "", audit, fresh = false, undoes = "" }) {
    const name = text(file);
    if (!isTeamFile(name)) return { state: "blocked", error: "that is not a team memory file name", problems: [{ file: name, kind: "file-name" }] };
    if (fresh && isLive(name)) return { state: "exists", error: `${name} is already in the team memory` };
    const spec = { op: "put", file: name, raw: text(raw), section: text(section).trim(), title: text(title).trim(), hook: text(hook).trim(), audit, undoes };
    const problems = [...checkTeamEntry(spec), ...checkIndexSize(indexOf(liveFiles(spec)))];
    if (problems.length) return { state: "blocked", error: "the team memory rules refuse it", problems };
    return append(spec);
  }

  function remove(file, { undoes = "" } = {}) {
    if (!isLive(text(file))) return { state: "gone", error: "no such team memory" };
    return append({ op: "delete", file, audit: OK_AUDIT, undoes });
  }

  function history(limit = HISTORY_ROOM) {
    const { all, current, before } = merged();
    const room = Math.max(1, Math.min(Number(limit) || HISTORY_ROOM, 2000));
    return all.slice(-room).reverse().map((entry) => {
      const was = before.get(entry.id);
      const live = was?.op === "put";
      return {
        id: entry.id,
        author: entry.author,
        authorName: entry.authorName,
        at: entry.at,
        op: entry.op,
        change: entry.op === "delete" ? "deleted" : live ? "edited" : "added",
        file: entry.file,
        title: entry.title || (live ? was.title : "") || "",
        audit: entry.audit,
        via: records.get(entry.id)?.via || "",
        undoes: entry.undoes,
        current: current.get(entry.file)?.id === entry.id
      };
    });
  }

  function undo(id) {
    const record = records.get(text(id));
    if (!record) return { state: "gone", error: "no such entry" };
    const { current, before } = merged();
    const entry = record.entry;
    if (current.get(entry.file)?.id !== entry.id) return { state: "changed", error: "that memory changed after this entry; undo the newer one first" };
    const was = before.get(entry.id);
    if (was?.op === "put") return put({ file: was.file, raw: was.raw, section: was.section, title: was.title, hook: was.hook, audit: was.audit, undoes: entry.id });
    if (entry.op === "delete") return { state: "gone", error: "nothing to bring back" };
    return remove(entry.file, { undoes: entry.id });
  }

  function importFolder({ files, index }) {
    const given = files && typeof files === "object" && !Array.isArray(files) ? files : {};
    const listed = readIndex(index);
    const seen = new Set();
    const plan = [];
    for (const line of listed) {
      if (seen.has(line.file) || typeof given[line.file] !== "string") continue;
      seen.add(line.file);
      plan.push({ ...line, raw: given[line.file] });
    }
    for (const file of Object.keys(given).sort()) {
      if (seen.has(file) || file === MEMORY_INDEX || typeof given[file] !== "string") continue;
      seen.add(file);
      plan.push({ section: "", title: "", hook: "", file, raw: given[file] });
    }
    const skipped = [];
    const fresh = plan.filter((one) => {
      if (isLive(one.file)) return false;
      const problems = isTeamFile(one.file) ? checkTeamEntry(one) : [{ file: one.file, kind: "file-name" }];
      if (problems.length) skipped.push({ file: one.file, problems });
      return !problems.length;
    });
    if (!fresh.length) return { state: "ok", imported: 0, skipped };
    const room = rateCeiling - lately(identity.fingerprint);
    if (fresh.length > room) return { state: "rate", error: `${fresh.length} memories would pass the ${rateCeiling} entries a day an author may write; ${Math.max(0, room)} fit now` };
    let all = liveFiles();
    for (const one of fresh) all = [...all, { ...one, created: Number.MAX_SAFE_INTEGER }];
    const size = checkIndexSize(indexOf(inIndexOrder(all)));
    if (size.length) return { state: "blocked", error: "the team memory index would be too long", problems: size };
    const base = now();
    const entries = [];
    for (const [at, one] of fresh.entries()) {
      const said = append({ op: "put", file: one.file, raw: one.raw, section: one.section, title: one.title, hook: one.hook, audit: IMPORT_AUDIT, at: base + at });
      if (said.state !== "ok") { skipped.push({ file: one.file, problems: said.problems || [], why: said.error }); continue; }
      entries.push(said.entry);
    }
    return { state: "ok", imported: entries.length, skipped, entries };
  }

  function forgetAuthor(author) {
    const who = text(author);
    if (!FINGERPRINT.test(who)) return { state: "bad", error: "that is not a key fingerprint" };
    if (who === identity.fingerprint) return { state: "bad", error: "this server does not forget itself" };
    forgotten.add(who);
    writeAtomic(forgottenFile, JSON.stringify([...forgotten], null, 2));
    const dropped = logs.get(who)?.length || 0;
    for (const record of logs.get(who) || []) records.delete(record.entry.id);
    logs.delete(who);
    pending.delete(who);
    rmSync(join(dir, authorFile(who)), { force: true });
    view = null;
    if (dropped) onChange({ entries: [], via: "" });
    return { state: "ok", dropped };
  }

  return {
    heads,
    wanted,
    since,
    accept,
    append,
    put,
    remove,
    undo,
    history,
    state,
    importFolder,
    forgetAuthor,
    isForgotten: (author) => forgotten.has(author),
    get dir() { return dir; },
    get waiting() { return [...pending.values()].reduce((sum, one) => sum + one.size, 0); }
  };
}

export function createTeamMemoryRelay({ memory, peers, log = () => {}, room = SINCE_ROOM }) {
  const troubles = new Map();

  function trouble(fingerprint, why) {
    if (!why) { troubles.delete(fingerprint); return; }
    if (troubles.get(fingerprint) === why) return;
    troubles.set(fingerprint, why);
    log(`team memory: ${peers.find(fingerprint)?.name || fingerprint} — ${why}`);
  }

  function batchesOf(entries) {
    const out = [];
    let held = [];
    let used = 0;
    for (const entry of entries) {
      const size = Buffer.byteLength(JSON.stringify(entry));
      if (held.length && used + size > room) { out.push(held); held = []; used = 0; }
      held.push(entry);
      used += size;
    }
    if (held.length) out.push(held);
    return out;
  }

  async function sendTo(fingerprint, entries) {
    for (const batch of batchesOf(entries)) {
      const said = await peers.ask(fingerprint, "POST", "/api/peer-team-memory", { entries: batch });
      if (!said.ok) { trouble(fingerprint, `did not take the new entries: ${said.error || said.status}`); return false; }
    }
    trouble(fingerprint, "");
    return true;
  }

  async function push(entries) {
    if (!entries?.length) return { reached: 0, of: peers.all.length };
    const out = await Promise.all(peers.all.map((peer) => sendTo(peer.fingerprint, entries).catch(() => false)));
    return { reached: out.filter(Boolean).length, of: peers.all.length };
  }

  async function pullFrom(fingerprint) {
    let took = 0;
    for (let round = 0; round < PULL_ROUNDS; round += 1) {
      const heads = encodeURIComponent(JSON.stringify(memory.wanted()));
      const said = await peers.ask(fingerprint, "GET", `/api/peer-team-memory?heads=${heads}`);
      if (!said.ok) { trouble(fingerprint, `did not answer the catch-up: ${said.error || said.status}`); return took; }
      trouble(fingerprint, "");
      const accepted = memory.accept(said.body?.entries, { via: fingerprint }).accepted.length;
      took += accepted;
      if (!said.body?.more || !accepted) return took;
    }
    return took;
  }

  async function pullAll() {
    let took = 0;
    for (const peer of peers.all) took += await pullFrom(peer.fingerprint).catch(() => 0);
    return took;
  }

  return { push, pullFrom, pullAll };
}
