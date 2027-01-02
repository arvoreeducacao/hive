import {
  aadOf, bytesOf, checkCodeOf, decrypt, encrypt, exportPair, fingerprintOf, fromB64, hexOf, importPair, isJwkPair, keyIdOf, newAgreer, newSeatKey, newSigner,
  open, publicSigner, random, rawOfSsh, rawPublic, seal, sha256, signEntry, signRequest, signerOfPem, textOf, toB64
} from "./crypto.mjs";
import { ARCHIVED } from "../phone/rooms.mjs";

export const CLIENT = 1;
export const RETRY_STEP = 500;
export const RETRY_CAP = 10000;
export const STALL_MS = 45000;
export const STALL_CHECK_MS = 5000;
export const STABLE_AFTER_MS = 30000;

/* equal jitter, as T3's supervisor does it: the ceiling doubles per failure up to the
   cap and the wait lands in its upper half, so phones that lost the same server do not
   all knock again in the same instant. */
export function retryDelay(attempt, random = Math.random()) {
  const ceiling = Math.min(RETRY_CAP, RETRY_STEP * 2 ** Math.max(0, attempt - 1));
  return Math.round(ceiling / 2 + (ceiling / 2) * random);
}
export const TITLE_CEILING = 160;
export const DRAFT_CEILING = 20000;
export const PARENT_CEILING = 160;
export const EVENTS_KEPT = 200;
export const EARLIER_PAGE = 400;
export const ECHO_SLACK_MS = 2000;
export const LEAN_REPLICA_KEY = "replica";
export const RECENT_REPLICA_KEY = "recent";
export const MARKS_KEY = "sealed";
const LOST_KEY = /key id is not one of this seat/;
const AT_ZERO = { events: 0, intents: 0 };
const NEVER_READS = new Set(["pod", "service", "screen"]);
export const NOT_LET_IN = "This computer has not let this device in yet. Allow it on the computer, in Devices and people.";
export const NOT_PROVED = "That request came without the signature of its device. Update the Hive server and try again.";

export const memoryStore = () => {
  const held = new Map();
  return { get: async (key) => held.get(key), set: async (key, value) => { held.set(key, value); } };
};

const emptyReplica = () => ({ title: "", name: "", parent: null, place: null, status: "", draft: "", draftAt: 0, draftBy: "", events: [], intents: [], lastSeq: 0, lastIntent: 0, myIntent: 0, gapBefore: 0, locked: 0, bornAt: 0 });

const withoutCiphertext = ({ nonce, ct, sig, ...light }) => light;

const LASTING_NOTES = new Set(["model_changed", "effort_changed", "account_changed"]);
const lastingKindOf = (value) => (value?.type === "system" || value?.type === "commands" ? value.type : value?.type === "note" && LASTING_NOTES.has(value.subtype) ? value.subtype : "");

function carryLasting(kept, dropped) {
  const stillThere = new Set(kept.events.map((one) => lastingKindOf(one.value)));
  const carried = new Map();
  for (const one of dropped) {
    const kind = lastingKindOf(one.value);
    if (kind && !stillThere.has(kind)) carried.set(kind, one);
  }
  kept.events.unshift(...[...carried.values()].sort((a, b) => a.seq - b.seq));
}

function keepRecent(kept) {
  if (kept.events.length <= EVENTS_KEPT) return [];
  const dropped = kept.events.splice(0, kept.events.length - EVENTS_KEPT);
  kept.gapBefore = kept.events[0].seq;
  carryLasting(kept, dropped);
  return dropped;
}

const inOrder = (events) => [...new Map(events.map((one) => [one.seq, one])).values()].sort((a, b) => a.seq - b.seq);

const askedAt = ({ at, proof }) => Math.min(Number(at) || Infinity, Number(proof?.at) || Infinity);
const highest = (list, field, floor) => list.reduce((top, one) => Math.max(top, Number(one[field]) || 0), floor || 0);

export class Device {
  constructor({ name, signer, agreer, store, fetchImpl = globalThis.fetch, lean = false, stallMs = STALL_MS, trust = null }) {
    this.name = name;
    this.signer = signer;
    this.agreer = agreer;
    this.store = store;
    this.fetchImpl = (url, init) => fetchImpl(url, init);
    this.lean = lean;
    this.stallMs = stallMs;
    this.trust = trust;
    this.seals = 0;
    this.gaveKeys = false;
    this.marks = {};
    this.here = new Set();
    this.turning = new Map();
    this.host = "";
    this.audience = "";
    this.person = "";
    this.kind = "";
    this.clockOffset = 0;
    this.seatKeys = new Map();
    this.seats = new Map();
    this.replica = new Map();
    this.earlier = new Map();
    this.cursors = {};
    this.people = [];
    this.births = new Map();
    this.asks = new Map();
    this.stream = null;
    this.streamByPost = true;
    this.lastStreamWhy = "";
    this.lastFrameAt = 0;
    this.ears = new Set();
    this.onPageBuild = null;
  }

  heardFrom(response) {
    const build = response.headers?.get?.("x-hive-page");
    if (build) this.onPageBuild?.(build);
  }

  static async fromKeys({ name, signer, agreer, store = memoryStore(), fetchImpl, lean, stallMs, trust } = {}) {
    const device = new Device({ name, signer, agreer, store, fetchImpl, lean, stallMs, trust });
    device.rawSigner = await rawPublic(signer.publicKey);
    device.rawAgreer = await rawPublic(agreer.publicKey);
    device.fingerprint = await fingerprintOf(device.rawSigner);
    return device;
  }

  static async create({ name, store = memoryStore(), extractable = true, fetchImpl, lean, stallMs, trust } = {}) {
    return Device.fromKeys({ name, signer: await newSigner(extractable), agreer: await newAgreer(extractable), store, fetchImpl, lean, stallMs, trust });
  }

