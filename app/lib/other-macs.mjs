import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { checkCodeOf, fingerprintOf, fromB64 } from "../../server/sync/crypto.mjs";
import { Device } from "../../server/sync/device.mjs";
import { createLanes, joinEnds } from "../../server/sync/lanes.mjs";
import { replaceFile } from "../../server/sync/replace-file.mjs";
import { fileStore } from "../../server/sync/store.mjs";
import { callWire } from "../../server/sync/wire.mjs";
import { openLinkSocket } from "./link-socket.mjs";
import relay from "../main/relay.js";

export const MACS_DIR = "macs";
export const MAC_ID = /^[a-f0-9]{12}$/;
export const STEP_MS = 20000;
export const WAITING_MS = 3000;
export const WAITING_FRESH_MS = 15 * 60 * 1000;
export const RETRY_FIRST_MS = 1000;
export const RETRY_CEILING_MS = 30000;
export const LINK_PATIENCE_MS = 10000;
const GONE = new Set([401, 403]);
const quiet = () => {};

export const macIdOf = (fingerprint) => createHash("sha256").update(String(fingerprint)).digest("hex").slice(0, 12);

export function addressIn(text) {
  const said = String(text || "").trim();
  const link = /https?:\/\/[^\s"'<>]+/i.exec(said)?.[0];
  if (link) {
    let url;
    try { url = new URL(link); } catch { return { address: "", code: "" }; }
    return { address: url.origin, code: codeIn(url.searchParams.get("code") || new URLSearchParams(url.hash.slice(1)).get("code") || "") };
  }
  const bare = /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/i.exec(said)?.[0];
  return { address: bare ? `https://${bare.toLowerCase()}` : "", code: "" };
}

export const codeIn = (text) => String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);

const safeAddress = (address) => {
  let url;
  try { url = new URL(address); } catch { return ""; }
  const here = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  return url.protocol === "https:" || (url.protocol === "http:" && here) ? url.origin : "";
};

