import { placeOf } from "../phone/rooms.mjs";
import { bytesOf, fromB64, seal } from "./crypto.mjs";

export const LIVE_MS = 15000;
export const LINGER_MS = 5 * 60 * 1000;
export const AGAIN_MS = 20 * 60 * 1000;
export const NOBODY_REST_MS = 60 * 1000;
export const REFUSED_REST_MS = 10 * 60 * 1000;
export const TITLE_CEILING = 80;
export const LINE_CEILING = 100;
export const QUESTION_CEILING = 160;
export const CHOICES_SHOWN = 2;
export const OLD_ROOM = 1024;

const NOTHING_NEW = new Set(["sent", "waiting", "hushed", "refused"]);

const waits = (row) => row.online && row.status?.s === "needs";
const works = (row) => row.online && row.status?.s === "working";
const at = (row) => row.status?.at || 0;
const oldest = (rows) => [...rows].sort((a, b) => at(a) - at(b))[0];

function rootOf(row, open, hidden) {
  const met = new Set([row.id]);
  let top = row;
  while (top.parent) {
    const above = open.get(top.parent);
    if (!above && hidden.has(top.parent)) return top;
    if (!above || met.has(above.id)) return null;
    met.add(above.id);
    top = above;
  }
  return top;
}

function familiesOf(rows, hidden) {
  const open = new Map(rows.map((one) => [one.id, one]));
  const families = new Map();
  for (const row of rows) {
    const root = rootOf(row, open, hidden) || (waits(row) ? row : null);
    if (!root) continue;
    if (!families.has(root.id)) families.set(root.id, { root, rows: [] });
    families.get(root.id).rows.push(row);
  }
  return [...families.values()];
}

const cut = (text, ceiling) => (String(text || "").length > ceiling ? `${String(text).slice(0, ceiling - 1).trimEnd()}…` : String(text || ""));

function askOf({ id, text, options = [], answerable }) {
  const choices = answerable ? options.slice(0, CHOICES_SHOWN) : [];
  return { id, text: cut(text, QUESTION_CEILING), options: choices, more: options.length - choices.length };
}

function wallOf(root, row) {
  const wall = root.status?.wall || row.status?.wall;
  if (!wall) return { now: "", more: {} };
  const { now, done, hot, run, queue } = wall;
  return { now, more: { wall: { done, hot, run, queue } } };
}

function chatOf(seat, root, state, row) {
  const { plan, line, q } = row.status;
  const { now, more } = wallOf(root, row);
  return {
    seat,
    title: cut(now || root.title || seat, TITLE_CEILING),
    s: state,
    at: at(row),
    ...(plan ? { plan } : {}),
    ...(state === "works" && line ? { line: cut(line, LINE_CEILING) } : {}),
    ...(state === "waits" && q ? { q: askOf(q) } : {}),
    ...more
  };
}

const barely = ({ chat, ...said }) => ({ ...said, chat: chat && { seat: chat.seat, title: chat.title, s: chat.s, at: chat.at, ...(chat.plan ? { plan: chat.plan } : {}) } });

export function restOf(last, rows, idleSince) {
  if (!last) return { waits: 0, works: 0, chat: null };
  const row = rows.find((one) => one.id === last.chat.seat);
  const { now, more } = row ? wallOf(row, row) : { now: "", more: {} };
  return { waits: 0, works: 0, chat: { seat: last.chat.seat, title: cut(now || last.chat.title, TITLE_CEILING), s: "done", at: idleSince, ...(row?.status?.wall?.asks ? { asks: true } : {}), ...more } };
}

export function liveOf(rows, hidden = []) {
  const waiting = [];
  const working = [];
  for (const { root, rows: family } of familiesOf(rows, new Set(hidden))) {
    const asking = oldest(family.filter(waits));
    if (asking) { waiting.push({ at: at(asking), chat: chatOf(asking.id, root, "waits", asking) }); continue; }
    const place = placeOf(root, family.filter((one) => one !== root));
    const busy = place === "" ? null : works(root) ? root : oldest(family.filter(works));
    if (busy) working.push({ place: place ?? Infinity, at: at(busy), chat: chatOf(root.id, root, "works", busy) });
  }
  waiting.sort((a, b) => a.at - b.at);
  working.sort((a, b) => a.place - b.place || a.at - b.at || 0);
  const first = waiting[0] || working[0];
  return first ? { waits: waiting.length, works: working.length, chat: first.chat } : null;
}

