import { randomUUID } from "node:crypto";
import { scan } from "../../server/engine/scan-secrets.mjs";

export const WHY_OVER = {
  notNow: "not now",
  notTaking: "not taking requests from the team right now",
  tooManyAsks: "too many requests at once",
  notOpen: "that connection is closed",
  tooManySays: "too many messages in an hour",
  closed: "they closed it",
  tookBack: "they took the request back",
  notTaken: "the chat on the other end did not take it",
  gone: "the chat on the other end was closed",
  quiet: "nobody wrote here for three days",
  unanswered: "nobody answered in a day",
  full: "that Hive holds too many connections"
};

const KNOWN_WHY = new Set(Object.values(WHY_OVER));

export const BOND_VERSION = 1;
export const BOND_FILE = "bonds.json";
export const BOND_NOTE = "bond";
export const WHY_CHARS = 1200;
export const SAY_CHARS = 8000;
export const TITLE_CHARS = 80;
export const ANSWER_LIFE = 86400000;
export const QUIET_LIFE = 259200000;
export const GONE_LIFE = 120000;
export const HOUR = 3600000;
export const OUT_PER_HOUR = 40;
export const IN_PER_HOUR = 60;
export const WAITING_PER_PERSON = 3;
export const BONDS_KEPT = 60;

const SEAT_NAME = /^[A-Za-z0-9._-]{1,80}$/;
const BOND_ID = /^[A-Za-z0-9-]{8,64}$/;
const FINGERPRINT = /^SHA256:[A-Za-z0-9+/]{43}$/;
const OPS = new Set(["ask", "got", "yes", "no", "say", "end"]);
const STATES = new Set(["asked", "wanted", "open"]);
const NEVER_LEAVES = new Set(["cpf"]);

const tame = (text) => String(text ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028-\u202e\u2066-\u2069]/g, "");
const line = (text, max) => tame(text).replace(/\s+/g, " ").trim().slice(0, max);