export function createOtherMacs({ home, machineName = () => "mac", fetchImpl = globalThis.fetch, openSocket = openLinkSocket, now = () => Date.now(), log = () => {}, onChange = quiet }) {
  const root = join(home, MACS_DIR);
  const macs = new Map();
  let stopped = false;

  const dirOf = (id) => join(root, id);
  const bookOf = (id) => join(dirOf(id), "mac.json");
  const socketOf = (id) => relay.socketPathFor({ home: dirOf(id) });

  function set(one, state, why = "") {
    if (one.state === state && one.why === why) return;
    one.state = state;
    one.why = why;
    if (state === "up") one.upAt = now();
    log(`screen: the other computer ${one.id} is ${state}${why ? ` — ${why}` : ""}`);
    onChange();
  }

  function later(one, ms) {
    clearTimeout(one.timer);
    if (stopped || one.gone) return;
    one.timer = setTimeout(() => dial(one), ms);
    one.timer.unref?.();
  }

  const answerThose = (one, wrong = null) => { for (const asking of one.waiting.splice(0)) asking(wrong); };

  async function dial(one) {
    if (stopped || one.gone || one.lanes || one.dialing) return;
    one.dialing = true;
    clearTimeout(one.timer);
    let socket = null;
    try {
      const id = randomBytes(16).toString("hex");
      const opened = await openSocket(one.device, id);
      socket = opened.socket;
      const { texts } = opened;
      const { host, signer } = one.book;
      const wire = callWire({ link: id, audience: one.device.audience, caller: one.device.fingerprint, host, signer: one.device.signer.privateKey, hostSigner: signer });
      if ((await texts.next(STEP_MS))?.t !== "up") throw new Error("the server did not put the two computers together");
      socket.send(JSON.stringify(wire.hello));
      const said = await texts.next(STEP_MS);
      if (said?.t === "no") {
        texts.stop();
        socket.close();
        set(one, said.why === "off" ? "off" : "waiting");
        answerThose(one, new Error("the other computer did not let this one in"));
        return later(one, now() - one.book.at < WAITING_FRESH_MS ? WAITING_MS : RETRY_CEILING_MS);
      }
      const { proof, sealer } = await wire.finish(said);
      const lanes = createLanes({
        send: (piece) => { if (socket.readyState === 1) socket.send(sealer.seal(piece)); },
        onWrong: () => socket.terminate()
      });
      socket.on("message", (data, binary) => {
        if (!binary) return;
        try { lanes.take(sealer.open(data)); } catch { socket.terminate(); }
      });
      socket.send(JSON.stringify(proof));
      if ((await texts.next(STEP_MS))?.t !== "ready") throw new Error("the other computer did not take the link");
      texts.stop();
      if (one.gone || stopped || socket.readyState !== 1) throw new Error("the link closed");
      socket.on("close", () => {
        lanes.close();
        if (one.lanes !== lanes) return;
        one.lanes = null;
        one.link = null;
        set(one, "away");
        later(one, RETRY_FIRST_MS);
      });
      one.link = socket;
      one.lanes = lanes;
      one.tries = 0;
      set(one, "up");
      answerThose(one);
    } catch (wrong) {
      try { socket?.terminate(); } catch {}
      if (GONE.has(wrong.status) && !wrong.clock) {
        set(one, "gone", wrong.message);
        return answerThose(one, wrong);
      }
      set(one, "away", wrong.message);
      one.tries += 1;
      later(one, wrong.clock ? 0 : Math.min(RETRY_CEILING_MS, RETRY_FIRST_MS * 2 ** Math.min(one.tries, 5)));
    } finally {
      one.dialing = false;
    }
  }

  const linked = (one) => (one.lanes ? Promise.resolve() : new Promise((done, fail) => {
    const asking = (wrong) => { clearTimeout(timer); if (wrong) fail(wrong); else done(); };
    const timer = setTimeout(() => { one.waiting = one.waiting.filter((each) => each !== asking); fail(new Error("the other computer is not answering")); }, LINK_PATIENCE_MS);
    one.waiting.push(asking);
    dial(one);
  }));

  function listen(one) {
    const path = socketOf(one.id);
    rmSync(path, { force: true });
    const door = createServer({ allowHalfOpen: true }, async (socket) => {
      socket.on("error", quiet);
      try {
        await linked(one);
        joinEnds(socket, one.lanes.open());
      } catch { socket.destroy(); }
    });
    door.on("error", (wrong) => set(one, "away", wrong.message));
    door.listen(path, () => { if (!relay.isNamedPipe(path)) { try { chmodSync(path, 0o600); } catch {} } });
    one.door = door;
  }

  async function take(id) {
    const book = JSON.parse(readFileSync(bookOf(id), "utf8"));
    const device = await Device.restore({ name: machineName(), store: fileStore(dirOf(id)), fetchImpl });
    if (!device?.host || !book.host || !book.signer) throw new Error("its keys are not here any more");
    const check = await checkCodeOf(device.rawSigner, device.rawAgreer, fromB64(book.signer));
    const one = { id, book, device, check, state: "away", why: "", tries: 0, timer: null, lanes: null, link: null, door: null, waiting: [], dialing: false, gone: false, upAt: 0 };
    macs.set(id, one);
    listen(one);
    dial(one);
    return one;
  }

  function letGo(one) {
    one.gone = true;
    clearTimeout(one.timer);
    macs.delete(one.id);
    answerThose(one, new Error("that computer is not here any more"));
    one.lanes?.close();
    try { one.link?.terminate(); } catch {}
    try { one.door?.close(); } catch {}
  }

  const viewOf = (one) => ({ id: one.id, name: one.book.name, server: one.book.server, state: one.state, why: one.why, check: one.state === "waiting" ? one.check : "", upAt: one.upAt, socket: socketOf(one.id) });

  return {
    list: () => [...macs.values()].map(viewOf),

    async start() {
      if (!existsSync(root)) return;
      for (const id of readdirSync(root).filter((name) => MAC_ID.test(name) && existsSync(bookOf(name)))) {
        await take(id).catch((wrong) => log(`screen: the other computer in ${id} does not open — ${wrong.message}`));
      }
    },

    async pair({ address, code }) {
      const read = addressIn(address);
      const server = safeAddress(read.address);
      const typed = codeIn(code) || read.code;
      if (!server) return { error: "that is not the address of a server", reason: "address" };
      if (typed.length < 8) return { error: "the code has eight letters", reason: codeIn(code) ? "wrong-code" : "no-code" };
      const fresh = await Device.create({ name: machineName(), extractable: true, fetchImpl });
      let said;
      try { said = await fresh.pair(`${server}/sync`, typed); } catch (wrong) { return { error: wrong.message, reason: wrong.status === 401 ? "wrong-code" : wrong.status ? "refused" : "network" }; }
      if (said.kind !== "screen" || !said.host?.signer) return { error: "that code is not for another computer, or the server is out of date", reason: "not-a-computer" };
      if ((await fingerprintOf(fromB64(said.host.signer))) !== said.host.fingerprint) return { error: "the server sent a key that does not match the computer", reason: "refused" };
      const id = macIdOf(said.host.fingerprint);
      const before = macs.get(id);
      if (before) letGo(before);
      rmSync(dirOf(id), { recursive: true, force: true });
      mkdirSync(dirOf(id), { recursive: true, mode: 0o700 });
      fresh.store = fileStore(dirOf(id));
      await fresh.persist();
      const book = { host: said.host.fingerprint, signer: said.host.signer, name: String(said.host.name || "Mac").slice(0, 40), server, at: now() };
      replaceFile(bookOf(id), JSON.stringify(book), { mode: 0o600 });
      const one = await take(id);
      onChange();
      return { mac: viewOf(one) };
    },

    forget(id) {
      const one = macs.get(String(id || ""));
      if (!one) return { error: "that computer is not here" };
      letGo(one);
      rmSync(dirOf(one.id), { recursive: true, force: true });
      onChange();
      return { forgotten: true };
    },

    again(id) {
      const one = macs.get(String(id || ""));
      if (!one) return { error: "that computer is not here" };
      one.tries = 0;
      dial(one);
      return { ok: true };
    },

    stop() {
      stopped = true;
      for (const one of [...macs.values()]) letGo(one);
    }
  };
}