  static async fromIdentity({ name, secret, publicSsh, store = memoryStore(), fetchImpl, lean = true, stallMs, trust } = {}) {
    const raw = rawOfSsh(publicSsh);
    if (!raw) throw new Error("that identity has no ed25519 public key");
    const signer = { privateKey: await signerOfPem(secret), publicKey: await publicSigner(raw) };
    let agreer = await store.get("agreer");
    if (!agreer) {
      agreer = await newAgreer(true);
      await store.set("agreer", agreer);
    }
    const device = new Device({ name, signer, agreer, store, fetchImpl, lean, stallMs, trust });
    device.rawSigner = raw;
    device.rawAgreer = await rawPublic(agreer.publicKey);
    device.fingerprint = await fingerprintOf(raw);
    await device.restoreState();
    return device;
  }

  static async restore({ name, store, fetchImpl, lean, stallMs } = {}) {
    const held = await store.get("identity");
    if (!held?.signer || !held?.agreer) return null;
    let signer = held.signer;
    let agreer = held.agreer;
    try {
      if (isJwkPair(signer)) signer = await importPair(signer, "signer");
      if (isJwkPair(agreer)) agreer = await importPair(agreer, "agreer");
    } catch { return null; }
    if (!signer?.privateKey || !agreer?.privateKey) return null;
    const device = new Device({ name: held.name || name, signer, agreer, store, fetchImpl, lean, stallMs });
    device.rawSigner = await rawPublic(signer.publicKey);
    device.rawAgreer = await rawPublic(agreer.publicKey);
    device.fingerprint = await fingerprintOf(device.rawSigner);
    await device.restoreState();
    return device;
  }

  async restoreState() {
    const held = (await this.store.get("identity")) || {};
    this.host = held.host || "";
    this.audience = held.audience || "";
    this.person = held.person || "";
    this.kind = held.kind || "";
    const keys = (await this.store.get("seatKeys")) || {};
    for (const [seat, byId] of Object.entries(keys)) this.seatKeys.set(seat, new Map(Object.entries(byId).map(([id, b64]) => [id, fromB64(b64)])));
    this.marks = (await this.store.get(MARKS_KEY)) || {};
    this.gaveKeys = this.seatKeys.size > 0 && !Object.keys(this.marks).length;
    const replica = (await this.store.get(this.replicaKey)) || {};
    if (!this.lean) await this.store.set(LEAN_REPLICA_KEY, null);
    for (const [seat, kept] of Object.entries(replica)) this.replica.set(seat, { ...emptyReplica(), ...kept });
    this.cursors = {};
    for (const [seat, kept] of this.replica) {
      this.cursors[seat] = { events: highest(kept.events, "seq", kept.lastSeq), intents: highest(kept.intents, "n", kept.lastIntent) };
    }
  }

  get replicaKey() { return this.lean ? LEAN_REPLICA_KEY : RECENT_REPLICA_KEY; }

  async keysForKeeping() {
    if (this.kept) return this.kept;
    const signer = this.signer.privateKey.extractable ? await exportPair(this.signer) : this.signer;
    const agreer = this.agreer.privateKey.extractable ? await exportPair(this.agreer) : this.agreer;
    this.kept = { signer, agreer };
    return this.kept;
  }

  async persist() {
    const identity = { name: this.name, host: this.host, audience: this.audience, person: this.person, kind: this.kind };
    if (!this.lean) Object.assign(identity, await this.keysForKeeping());
    await this.store.set("identity", identity);
    const keys = {};
    for (const [seat, byId] of this.seatKeys) keys[seat] = Object.fromEntries([...byId].map(([id, raw]) => [id, toB64(raw)]));
    await this.store.set("seatKeys", keys);
    const replica = {};
    for (const [seat, kept] of this.replica) replica[seat] = this.lean ? { title: kept.title, name: kept.name, parent: kept.parent, place: kept.place, status: kept.status, draft: kept.draft, draftAt: kept.draftAt, lastSeq: kept.lastSeq, lastIntent: kept.lastIntent, myIntent: kept.myIntent, bornAt: kept.bornAt } : kept;
    await this.store.set(this.replicaKey, replica);
  }

  async keepOnly(ids) {
    const mine = new Set(ids);
    for (const held of [this.seatKeys, this.replica, this.seats, this.earlier]) for (const id of [...held.keys()]) if (!mine.has(id)) held.delete(id);
    for (const id of Object.keys(this.cursors)) if (!mine.has(id)) delete this.cursors[id];
    await this.persist();
  }

  checkCode() { return checkCodeOf(this.rawSigner, this.rawAgreer); }

  get paired() { return !!(this.host && this.audience); }