export function leadOf(hosts) {
  const on = hosts.filter((one) => one.online).sort((a, b) => (a.fingerprint < b.fingerprint ? -1 : 1));
  return (on.find((one) => one.kind === "mac") || on[0])?.fingerprint || "";
}

export function createLive({ device, now = () => Date.now(), lingerMs = LINGER_MS, log = () => {} }) {
  const shown = new Map();
  let on = false;
  let idleSince = 0;
  let last = null;
  let turn = "";
  let restUntil = 0;
  let going = null;

  function forgetLost(phones) {
    const cards = new Map(phones.map((one) => [one.fingerprint, !!one.card]));
    for (const [fingerprint, before] of shown) {
      const card = cards.get(fingerprint);
      if (card === undefined || (before.card && !card)) shown.delete(fingerprint);
      else before.card = card;
    }
  }

  const sealedFor = (phone, said) => seal(fromB64(phone.agreer), bytesOf(JSON.stringify(said)));

  async function sealed(phone, said, room) {
    const box = await sealedFor(phone, said);
    return box.ct.length <= room ? box : sealedFor(phone, barely(said));
  }

  async function show(phones, said, room) {
    const text = JSON.stringify(said);
    const next = JSON.stringify([said.waits, said.chat?.seat, said.chat?.s, said.chat?.q?.id]);
    const loud = next !== turn;
    const asks = loud && !!turn && said.chat?.s === "waits";
    turn = next;
    for (const phone of phones) {
      const before = shown.get(phone.fingerprint);
      if (before?.text === text && before.agreer === phone.agreer && now() - before.at < AGAIN_MS) continue;
      const { delivery } = await device.call("POST", "/live", { to: phone.fingerprint, event: "show", loud, ...(asks ? { asks } : {}), box: await sealed(phone, said, room) });
      if (NOTHING_NEW.has(delivery)) shown.set(phone.fingerprint, { text, agreer: phone.agreer, at: now(), card: !!phone.card });
      if (delivery === "away") restUntil = now() + REFUSED_REST_MS;
    }
  }

  async function end(phones, said, room) {
    for (const phone of phones) await device.call("POST", "/live", { to: phone.fingerprint, event: "end", loud: true, box: await sealed(phone, said, room) });
    shown.clear();
    on = false;
    idleSince = 0;
    last = null;
    turn = "";
  }

  async function letIn(phones) {
    if (!device.trust) return phones;
    const keys = await Promise.all(phones.map((phone) => device.trust.cardKeyOf(phone, device.audience)));
    return phones.map((phone, at) => ({ ...phone, agreer: keys[at] })).filter((phone) => phone.agreer);
  }

  async function look() {
    if (now() < restUntil) return;
    let phones;
    let room;
    try { ({ phones, room = OLD_ROOM } = await device.call("GET", "/live")); } catch (wrong) {
      restUntil = now() + (wrong.status === 404 ? REFUSED_REST_MS : NOBODY_REST_MS);
      return;
    }
    phones = await letIn(phones);
    forgetLost(phones);
    if (!phones.length) { restUntil = now() + NOBODY_REST_MS; return; }
    const { hosts, rows, hidden } = await device.board();
    if (leadOf(hosts) !== device.fingerprint) { shown.clear(); on = false; return; }
    on ||= phones.some((one) => one.card);
    const live = liveOf(rows, hidden);
    if (live) {
      on = true;
      idleSince = 0;
      last = live;
      await show(phones, live, room);
      return;
    }
    if (!on) return;
    idleSince ||= now();
    const said = restOf(last, rows, idleSince);
    await (now() - idleSince >= lingerMs ? end(phones, said, room) : show(phones, said, room));
  }

  return {
    look() {
      going ||= look().catch((wrong) => log(`live: the card on the phone did not follow: ${wrong.message}`)).finally(() => { going = null; });
      return going;
    }
  };
}
