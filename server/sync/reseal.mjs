import { aadOf, decrypt, encrypt, signEntry } from "./crypto.mjs";

export const BATCH_BYTES = 1 << 20;
export const PASSES = 4;
export const BLOB_REST_MS = 50;

const LANES_OF = { events: "seq", intents: "n" };
const seqOf = (lane, entry) => (lane === "intents" ? `${entry.by}:${entry.seq}` : entry.seq);

export function createReseal({ device, log = () => {}, restMs = BLOB_REST_MS, going = () => true }) {
  const rest = () => new Promise((done) => setTimeout(done, restMs));
  const put = (id, body) => device.call("POST", `/seats/${id}/reseal`, body);

  async function again(id, lane, seq, box, to) {
    const raw = device.keyFor(id, box.keyId);
    if (!raw) return null;
    try {
      const plain = await decrypt(raw, aadOf({ seat: id, lane, seq, keyId: box.keyId }), box);
      return { keyId: to.keyId, ...(await encrypt(to.raw, aadOf({ seat: id, lane, seq, keyId: to.keyId }), plain)) };
    } catch { return null; }
  }

  async function sealEntry(id, lane, entry, to) {
    const box = await again(id, lane, seqOf(lane, entry), entry, to);
    if (!box) return null;
    const next = { seat: id, lane, seq: entry.seq, ...box, by: entry.by };
    return { ...next, was: entry.nonce, [LANES_OF[lane]]: entry[LANES_OF[lane]], sig: await signEntry(device.signer.privateKey, next) };
  }

  async function sealLog(id, lane, to) {
    const { [lane]: entries } = await device.call("GET", `/seats/${id}/${lane}?from=0`);
    let batch = [];
    let size = 0;
    const flush = async () => {
      if (batch.length) await put(id, { [lane]: batch });
      batch = [];
      size = 0;
    };
    for (const entry of entries.filter((one) => one.keyId !== to.keyId)) {
      if (!going()) return;
      const next = await sealEntry(id, lane, entry, to);
      if (!next) continue;
      if (size + next.ct.length > BATCH_BYTES) await flush();
      batch.push(next);
      size += next.ct.length;
    }
    await flush();
  }

  async function sealBlobs(id, blobs, to) {
    for (const blob of blobs) {
      if (!going()) return;
      const box = await again(id, "blob", 0, await device.call("GET", `/seats/${id}/blobs/${blob}`), to);
      if (box) await put(id, { blobs: [{ id: blob, ...box }] });
      await rest();
    }
  }

  async function sealLanes(id, lanes, to) {
    const next = {};
    for (const [lane, was] of Object.entries(lanes)) {
      const box = await again(id, lane, 0, was, to);
      if (box) next[lane] = { ...box, ...(was.at ? { at: was.at } : {}) };
    }
    if (Object.keys(next).length) await put(id, { lanes: next });
  }

  async function sealSeat(id) {
    const to = await device.writerKey(id);
    let left = 0;
    for (let pass = 0; pass < PASSES; pass += 1) {
      const old = await device.call("GET", `/seats/${id}/reseal`);
      if (old.keyId !== to.keyId) return false;
      if (old.events) await sealLog(id, "events", to);
      if (old.intents) await sealLog(id, "intents", to);
      await sealBlobs(id, old.blobs, to);
      await sealLanes(id, old.lanes, to);
      if (!going()) return false;
      ({ left } = await device.call("DELETE", `/seats/${id}/reseal`));
      if (!left) break;
    }
    if (!left) await device.forgetKeysBut(id, to.keyId);
    if (left) log(`sync: ${id} keeps ${left} old thing(s) this computer has no key for`);
    const mark = device.marks[id];
    if (mark?.keyId !== to.keyId || mark.stale) return false;
    await device.mark(id, { keyId: to.keyId, sealed: true, done: true });
    return true;
  }

  const wasDone = (id) => !!device.marks[id]?.sealed && device.marks[id].done;

  const waiting = () => [...device.seats.values()]
    .filter((view) => view.runner === device.fingerprint && !device.isDone(view))
    .sort((a, b) => (a.closedAt ? 1 : 0) - (b.closedAt ? 1 : 0) || (b.at || 0) - (a.at || 0))
    .map((view) => view.id);

  return {
    waiting,
    sealSeat,

    async run() {
      if (!device.trust || !device.seals) return 0;
      const ids = waiting();
      let done = 0;
      for (const id of ids) {
        if (!going()) break;
        try { if (wasDone(id)) await device.writerKey(id); else if (await sealSeat(id)) done += 1; } catch (wrong) { log(`sync: ${id} did not take its new key: ${wrong.message}`); }
      }
      if (done) {
        log(`sync: ${done} chat(s) changed key, and the old keys left the server`);
        await device.welcomeMates().catch(() => {});
      }
      return done;
    }
  };
}