const named = (text) => line(line(text, 400).replace(/["\[\]]/g, ""), TITLE_CHARS);
const theirWords = (text) => tame(text).replace(/(^|\n)([^\S\n]*)\[(?=\s*(?:hive|connection)\b)/gi, "$1$2(").trim();

const staying = (text) => scan(text).filter((one) => one.class === "credential" || NEVER_LEAVES.has(one.pattern));

export function heldBack(text) {
  return [...new Set(staying(String(text ?? "")).map((one) => one.pattern))];
}

export function withoutSecrets(text) {
  let out = String(text ?? "");
  for (const one of staying(out).sort((a, b) => b.start - a.start)) {
    const end = one.start + one.value.length;
    if (out.slice(one.start, end) === one.value) out = `${out.slice(0, one.start)}[${one.pattern}]${out.slice(end)}`;
  }
  return out;
}

const titleOut = (title, seat) => (heldBack(title).length ? seat : named(title) || seat);

export function heldBackSaid(found) {
  return `that carries something that must not leave this machine (${found.join(", ")}), so nothing was sent. Take it out, or let your person hand it over another way`;
}

export function personSlug(name) {
  return String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 31).replace(/-+$/, "");
}

const tagOf = (key) => String(key || "").slice(7).replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toLowerCase();

export function peopleOf(peers = [], devs = []) {
  const rows = (peers || []).filter((one) => FINGERPRINT.test(String(one?.fingerprint || ""))).map((one) => {
    const board = (devs || []).find((row) => row.key === one.fingerprint && !row.mine) || null;
    return { key: one.fingerprint, wanted: personSlug(one.name) || personSlug(board?.dev), paired: !!personSlug(one.name), knownAt: Number(one.knownAt) || 0, board };
  }).sort((a, b) => (b.paired - a.paired) || (a.knownAt - b.knownAt) || a.key.localeCompare(b.key));
  const taken = new Set();
  return rows.map(({ key, wanted, knownAt, board }) => {
    const plain = wanted || `hive-${tagOf(key)}`;
    const dev = taken.has(plain) ? `${plain.slice(0, 24)}-${tagOf(key)}` : plain;
    taken.add(dev);
    return { key, dev, knownAt, up: !!board?.up, takes: board ? board.knocks !== false : true };
  }).sort((a, b) => a.dev.localeCompare(b.dev));
}

export function personNamed(people, raw) {
  const asked = String(raw ?? "").trim().replace(/^!/, "").toLowerCase();
  const slug = personSlug(asked);
  if (!slug) return { error: "say whose Hive to reach" };
  const whole = people.find((one) => one.dev === slug || one.dev === asked);
  if (whole) return { person: whole };
  const near = people.filter((one) => one.dev.startsWith(slug));
  if (near.length === 1) return { person: near[0] };
  if (near.length) return { error: `more than one person answers to "${asked}": ${near.map((one) => one.dev).join(", ")}` };
  if (!people.length) return { error: "nobody is connected to this Hive yet. Your person invites someone in People" };
  return { error: `"${asked}" is not connected to this Hive. Connected people: ${people.map((one) => one.dev).join(", ")}` };
}

export function bondNote(op, id, more = {}, at = Date.now()) {
  return { v: BOND_VERSION, kind: BOND_NOTE, op, id, at, ...more };
}

export function readBondNote(raw) {
  if (!raw || typeof raw !== "object" || raw.v !== BOND_VERSION || raw.kind !== BOND_NOTE) return null;
  if (!OPS.has(raw.op) || !BOND_ID.test(String(raw.id || ""))) return null;
  const note = { op: raw.op, id: String(raw.id), at: Number(raw.at) || 0 };
  if (raw.op === "ask" || raw.op === "yes") {
    if (!SEAT_NAME.test(String(raw.seat || ""))) return null;
    note.seat = String(raw.seat);
    note.title = named(raw.title) || note.seat;
  }
  if (raw.op === "ask" || raw.op === "say") {
    note.text = theirWords(raw.text).slice(0, raw.op === "ask" ? WHY_CHARS : SAY_CHARS);
    if (!note.text) return null;
  }
  if (raw.op === "no" || raw.op === "end") note.why = KNOWN_WHY.has(raw.why) ? raw.why : "";
  return note;
}

export const handleOf = (bond) => `${bond.dev}/${bond.theirs}`;

const kept = (row) => row && typeof row === "object" && BOND_ID.test(String(row.id || "")) && STATES.has(row.state)
  && FINGERPRINT.test(String(row.key || "")) && SEAT_NAME.test(String(row.dev || ""))
  && (row.state === "wanted" ? !row.mine : SEAT_NAME.test(String(row.mine || "")))
  && (row.state === "asked" ? !row.theirs : SEAT_NAME.test(String(row.theirs || "")));

function readBonds(text) {
  let raw;
  try { raw = JSON.parse(String(text || "")); } catch { return []; }
  if (!raw || raw.v !== BOND_VERSION || !Array.isArray(raw.bonds)) return [];
  return raw.bonds.filter(kept).slice(-BONDS_KEPT);
}

const lately = (times, now) => (Array.isArray(times) ? times : []).filter((at) => now - at < HOUR);

export function createBonds({ read = () => "", write = () => {}, now = () => Date.now(), newId = randomUUID } = {}) {
  let bonds = readBonds(read());

  const save = () => write(JSON.stringify({ v: BOND_VERSION, bonds }, null, 2));
  const drop = (id) => { bonds = bonds.filter((one) => one.id !== id); save(); };
  const byId = (id) => bonds.find((one) => one.id === id) || null;
  const handleTaken = (bond) => bonds.some((one) => one !== bond && one.state === "open" && one.mine === bond.mine && handleOf(one) === handleOf(bond));

  function open(bond) {
    bond.state = "open";
    bond.at = now();
    bond.lastAt = now();
    bond.count = 0;
    bond.out = [];
    bond.in = [];
    if (handleTaken(bond)) bonds = bonds.filter((one) => one === bond || one.state !== "open" || one.mine !== bond.mine || handleOf(one) !== handleOf(bond));
    save();
    return bond;
  }

  return {
    get all() { return bonds; },
    byId,

    rows() {
      return bonds.map(({ id, state, dev, mine = "", theirs = "", title = "", why = "", at, lastAt = 0, count = 0, seen = false }) => ({
        id, state, dev, mine, theirs, title, at, lastAt, count, seen,
        ...(state === "open" ? { handle: `${dev}/${theirs}` } : { why })
      }));
    },

    ofSeat: (seat) => bonds.filter((one) => one.mine === seat),

    find(seat, raw) {
      const asked = String(raw ?? "").trim().toLowerCase();
      const mine = bonds.filter((one) => one.mine === seat && one.state === "open");
      const whole = mine.find((one) => handleOf(one).toLowerCase() === asked);
      if (whole) return { bond: whole };
      const near = mine.filter((one) => handleOf(one).toLowerCase().startsWith(asked) || one.dev === asked);
      if (asked && near.length === 1) return { bond: near[0] };
      if (asked && near.length > 1) return { error: `this chat has more than one connection there: ${near.map(handleOf).join(", ")}` };
      const waiting = bonds.find((one) => one.mine === seat && one.state === "asked" && asked.split("/")[0] === one.dev);
      if (waiting) return { error: `${waiting.dev} has not accepted the connection yet. A message arrives here when they do` };
      return { error: `this chat has no open connection to "${raw}"${mine.length ? `. Open ones: ${mine.map(handleOf).join(", ")}` : ". Ask for one with connect_person"}`, unknown: true };
    },

    ask({ seat, title = "", person, why, by = "chat" }) {
      if (!SEAT_NAME.test(String(seat || ""))) return { error: "that chat has a name I cannot address" };
      const text = tame(why).trim();
      if (!text) return { error: "say what this chat wants from theirs" };
      if (text.length > WHY_CHARS) return { error: `keep the reason under ${WHY_CHARS} characters: a person reads it before they accept` };
      const found = heldBack(text);
      if (found.length) return { error: heldBackSaid(found) };
      const known = bonds.find((one) => one.mine === seat && one.key === person.key && one.state !== "wanted");
      if (known) return { bond: known, already: known.state };
      const waiting = bonds.filter((one) => one.key === person.key && one.state === "asked").length;
      if (waiting >= WAITING_PER_PERSON) return { error: `${person.dev} already has ${waiting} requests of yours to answer` };
      if (bonds.length >= BONDS_KEPT) return { error: "this Hive already holds too many connections. Your person can end one in People" };
      const bond = { id: newId(), state: "asked", key: person.key, dev: person.dev, mine: seat, theirs: "", title: "", why: text, by: by === "person" ? "person" : "chat", at: now(), seen: false };
      bonds = [...bonds, bond];
      save();
      return { bond, note: bondNote("ask", bond.id, { seat, title: titleOut(title, seat), text }, now()) };
    },

    unask(id) { drop(id); },

    accept(id, seat, title = "") {
      const bond = byId(id);
      if (!bond || bond.state !== "wanted") return { error: "that request is not waiting anymore" };
      if (!SEAT_NAME.test(String(seat || ""))) return { error: "pick a chat to put on this side" };
      bond.mine = seat;
      open(bond);
      return { bond, note: bondNote("yes", id, { seat, title: titleOut(title, seat) }, now()) };
    },

    unaccept(id) {
      const bond = byId(id);
      if (!bond) return;
      bond.state = "wanted";
      bond.mine = "";
      save();
    },

    end(id, why = "") {
      const bond = byId(id);
      if (!bond) return { error: "that connection is already closed" };
      drop(id);
      return { bond, note: bondNote(bond.state === "wanted" ? "no" : "end", id, { why }, now()) };
    },

    say(id, raw) {
      const bond = byId(id);
      if (!bond || bond.state !== "open") return { error: "that connection is not open" };
      const text = tame(raw).trim();
      if (!text) return { error: "there is nothing to send" };
      if (text.length > SAY_CHARS) return { error: `that message has ${text.length} characters and a connection carries ${SAY_CHARS}. Send the part they need` };
      const found = heldBack(text);
      if (found.length) return { error: heldBackSaid(found) };
      const out = lately(bond.out, now());
      if (out.length >= OUT_PER_HOUR) return { error: `this connection already carried ${OUT_PER_HOUR} messages from here in the last hour. Stop here and tell your person where it stands` };
      return { bond, note: bondNote("say", id, { text }, now()) };
    },

    sent(id) {
      const bond = byId(id);
      if (!bond) return;
      bond.out = [...lately(bond.out, now()), now()];
      bond.lastAt = now();
      bond.count = (bond.count || 0) + 1;
      save();
    },

    take(key, dev, raw) {
      const note = readBondNote(raw);
      if (!note || !FINGERPRINT.test(String(key || ""))) return { kind: "nothing" };
      const bond = bonds.find((one) => one.id === note.id && one.key === key) || null;

      if (note.op === "ask") {
        if (bond || byId(note.id)) return { kind: "nothing" };
        if (now() - note.at > ANSWER_LIFE) return { kind: "nothing" };
        const waiting = bonds.filter((one) => one.key === key && one.state === "wanted").length;
        if (waiting >= WAITING_PER_PERSON) return { kind: "too-many", note: bondNote("no", note.id, { why: WHY_OVER.tooManyAsks }, now()) };
        if (bonds.length >= BONDS_KEPT) return { kind: "too-many", note: bondNote("no", note.id, { why: WHY_OVER.full }, now()) };
        const made = { id: note.id, state: "wanted", key, dev, mine: "", theirs: note.seat, title: note.title, why: note.text, at: now() };
        bonds = [...bonds, made];
        save();
        return { kind: "wanted", bond: made, note: bondNote("got", note.id, {}, now()) };
      }

      if (!bond) return note.op === "say" ? { kind: "stray", note: bondNote("end", note.id, { why: WHY_OVER.notOpen }, now()) } : { kind: "nothing" };

      if (note.op === "got") {
        if (bond.state === "asked" && !bond.seen) { bond.seen = true; save(); }
        return { kind: "seen", bond };
      }

      if (note.op === "yes") {
        if (bond.state !== "asked") return { kind: "nothing" };
        bond.theirs = note.seat;
        bond.title = note.title;
        return { kind: "opened", bond: open(bond) };
      }

      if (note.op === "no") {
        if (bond.state !== "asked") return { kind: "nothing" };
        drop(bond.id);
        return { kind: "refused", bond, why: note.why };
      }

      if (note.op === "end") {
        drop(bond.id);
        return { kind: bond.state === "open" ? "ended" : bond.state === "wanted" ? "withdrawn" : "refused", bond, why: note.why };
      }

      if (bond.state !== "open") return { kind: "nothing" };
      const heard = lately(bond.in, now());
      if (heard.length >= IN_PER_HOUR) {
        drop(bond.id);
        return { kind: "flooded", bond, note: bondNote("end", bond.id, { why: WHY_OVER.tooManySays }, now()) };
      }
      bond.in = [...heard, now()];
      bond.lastAt = now();
      bond.count = (bond.count || 0) + 1;
      save();
      return { kind: "said", bond, text: note.text };
    },

    forgetPerson(key) {
      const gone = bonds.filter((one) => one.key === key);
      if (gone.length) { bonds = bonds.filter((one) => one.key !== key); save(); }
      return gone;
    },

    sweep(alive, keys = null) {
      const at = now();
      const out = [];
      let moved = false;
      for (const bond of [...bonds]) {
        const here = !bond.mine || alive.has(bond.mine);
        if (here && bond.goneAt) { delete bond.goneAt; moved = true; }
        if (!here && !bond.goneAt) { bond.goneAt = at; moved = true; }
        const stranger = keys && !keys.has(bond.key);
        const why = stranger ? "stranger"
          : !here && at - bond.goneAt > GONE_LIFE ? "gone"
          : bond.state === "open" && at - (bond.lastAt || bond.at) > QUIET_LIFE ? "quiet"
          : bond.state !== "open" && at - bond.at > ANSWER_LIFE ? "unanswered"
          : "";
        if (!why) continue;
        bonds = bonds.filter((one) => one !== bond);
        moved = true;
        out.push({ bond, why, note: stranger ? null : bondNote(bond.state === "wanted" ? "no" : "end", bond.id, { why: WHY_OVER[why] || "" }, at) });
      }
      if (moved) save();
      return out;
    }
  };
}

export function openedLine(bond) {
  const asked = bond.by === "person" ? ` Your person opened it, and the other chat already read this from them: "${bond.why}".` : " It already read your reason, so do not repeat it.";
  return `[connection open] ${bond.dev} accepted and chose a chat for the other end. Reach it with message(seat: "${handleOf(bond)}") or ask(seat: "${handleOf(bond)}").${asked}`;
}

export function closedLine(bond, kind, why = "") {
  const reason = why ? ` Reason: ${why}.` : "";
  if (kind === "refused") return `[connection refused] ${bond.dev} did not open the connection.${reason} Go on without it and tell your person which assumption you took.`;
  return `[connection closed] the connection with ${bond.dev} is over.${reason} Nothing more reaches that chat from here.`;
}