  async pair(host, code, { hosted = false } = {}) {
    const base = String(host).replace(/\/$/, "");
    const response = await this.fetchImpl(`${base}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, name: this.name, signer: toB64(this.rawSigner), agreer: toB64(this.rawAgreer), client: CLIENT, ...(hosted ? { hosted } : {}) })
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok || !answer.paired) throw Object.assign(new Error(answer.error || `pairing answered ${response.status}`), { status: response.status });
    this.host = base;
    this.audience = answer.fingerprint;
    this.person = answer.person;
    this.kind = answer.kind || "phone";
    await this.persist();
    return answer;
  }

  async enroll(host, { kind = "mac" } = {}) {
    const base = String(host).replace(/\/$/, "");
    const before = this.audience;
    const hello = await this.fetchImpl(`${base}/hello`);
    const said = await hello.json().catch(() => ({}));
    if (!hello.ok || !said.audience) throw new Error(said.error || `the hive answered ${hello.status} to hello`);
    this.host = base;
    this.audience = said.audience;
    this.gaveKeys &&= before === said.audience;
    const done = await this.call("POST", "/enroll", { agreer: toB64(this.rawAgreer), name: this.name, kind, client: CLIENT });
    this.person = done.person;
    this.kind = done.kind || kind;
    await this.persist();
    return done;
  }

  async signed(method, path, body = "") {
    const at = Date.now() + this.clockOffset;
    const nonce = hexOf(random(16));
    const signature = await signRequest(this.signer.privateKey, { method, path, body, at, nonce, audience: this.audience });
    return { "x-hive-key": this.fingerprint, "x-hive-at": String(at), "x-hive-nonce": nonce, "x-hive-signature": signature, "x-hive-client": String(CLIENT) };
  }

  async call(method, path, payload, { retried = false } = {}) {
    if (!this.host || !this.audience) throw new Error("this device is not paired");
    const body = payload === undefined ? "" : JSON.stringify(payload);
    const headers = { ...(await this.signed(method, path, body)), "content-type": "application/json" };
    const response = await this.fetchImpl(`${this.host}${path}`, { method, headers, body: body || undefined });
    this.heardFrom(response);
    const answer = await response.json().catch(() => ({}));
    if (response.status === 401 && answer.error === "off the clock" && !retried && Number.isFinite(answer.serverAt)) {
      this.clockOffset = answer.serverAt - Date.now();
      return this.call(method, path, payload, { retried: true });
    }
    if (!response.ok) {
      const wrong = new Error(answer.error || `the hive answered ${response.status}`);
      wrong.status = response.status;
      wrong.answer = answer;
      throw wrong;
    }
    return answer;
  }

  keyFor(seat, keyId) {
    return this.seatKeys.get(seat)?.get(keyId) || null;
  }

  keepKey(seat, keyId, raw) {
    if (!this.seatKeys.has(seat)) this.seatKeys.set(seat, new Map());
    this.seatKeys.get(seat).set(keyId, raw);
  }

  owns(seat) { return !!this.trust && (this.here.has(seat) || !!this.marks[seat] || this.seats.get(seat)?.runner === this.fingerprint); }

  async unwrap(seat, wraps) {
    if (this.owns(seat)) return;
    for (const [keyId, box] of Object.entries(wraps || {})) {
      if (this.keyFor(seat, keyId)) continue;
      try { this.keepKey(seat, keyId, await open(this.agreer.privateKey, this.rawAgreer, box)); } catch {}
    }
  }

  async wrapFor(fingerprint, raw) {
    const target = this.people.find((one) => one.fingerprint === fingerprint);
    if (!target?.agreer) throw new Error(`I do not know a device ${fingerprint}`);
    if (!this.trusts(target)) throw new Error(NOT_LET_IN);
    return seal(fromB64(target.agreer), raw);
  }

  async refreshPeople() {
    const said = await this.call("GET", "/seats");
    if (!Array.isArray(said.people)) throw new Error("the answer of the hive was cut before its list of devices");
    this.people = said.people;
    this.seals = Number(said.seals) || 0;
    const left = await this.trust?.meet({ people: this.people, person: this.person, fingerprint: this.fingerprint, audience: this.audience, seals: this.seals, gaveKeys: this.gaveKeys });
    if (left) await this.turnAll();
    return said;
  }

  trusts(one) { return !this.trust || one.fingerprint === this.fingerprint || this.trust.admits(one); }

  mates() {
    return this.people.filter((one) => one.person === this.person && one.agreer && one.fingerprint !== this.fingerprint && one.fingerprint !== this.audience && !NEVER_READS.has(one.kind) && this.trusts(one));
  }

  phones() { return this.mates().filter((one) => one.kind === "phone"); }

  async putOffer(offer) {
    const plain = bytesOf(JSON.stringify(offer));
    const boxes = {};
    for (const phone of this.phones()) boxes[phone.fingerprint] = await seal(fromB64(phone.agreer), plain);
    return this.call("POST", "/offer", { boxes });
  }

  async offers(have = {}) {
    const known = Object.entries(have).map(([from, at]) => `${at}@${from}`).join(",");
    const said = await this.call("GET", `/offer?have=${encodeURIComponent(known)}`);
    const opened = [];
    for (const one of said.offers || []) {
      try { opened.push({ from: one.from, at: one.at, offer: await this.openBox(one.box) }); } catch {}
    }
    return opened;
  }

  async wrapForMates(raw) {
    const wraps = { [this.fingerprint]: await seal(this.rawAgreer, raw) };
    for (const mate of this.mates()) wraps[mate.fingerprint] = await seal(fromB64(mate.agreer), raw);
    return wraps;
  }

  async withSeatKey(seatId, work) {
    try { return await work(await this.writerKey(seatId)); } catch (wrong) {
      if (wrong.status !== 400 || !LOST_KEY.test(wrong.message)) throw wrong;
      delete this.marks[seatId];
      await this.takeSeat(await this.call("GET", `/seats/${seatId}`));
      return work(await this.writerKey(seatId));
    }
  }

  async seatNow(seatId) {
    if (!this.seats.has(seatId)) this.seats.set(seatId, await this.call("GET", `/seats/${seatId}`));
    return this.seats.get(seatId);
  }

  async writerKey(seatId) {
    const seat = await this.seatNow(seatId);
    const keyId = this.owns(seatId) ? await this.ownKeyId(seat) : seat.keyId;
    const raw = this.keyFor(seatId, keyId);
    if (!raw) throw new Error(`I hold no key ${keyId} for ${seatId}`);
    return { keyId, raw };
  }

  async ownKeyId(seat) {
    const mark = this.marks[seat.id];
    if (mark && !mark.stale && (mark.sealed || !this.trust.seals) && this.keyFor(seat.id, mark.keyId)) return mark.keyId;
    if (!mark && !this.trust.seals && this.keyFor(seat.id, seat.keyId)) await this.mark(seat.id, { keyId: seat.keyId, sealed: false });
    else await this.turnKey(seat.id);
    return this.marks[seat.id].keyId;
  }

  held(seatId) {
    if (!this.replica.has(seatId)) this.replica.set(seatId, emptyReplica());
    return this.replica.get(seatId);
  }

  putDraft(seatId, text, at = Date.now()) { return this.withSeatKey(seatId, (key) => this.draftNow(seatId, key, text, at)); }

  async draftNow(seatId, { keyId, raw }, text, at) {
    const seat = this.seats.get(seatId);
    const said = String(text || "").slice(0, DRAFT_CEILING);
    const box = await encrypt(raw, aadOf({ seat: seatId, lane: "draft", seq: 0, keyId }), bytesOf(said));
    const answer = await this.call("POST", `/seats/${seatId}/draft`, { keyId, nonce: box.nonce, ct: box.ct, at });
    if (answer.older) return answer;
    const kept = this.held(seatId);
    kept.draft = said;
    kept.draftAt = Number(answer.draft?.at) || at;
    kept.draftBy = this.fingerprint;
    seat.draft = answer.draft || seat.draft;
    return answer;
  }

  async takeDraft(seatId, draft) {
    if (!draft?.ct) return false;
    const raw = this.keyFor(seatId, draft.keyId);
    if (!raw) return false;
    const kept = this.held(seatId);
    const at = Number(draft.at) || 0;
    if (at && at < (kept.draftAt || 0)) return false;
    let said;
    try { said = textOf(await decrypt(raw, aadOf({ seat: seatId, lane: "draft", seq: 0, keyId: draft.keyId }), draft)); }
    catch { return false; }
    const changed = said !== kept.draft;
    kept.draft = said;
    kept.draftAt = at;
    kept.draftBy = String(draft.by || "");
    for (const ear of this.ears) ear({ kind: "draft", seat: seatId, text: said, at, by: kept.draftBy, mine: kept.draftBy === this.fingerprint, changed });
    return changed;
  }

  async sealTitle(seatId, keyId, raw, title) {
    return { keyId, ...(await encrypt(raw, aadOf({ seat: seatId, lane: "title", seq: 0, keyId }), bytesOf(String(title || "").slice(0, TITLE_CEILING)))) };
  }

  async openSeat({ id, title = "", fresh = false }) {
    await this.refreshPeople();
    const raw = newSeatKey();
    const keyId = await keyIdOf(raw);
    const wraps = await this.wrapForMates(raw);
    const seat = await this.call("POST", "/seats", { id, title: await this.sealTitle(id, keyId, raw, title), keyId, wraps, fresh });
    if (seat.keyId === keyId) {
      this.keepKey(id, keyId, raw);
      this.replica.set(id, { ...emptyReplica(), title });
      this.cursors[id] = { ...AT_ZERO };
      if (this.trust) await this.mark(id, { keyId, sealed: this.trust.seals, done: this.trust.seals });
    } else {
      await this.takeSeat(seat);
    }
    this.seats.set(id, seat);
    await this.persist();
    return seat;
  }

  async retitle(seatId, title) {
    const said = await this.withSeatKey(seatId, async ({ keyId, raw }) => this.call("POST", `/seats/${seatId}/title`, await this.sealTitle(seatId, keyId, raw, title)));
    this.seats.set(seatId, said);
    this.held(seatId).title = String(title || "");
    return said;
  }

  async setParent(seatId, parent) {
    return this.sealLane(seatId, "parent", String(parent || "").slice(0, PARENT_CEILING));
  }

  async setName(seatId, name) {
    return this.sealLane(seatId, "name", String(name || ""));
  }

  async setPlace(seatId, place) {
    return this.sealLane(seatId, "place", String(place ?? ""), { archived: place === ARCHIVED });
  }

  async readLane(seatId, lane, box) {
    const raw = box && this.keyFor(seatId, box.keyId);
    if (!raw) return null;
    try { return textOf(await decrypt(raw, aadOf({ seat: seatId, lane, seq: 0, keyId: box.keyId }), box)); } catch { return null; }
  }

  async board() {
    const { hosts, seats, hidden = [] } = await this.call("GET", "/board");
    const rows = [];
    for (const seat of seats) {
      await this.unwrap(seat.id, seat.wraps);
      const [title, parent, place, status] = await Promise.all(["title", "parent", "place", "status"].map((lane) => this.readLane(seat.id, lane, seat[lane])));
      let doing = null;
      try { doing = JSON.parse(status); } catch {}
      rows.push({ id: seat.id, online: seat.online, title: title || "", parent: parent || "", place, status: doing });
    }
    return { hosts, rows, hidden };
  }

  sealIn(seatId, lane, text, open = {}) {
    return this.withSeatKey(seatId, async ({ keyId, raw }) => this.call("POST", `/seats/${seatId}/${lane}`, { ...open, keyId, ...(await encrypt(raw, aadOf({ seat: seatId, lane, seq: 0, keyId }), bytesOf(text))) }));
  }

  async sealLane(seatId, lane, text, open) {
    const said = await this.sealIn(seatId, lane, text, open);
    this.seats.set(seatId, said);
    this.held(seatId)[lane] = text;
    return said;
  }

  async setStatus(seatId, status) {
    await this.sealIn(seatId, "status", status);
    this.held(seatId).status = status;
  }

  async closeSeat(seatId) {
    const said = await this.call("DELETE", `/seats/${seatId}`);
    this.seats.set(seatId, said);
    return said;
  }

  async setProfile(profile) {
    return this.call("POST", "/profile", { avatar: String(profile?.avatar || ""), wear: String(profile?.wear || ""), language: String(profile?.language || ""), look: String(profile?.look || ""), dress: profile?.dress || null });
  }

  async openCode({ ttlMs, person, kind } = {}) {
    return this.call("POST", "/pair/open", { ...(ttlMs ? { ttlMs } : {}), ...(person ? { person } : {}), ...(kind ? { kind } : {}) });
  }

  async noticesKey() {
    return this.call("GET", "/notices/key");
  }

  async takeNotices(subscription, wants) {
    return this.call("POST", "/notices", { ...subscription, wants });
  }

  async takeCallOff(seatId, id) {
    return this.call("DELETE", `/seats/${seatId}/calls/${id}`);
  }

  async dropNotices() {
    return this.call("DELETE", "/notices");
  }

  write(seatId, event, sending = {}) { return this.withSeatKey(seatId, (key) => this.writeNow(seatId, key, event, sending)); }

  async writeNow(seatId, { keyId, raw }, event, { wake = "", notice = null, call = null }) {
    const seat = this.seats.get(seatId);
    const kept = this.held(seatId);
    const seq = Math.max(kept.lastSeq || 0, seat.lastSeq || 0) + 1;
    const box = await encrypt(raw, aadOf({ seat: seatId, lane: "events", seq, keyId }), bytesOf(JSON.stringify(event)));
    const entry = { seat: seatId, lane: "events", seq, keyId, nonce: box.nonce, ct: box.ct, by: this.fingerprint };
    entry.sig = await signEntry(this.signer.privateKey, entry);
    let body = entry;
    if (wake) {
      body = { ...entry, wake, ...(call ? { call } : {}) };
      if (notice) {
        const sealed = await encrypt(raw, aadOf({ seat: seatId, lane: "notice", seq, keyId }), bytesOf(JSON.stringify(notice)));
        body.notice = { keyId, nonce: sealed.nonce, ct: sealed.ct };
      }
    }
    try {
      const said = await this.call("POST", `/seats/${seatId}/events`, body);
      seat.lastSeq = said.lastSeq;
      this.takeEvent(seatId, { ...entry, at: Date.now() }, event);
      return said;
    } catch (wrong) {
      if (wrong.status === 409 && Number.isFinite(wrong.answer?.lastSeq)) {
        kept.lastSeq = wrong.answer.lastSeq;
        seat.lastSeq = wrong.answer.lastSeq;
        return this.write(seatId, event, { wake, notice, call });
      }
      throw wrong;
    }
  }

  intend(seatId, intent) { return this.withSeatKey(seatId, (key) => this.intendNow(seatId, key, intent)); }

  async intendNow(seatId, { keyId, raw }, intent) {
    const kept = this.held(seatId);
    const mine = kept.intents.filter((one) => one.by === this.fingerprint);
    const seq = Math.max(kept.myIntent || 0, ...mine.map((one) => Number(one.seq) || 0)) + 1;
    const box = await encrypt(raw, aadOf({ seat: seatId, lane: "intents", seq: `${this.fingerprint}:${seq}`, keyId }), bytesOf(JSON.stringify(intent)));
    const entry = { seat: seatId, lane: "intents", seq, keyId, nonce: box.nonce, ct: box.ct, by: this.fingerprint };
    entry.sig = await signEntry(this.signer.privateKey, entry);
    const said = await this.call("POST", `/seats/${seatId}/intents`, entry);
    kept.myIntent = seq;
    this.takeIntent(seatId, { ...entry, n: said.n, at: Date.now() }, intent);
    return said;
  }

  async share(seatId, fingerprint, { write = false } = {}) {
    await this.refreshPeople();
    const seat = await this.call("GET", `/seats/${seatId}`);
    const raw = this.keyFor(seatId, seat.keyId);
    if (!raw) throw new Error(`I hold no current key for ${seatId}`);
    const wraps = { [fingerprint]: await this.wrapFor(fingerprint, raw) };
    return this.call("POST", `/seats/${seatId}/grant`, { wraps, write });
  }

  async revoke(seatId, fingerprint) {
    await this.refreshPeople();
    const seat = await this.call("GET", `/seats/${seatId}`);
    const raw = newSeatKey();
    const keyId = await keyIdOf(raw);
    const wraps = {};
    for (const reader of seat.readers.filter((one) => one !== fingerprint)) {
      wraps[reader] = reader === this.fingerprint ? await seal(this.rawAgreer, raw) : await this.wrapFor(reader, raw);
    }
    const said = await this.call("POST", `/seats/${seatId}/keys`, { keyId, wraps, revoke: fingerprint });
    this.keepKey(seatId, keyId, raw);
    this.seats.set(seatId, said);
    if (this.trust) await this.mark(seatId, { keyId, sealed: this.trust.seals });
    await this.persist();
    return said;
  }

  turnKey(seatId) {
    if (!this.turning.has(seatId)) this.turning.set(seatId, this.turnNow(seatId).finally(() => this.turning.delete(seatId)));
    return this.turning.get(seatId);
  }

  async turnNow(seatId) {
    const raw = newSeatKey();
    const keyId = await keyIdOf(raw);
    this.keepKey(seatId, keyId, raw);
    await this.persist();
    const said = await this.call("POST", `/seats/${seatId}/keys`, { keyId, wraps: await this.wrapForMates(raw) });
    this.seats.set(seatId, said);
    const { sealed = false, done = false } = this.marks[seatId] || {};
    await this.mark(seatId, { keyId, sealed: this.trust.seals, done: sealed && done });
  }

  async mark(seatId, { keyId, sealed, done = false }) {
    this.marks[seatId] = { keyId, sealed, done };
    await this.saveMarks();
  }

  saveMarks() { return this.store.set(MARKS_KEY, this.marks); }

  isDone(view) {
    const mark = this.marks[view.id];
    return !!mark?.done && mark.keyId === view.keyId && (!mark.stale || !!view.closedAt);
  }

  async turnAll() {
    for (const mark of Object.values(this.marks)) mark.stale = true;
    await this.saveMarks();
  }

  async forgetKeysBut(seatId, keyId) {
    const held = this.seatKeys.get(seatId);
    if (!held?.has(keyId) || held.size === 1) return;
    this.seatKeys.set(seatId, new Map([[keyId, held.get(keyId)]]));
    await this.persist();
  }

  async olderFor(seatId, keyId, agreer) {
    const older = {};
    for (const [id, raw] of this.seatKeys.get(seatId) || []) if (id !== keyId) older[id] = await seal(agreer, raw);
    return older;
  }

  async disown(seatId) {
    this.here.delete(seatId);
    if (!this.marks[seatId]) return;
    delete this.marks[seatId];
    await this.saveMarks();
    if (this.seats.has(seatId)) await this.takeSeat(this.seats.get(seatId));
  }

  async askBirth(to, mission) {
    await this.refreshPeople();
    const target = this.people.find((one) => one.fingerprint === to);
    if (!target?.agreer) throw new Error(`I do not know a device ${to}`);
    const id = hexOf(random(16));
    const box = await seal(fromB64(target.agreer), bytesOf(JSON.stringify(mission)));
    const said = await this.call("POST", "/births", { id, to, box });
    this.births.set(id, { id, to, mission, at: said.at || Date.now(), answer: null });
    return { id, online: !!said.online };
  }

  async answerBirth(birth, said) {
    if (!this.people.some((one) => one.fingerprint === birth.from)) await this.refreshPeople();
    const asker = this.people.find((one) => one.fingerprint === birth.from);
    if (!asker?.agreer) throw new Error(`I do not know a device ${birth.from}`);
    const box = await seal(fromB64(asker.agreer), bytesOf(JSON.stringify(this.trusts(asker) ? said : { error: NOT_LET_IN })));
    return this.call("POST", `/births/${birth.id}/done`, { box });
  }

  async ask(to, kind, payload, { timeoutMs = 15000 } = {}) {
    if (!this.people.some((one) => one.fingerprint === to)) await this.refreshPeople();
    const target = this.people.find((one) => one.fingerprint === to);
    if (!target?.agreer) throw new Error(`I do not know a device ${to}`);
    const id = hexOf(random(16));
    const box = await seal(fromB64(target.agreer), bytesOf(JSON.stringify(payload ?? {})));
    let settle = null;
    const answer = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    const held = { id, to, kind, at: Date.now(), reading: false, resolve: settle.resolve, reject: settle.reject, timer: null };
    this.asks.set(id, held);
    let said;
    try { said = await this.call("POST", "/asks", { id, to, kind, box }); }
    catch (wrong) { this.asks.delete(id); throw wrong; }
    if (this.asks.has(id)) {
      held.timer = setTimeout(() => {
        this.asks.delete(id);
        held.reject(new Error(said.online ? "the computer did not answer in time" : "your computer is not listening right now"));
      }, timeoutMs);
    }
    return answer;
  }

  async whyNot(view, path) {
    if (!this.trust) return "";
    if (!this.people.some((one) => one.fingerprint === view.from)) await this.refreshPeople();
    const from = this.people.find((one) => one.fingerprint === view.from);
    if (!from || !this.trusts(from)) return NOT_LET_IN;
    if (!view.proof) return this.trust.seals ? NOT_PROVED : "";
    const said = await this.trust.bodyProvedBy(from, { proof: view.proof, body: `${view.proof.head}${view.box.ct}${view.proof.tail}`, path, audience: this.audience });
    const same = said?.id === view.id && said.to === this.fingerprint && String(said.kind || "") === String(view.kind || "") && ["epk", "nonce", "ct"].every((part) => said.box?.[part] === view.box[part]);
    return same ? "" : NOT_PROVED;
  }

  async answerAsk(ask, payload) {
    if (!this.people.some((one) => one.fingerprint === ask.from)) await this.refreshPeople();
    const asker = this.people.find((one) => one.fingerprint === ask.from);
    if (!asker?.agreer) throw new Error(`I do not know a device ${ask.from}`);
    const box = await seal(fromB64(asker.agreer), bytesOf(JSON.stringify(this.trusts(asker) ? payload ?? {} : { error: NOT_LET_IN, waiting: true })));
    return this.call("POST", `/asks/${ask.id}/answer`, { box });
  }

  async takeAsk(view) {
    if (view.to === this.fingerprint && !view.done && view.box) {
      const why = await this.whyNot(view, "/asks");
      if (why) return void (await this.answerAsk(view, { error: why }).catch(() => {}));
      let payload = null;
      try { payload = await this.openBox(view.box); } catch { return; }
      for (const ear of this.ears) ear({ kind: "ask", id: view.id, from: view.from, at: askedAt(view), ask: view.kind, payload });
    }
    if (view.from === this.fingerprint && view.done) {
      const held = this.asks.get(view.id);
      if (!held || held.reading) return;
      held.reading = true;
      let answer;
      try {
        const got = await this.call("GET", `/asks/${view.id}/answer`);
        answer = await this.openBox(got.box);
      } catch (wrong) { answer = { error: wrong.message }; }
      clearTimeout(held.timer);
      this.asks.delete(view.id);
      if (answer && answer.error) held.reject(Object.assign(new Error(answer.error), { waiting: !!answer.waiting }));
      else held.resolve(answer);
      for (const ear of this.ears) ear({ kind: "ask-done", id: view.id, ask: view.kind });
    }
  }

  async pullAsks() {
    const said = await this.call("GET", "/asks");
    for (const view of said.asks || []) await this.takeAsk(view);
  }

  async openBox(box) {
    return JSON.parse(textOf(await open(this.agreer.privateKey, this.rawAgreer, box)));
  }

  async takeBirth(view) {
    if (view.to === this.fingerprint && !view.done) {
      const why = await this.whyNot(view, "/births");
      if (why) return void (await this.answerBirth(view, { error: why }).catch(() => {}));
      let mission = null;
      try { mission = await this.openBox(view.box); } catch { return; }
      for (const ear of this.ears) ear({ kind: "birth", id: view.id, from: view.from, fromKind: view.fromKind || "", at: askedAt(view), mission });
    }
    if (view.from === this.fingerprint && view.done) {
      const asked = this.births.get(view.id);
      if (!asked || asked.answer) return;
      let answer;
      try { answer = await this.openBox(view.done.box); } catch { answer = { error: "the answer came sealed with a key this device does not have" }; }
      asked.answer = answer;
      for (const ear of this.ears) ear({ ...answer, kind: "birth-done", id: view.id, job: answer.id || "", at: view.done.at });
    }
  }

  async pullBirths() {
    const said = await this.call("GET", "/births");
    for (const view of said.births || []) await this.takeBirth(view);
  }

  takePresence({ fingerprint, online }) {
    const one = this.people.find((each) => each.fingerprint === fingerprint);
    if (one) one.online = !!online;
    for (const seat of this.seats.values()) if (seat.runner === fingerprint) seat.online = !!online;
  }

  putBlob(seatId, bytes) { return this.withSeatKey(seatId, (key) => this.blobNow(seatId, key, bytes)); }

  async blobNow(seatId, { keyId, raw }, bytes) {
    const box = await encrypt(raw, aadOf({ seat: seatId, lane: "blob", seq: 0, keyId }), bytes);
    const id = hexOf(await sha256(bytesOf(box.ct))).slice(0, 32);
    await this.call("POST", `/seats/${seatId}/blobs`, { id, keyId, nonce: box.nonce, ct: box.ct });
    return id;
  }

  dropBlob(seatId, id) { return this.call("DELETE", `/seats/${seatId}/blobs/${id}`); }

  async getBlob(seatId, id) {
    const box = await this.call("GET", `/seats/${seatId}/blobs/${id}`);
    const raw = this.keyFor(seatId, box.keyId);
    if (!raw) return null;
    return decrypt(raw, aadOf({ seat: seatId, lane: "blob", seq: 0, keyId: box.keyId }), box);
  }

  async openEntry(seatId, entry) {
    const raw = this.keyFor(seatId, entry.keyId);
    if (!raw) return { locked: true };
    const seqForAad = entry.lane === "intents" ? `${entry.by}:${entry.seq}` : entry.seq;
    try {
      const plain = await decrypt(raw, aadOf({ seat: seatId, lane: entry.lane, seq: seqForAad, keyId: entry.keyId }), entry);
      return { value: JSON.parse(textOf(plain)) };
    } catch {
      return { locked: true, tampered: true };
    }
  }

  async takeSeat(view) {
    if (view.gone) {
      this.seats.delete(view.id);
      this.replica.delete(view.id);
      this.earlier.delete(view.id);
      this.seatKeys.delete(view.id);
      delete this.cursors[view.id];
      for (const ear of this.ears) ear({ kind: "seat-gone", seat: view.id });
      return;
    }
    this.seats.set(view.id, view);
    await this.unwrap(view.id, view.wraps);
    let kept = this.held(view.id);
    if (view.bornAt && kept.bornAt && kept.bornAt !== view.bornAt) {
      this.replica.set(view.id, { ...emptyReplica() });
      this.earlier.delete(view.id);
      kept = this.replica.get(view.id);
      this.cursors[view.id] = { events: 0, intents: 0 };
      for (const ear of this.ears) ear({ kind: "seat-reborn", seat: view.id });
    }
    kept.bornAt = view.bornAt || kept.bornAt;
    if (view.draft) await this.takeDraft(view.id, view.draft);
    if (view.title) {
      const raw = this.keyFor(view.id, view.title.keyId);
      if (raw) {
        try { kept.title = textOf(await decrypt(raw, aadOf({ seat: view.id, lane: "title", seq: 0, keyId: view.title.keyId }), view.title)); } catch {}
      }
    }
    for (const lane of ["name", "parent", "place"]) {
      const text = await this.readLane(view.id, lane, view[lane]);
      if (text !== null) kept[lane] = text;
    }
    if (!this.cursors[view.id]) this.cursors[view.id] = { events: 0, intents: 0 };
  }

  takeEvent(seatId, entry, value, extra = {}) {
    const kept = this.held(seatId);
    const old = entry.seq <= (kept.lastSeq || 0);
    if (old && this.lean) return false;
    if (old && (entry.seq < (kept.gapBefore || 0) || kept.events.some((one) => one.seq === entry.seq))) return false;
    if (!this.lean) {
      kept.events.push({ ...withoutCiphertext(entry), value, ...extra });
      const dropped = keepRecent(kept);
      this.earlier.get(seatId)?.events.push(...dropped);
    }
    kept.lastSeq = Math.max(kept.lastSeq || 0, entry.seq);
    if (extra.locked) kept.locked += 1;
    this.cursors[seatId] = { ...(this.cursors[seatId] || { intents: 0 }), events: Math.max(this.cursors[seatId]?.events || 0, entry.seq) };
    for (const ear of this.ears) ear({ kind: "event", seat: seatId, entry, value, ...extra });
    return true;
  }

  takeIntent(seatId, entry, value, extra = {}) {
    const kept = this.held(seatId);
    if (kept.intents.some((one) => one.by === entry.by && one.seq === entry.seq)) return false;
    kept.intents.push({ ...entry, intent: value, mine: entry.by === this.fingerprint, ...extra });
    if (kept.intents.length > 400) kept.intents.splice(0, kept.intents.length - 400);
    kept.lastIntent = Math.max(kept.lastIntent || 0, entry.n || 0);
    this.cursors[seatId] = { ...(this.cursors[seatId] || { events: 0 }), intents: Math.max(this.cursors[seatId]?.intents || 0, entry.n || 0) };
    for (const ear of this.ears) ear({ kind: "intent", seat: seatId, entry, value, ...extra });
    return true;
  }

  async absorb(seatId, entry) {
    const opened = await this.openEntry(seatId, entry);
    if (entry.lane === "events") return this.takeEvent(seatId, entry, opened.value, opened.locked ? { locked: true } : {});
    return this.takeIntent(seatId, entry, opened.value, opened.locked ? { locked: true } : {});
  }

  startOf(seatId) {
    return this.earlier.get(seatId)?.start ?? this.replica.get(seatId)?.gapBefore ?? 0;
  }

  hasEarlier(seatId) {
    return this.startOf(seatId) > 1 && !this.earlier.get(seatId)?.over;
  }

  threadOf(seatId) {
    const kept = this.replica.get(seatId);
    if (!kept) return null;
    const start = this.startOf(seatId);
    const before = this.earlier.get(seatId)?.events;
    const events = before ? inOrder([...before, ...kept.events]) : kept.events;
    if (start <= 1) return { ...kept, events, gapBefore: 0, more: false };
    const since = (events.find((one) => one.seq >= start)?.at || 0) - ECHO_SLACK_MS;
    return { ...kept, events, intents: kept.intents.filter((one) => (one.at || 0) >= since), gapBefore: start, more: this.hasEarlier(seatId) };
  }

  async readEarlier(seatId, limit = EARLIER_PAGE) {
    if (!this.hasEarlier(seatId)) return false;
    const back = this.earlier.get(seatId) || { events: [], start: this.startOf(seatId), over: false };
    this.earlier.set(seatId, back);
    const { start } = back;
    const page = await this.call("GET", `/seats/${seatId}/events?before=${start}&limit=${limit}`);
    const found = [];
    for (const entry of page.events.filter((one) => one.seq < start)) {
      const { value, locked } = await this.openEntry(seatId, entry);
      found.push({ ...withoutCiphertext(entry), value, ...(locked ? { locked } : {}) });
    }
    if (this.earlier.get(seatId) !== back || back.start !== start) return false;
    back.events = [...found, ...back.events];
    back.start = found[0]?.seq ?? start;
    back.over = !found.length || back.start <= (page.firstSeq || 1);
    return found.length > 0;
  }

  settled(view) {
    if (!this.trust) return true;
    const mark = this.marks[view.id];
    return mark ? mark.keyId === view.keyId && (!mark.sealed || mark.done) && !mark.stale : !this.trust.seals;
  }

  async welcomeMates() {
    for (const [seatId, view] of this.seats) {
      const raw = this.keyFor(seatId, view.keyId);
      if (view.runner !== this.fingerprint || view.closedAt || !raw || !this.settled(view)) continue;
      for (const mate of this.mates().filter((one) => !view.readers.includes(one.fingerprint))) {
        const agreer = fromB64(mate.agreer);
        await this.call("POST", `/seats/${seatId}/grant`, { wraps: { [mate.fingerprint]: await seal(agreer, raw) }, older: { [mate.fingerprint]: await this.olderFor(seatId, view.keyId, agreer) }, write: true });
      }
    }
  }

  async sync() {
    const said = await this.refreshPeople();
    const listed = new Set(said.seats.map((view) => view.id));
    const known = this.lean ? [...this.seats.keys()] : [...new Set([...this.seats.keys(), ...this.replica.keys()])];
    for (const id of known) {
      if (!listed.has(id)) await this.takeSeat({ id, gone: true });
    }
    for (const view of said.seats) await this.takeSeat(view);
    for (const view of said.seats) await this.catchUp(view);
    if (this.births.size) await this.pullBirths().catch(() => {});
    if (this.asks.size) await this.pullAsks().catch(() => {});
    await this.welcomeMates();
    await this.persist();
    return this.replica;
  }

  async catchUp(view) {
    const cursor = this.cursors[view.id] || { events: 0, intents: 0 };
    const kept = this.held(view.id);
    if (view.lastSeq > cursor.events) {
      let from = cursor.events;
      const start = Math.max(from, (Number(view.firstSeq) || 1) - 1, this.lean ? 0 : view.lastSeq - EVENTS_KEPT);
      if (start > from) {
        if (!this.lean) {
          const dropped = kept.events;
          kept.events = [];
          carryLasting(kept, dropped);
          this.earlier.delete(view.id);
        }
        kept.gapBefore = start + 1;
        from = start;
      }
      const page = await this.call("GET", `/seats/${view.id}/events?from=${from}`);
      for (const entry of page.events) await this.absorb(view.id, entry);
    }
    if (view.lastIntent > cursor.intents) {
      const page = await this.call("GET", `/seats/${view.id}/intents?from=${cursor.intents}`);
      for (const entry of page.intents) await this.absorb(view.id, entry);
    }
  }

  listen(ear) {
    if (ear) this.ears.add(ear);
    if (this.stream) return () => { this.ears.delete(ear); };
    let leaving = false;
    let attempt = 0;
    let controller = null;
    let wakeEarly = null;
    let fellBack = false;
    const nap = (ms) => new Promise((wake) => { wakeEarly = wake; setTimeout(wake, ms); }).then(() => { wakeEarly = null; });
    const knock = async (signal) => {
      const cursors = JSON.stringify(this.cursors);
      if (this.streamByPost) {
        const headers = await this.signed("POST", "/stream", cursors);
        return this.fetchImpl(`${this.host}/stream`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: cursors, signal });
      }
      const path = `/stream?cursors=${encodeURIComponent(btoa(cursors))}`;
      const headers = await this.signed("GET", path);
      return this.fetchImpl(`${this.host}${path}`, { headers, signal });
    };
    const dial = async () => {
      while (!leaving) {
        controller = new AbortController();
        const stalled = setInterval(() => { if (Date.now() - this.lastFrameAt > this.stallMs) controller.abort(); }, Math.min(STALL_CHECK_MS, this.stallMs));
        stalled.unref?.();
        try {
          this.lastFrameAt = Date.now();
          const response = await knock(controller.signal);
          if (!response.ok) {
            const answer = await response.json().catch(() => ({}));
            if (answer.error === "off the clock" && Number.isFinite(answer.serverAt)) this.clockOffset = answer.serverAt - Date.now();
            if (this.streamByPost && (response.status === 404 || response.status === 405)) { this.streamByPost = false; fellBack = true; }
            throw new Error(answer.error || `stream answered ${response.status}`);
          }
          this.heardFrom(response);
          const upAt = Date.now();
          for (const one of this.ears) one({ kind: "state", up: true });
          await this.readFrames(response.body).finally(() => { if (Date.now() - upAt >= STABLE_AFTER_MS) attempt = 0; });
        } catch (wrong) {
          this.lastStreamWhy = wrong.message;
          for (const one of this.ears) one({ kind: "warning", message: wrong.message });
        }
        clearInterval(stalled);
        for (const one of this.ears) one({ kind: "state", up: false });
        if (leaving) break;
        if (fellBack) { fellBack = false; continue; }
        attempt += 1;
        await nap(retryDelay(attempt));
      }
    };
    this.stream = {
      stop: () => { leaving = true; controller?.abort(); this.stream = null; },
      redial: () => { attempt = 0; controller?.abort(); wakeEarly?.(); }
    };
    dial();
    return () => { this.ears.delete(ear); if (!this.ears.size) this.stream?.stop(); };
  }

  wake() {
    this.stream?.redial();
  }

  async readFrames(body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      this.lastFrameAt = Date.now();
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        await this.takeFrame(frame);
      }
    }
  }

  async takeFrame(frame) {
    let kind = "";
    let data = "";
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) kind = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!kind || kind === "ping") return;
    let body = null;
    try { body = JSON.parse(data); } catch { return; }
    if (kind === "seat") {
      const known = this.seats.has(body.id);
      await this.takeSeat(body);
      if (!body.gone && !known) await this.catchUp(body).catch(() => {});
      for (const ear of this.ears) ear({ kind: "seat", seat: body.id, view: body });
    }
    else if (kind === "draft") await this.takeDraft(body.seat, body.draft);
    else if (kind === "event") await this.absorb(body.seat, body.entry);
    else if (kind === "intent") await this.absorb(body.seat, body.entry);
    else if (kind === "caught-up") { await this.welcomeMates().catch(() => {}); await this.persist(); for (const ear of this.ears) ear({ kind: "caught-up" }); }
    else if (kind === "roster") {
      await this.refreshPeople().catch(() => {});
      await this.welcomeMates().catch(() => {});
      for (const ear of this.ears) ear({ ...body, kind: "roster" });
    }
    else if (kind === "revoked") { for (const ear of this.ears) ear({ kind: "revoked" }); this.stream?.stop(); }
    else if (kind === "birth" || kind === "birth-done") await this.takeBirth(body);
    else if (kind === "ask" || kind === "ask-done") await this.takeAsk(body);
    else if (kind === "presence") { this.takePresence(body); for (const ear of this.ears) ear({ ...body, kind: "presence" }); }
    else for (const ear of this.ears) ear({ ...body, kind });
  }
}
