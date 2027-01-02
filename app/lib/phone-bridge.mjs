import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { withAttachments } from "../../server/sync/attachments.mjs";
import { Device } from "../../server/sync/device.mjs";
import { createNames } from "../../server/sync/names.mjs";
import { createRunner } from "../../server/sync/runner.mjs";
import { fileStore } from "../../server/sync/store.mjs";
import { createTrust } from "../../server/sync/trust.mjs";
import { oneshot } from "../../server/bridge.mjs";
import { keepPhoneAttachment, phoneAttachmentPaths } from "./phone-attachments.mjs";
import { keepPhonePicture, phonePicturePaths } from "./phone-pictures.mjs";
import { keysOfPhone, onePerPhone } from "./phone-rows.mjs";

export const PHONE_DIR = "phone";
export const TICK_MS = 5000;
export const SEEN_KEPT = 500;
export const PLACES_KEPT = 500;
export const PLACES_FILE = "on-screen";
export const BUZZ_REST_MS = 60000;
export const BUZZ_ANSWERS = 4;
export const CALL_REST_MS = 5 * 60 * 1000;
export const CALL_CHARS = 400;

const NOT_TRAVELLING = "that chat is not travelling to the phone from this machine";
const offeredIn = (answers) => answers.map((one) => String(one).slice(0, 40)).filter(Boolean).slice(0, BUZZ_ANSWERS);

export const syncHostOf = (url) => `${String(url || "").replace(/\/+$/, "")}/sync`;

export function createPhoneBridge({
  home,
  identity,
  door,
  seats,
  parents = async () => [],
  profile = () => null,
  language = () => "en",
  enabled = async () => true,
  machineName = () => "mac",
  say = null,
  spawn = null,
  answer = null,
  pictureDir = "",
  draftOf = () => null,
  keepDraft = () => {},
  screens = null,
  log = () => {},
  now = () => Date.now(),
  fetchImpl = globalThis.fetch
} = {}) {
  let device = null;
  let runner = null;
  let enrolling = null;
  let lastWhy = "";
  let places = null;
  let names = null;
  let hush = null;
  const seen = new Map();
  const buzzed = new Map();
  const called = new Map();

  const kept = () => fileStore(join(home, PHONE_DIR));

  async function placesNow() {
    places ??= (await kept().get(PLACES_FILE)) || { on: [], off: [] };
    return places;
  }

  const deaf = () => { hush?.(); hush = null; };

  const hearLinks = (mine) => {
    deaf();
    if (screens) hush = mine.listen((said) => { if (said.kind === "link" && said.id && said.from) screens.take(mine, { id: said.id, from: said.from }); });
  };

  const complain = (why) => {
    if (why === lastWhy) return;
    lastWhy = why;
    if (why) log(why);
  };

  const openChat = spawn && (async ({ pictures = [], attachments = [], ...mission }, told) => {
    const shots = phonePicturePaths(pictureDir, pictures);
    if (shots.error) return shots;
    const files = phoneAttachmentPaths(pictureDir, attachments);
    if (files.error) return files;
    return spawn({ ...mission, prompt: withAttachments(mission.prompt, files.paths), ...(shots.paths.length ? { images: shots.paths } : {}) }, told);
  });

  const reply = answer && (async (kind, payload) => {
    if (kind === "picture" && pictureDir) return keepPhonePicture(pictureDir, payload);
    if (kind === "attachment" && payload?.check) return { chats: true };
    if (kind === "attachment" && pictureDir) return keepPhoneAttachment(pictureDir, payload);
    return answer(kind, payload);
  });

  async function ensureDevice() {
    const found = await door();
    if (!found?.url) { complain("phone: no server to hand the chats to yet"); return null; }
    const host = syncHostOf(found.url);
    if (device?.host === host && device.person) return device;
    if (enrolling) return enrolling;
    enrolling = (async () => {
      try {
        const store = kept();
        const fresh = await Device.fromIdentity({
          name: machineName(),
          secret: identity.secret,
          publicSsh: identity.publicSsh,
          store,
          trust: createTrust({ store, log }),
          fetchImpl,
          lean: true
        });
        await fresh.enroll(host, { kind: "mac" });
        device = fresh;
        complain("");
        log(`phone: this machine is enrolled at ${host} as ${fresh.fingerprint}`);
        return fresh;
      } catch (wrong) {
        complain(`phone: could not enroll this machine at ${host} — ${wrong.message}`);
        return null;
      } finally {
        enrolling = null;
      }
    })();
    return enrolling;
  }

  async function ensureRunner() {
    const mine = await ensureDevice();
    if (!mine) return null;
    if (runner?.running && runner.device === mine) return runner;
    deaf();
    runner?.stop();
    names = createNames({ store: kept() });
    const made = createRunner({
      device: mine,
      base: home,
      seats,
      parents,
      profile,
      language,
      seenAt: (name) => seen.get(name) || 0,
      places: placesNow,
      names,
      say: say || ((seat, cmd) => oneshot(join(home, "sock", `${seat}.sock`), cmd)),
      spawn: openChat,
      answer: reply,
      offerOf: answer && (() => answer("providers", {})),
      draftOf,
      keepDraft,
      log
    });
    made.device = mine;
    runner = made;
    try {
      await made.start();
      hearLinks(mine);
    } catch (wrong) {
      complain(`phone: the chats are not reaching the phone — ${wrong.message}`);
      made.stop();
      if (runner === made) runner = null;
      return null;
    }
    return made;
  }

  async function takesScreens(mine) {
    try {
      const response = await fetchImpl(`${mine.host}/hello`);
      return !!(await response.json()).screens;
    } catch { return false; }
  }

  async function readKeys() {
    const mine = await ensureDevice();
    if (!mine) return { error: lastWhy || "no server answered for the phones", devices: [] };
    try {
      const [said] = await Promise.all([mine.call("GET", "/roster"), mine.refreshPeople()]);
      const asking = new Map((await mine.trust.waiting()).map((one) => [one.fingerprint, one]));
      const rows = (said.devices || []).filter((one) => !one.revokedAt && (one.kind === "phone" || one.kind === "service" || one.kind === "screen" || asking.has(one.fingerprint)));
      const linked = new Set((screens?.open || []).map((one) => one.from));
      return { devices: rows.map((one) => ({ ...one, ...(one.kind === "screen" ? { online: linked.has(one.fingerprint) } : {}), waiting: asking.has(one.fingerprint), check: asking.get(one.fingerprint)?.check || "", changed: !!asking.get(one.fingerprint)?.changed })), check: await mine.checkCode() };
    } catch (wrong) { return { error: wrong.message, devices: [] }; }
  }

  return {
    get device() { return device; },
    get runner() { return runner; },

    chatId: (seat) => names?.idOf(seat) || seat,

    async tick() {
      if (!(await enabled())) {
        if (runner) { deaf(); screens?.stop(); runner.stop(); runner = null; log("phone: the phone switch is off, the chats stop travelling"); }
        return { running: false };
      }
      const made = await ensureRunner();
      return { running: !!made?.running, following: made?.following || [] };
    },

    async openCode(options = {}) {
      const mine = await ensureDevice();
      if (!mine) return { error: lastWhy || "no server to pair the phone with" };
      if (options.kind === "screen" && !(await takesScreens(mine))) return { error: "update the server first: this one does not open a computer from another one yet" };
      try { return await mine.openCode(options); } catch (wrong) { return { error: wrong.message }; }
    },

    async devices() {
      const said = await readKeys();
      return { ...said, devices: onePerPhone(said.devices) };
    },

    async revoke(fingerprint) {
      const mine = await ensureDevice();
      if (!mine) return { error: lastWhy || "no server answered for the phones" };
      const gone = keysOfPhone((await readKeys()).devices, String(fingerprint || ""));
      const dropped = [];
      for (const key of gone) screens?.cut(key);
      for (const key of gone) dropped.push(await mine.trust.drop(key));
      if (dropped.some(Boolean)) await mine.turnAll();
      try {
        for (const key of gone.slice(1)) await mine.call("POST", "/roster/revoke", { fingerprint: key });
        return await mine.call("POST", "/roster/revoke", { fingerprint: gone[0] });
      } catch (wrong) { return { error: wrong.message }; } finally { runner?.sealNow(); }
    },

    async waiting() { return device ? device.trust.waiting() : []; },

    async allow(fingerprint, check) {
      const mine = await ensureDevice();
      if (!mine) return { error: lastWhy || "no server answered for the phones" };
      try {
        await mine.refreshPeople();
        const said = await mine.trust.allow(String(fingerprint || ""), String(check || ""));
        if (said.allowed) await mine.welcomeMates().catch((wrong) => log(`phone: the new device has to wait for its keys: ${wrong.message}`));
        return said;
      } catch (wrong) { return { error: wrong.message }; }
    },

    async sendDraft(seat, text, at = Date.now()) {
      if (!runner?.running || !device?.seats.has(names.idOf(seat))) return { ok: false, error: "that chat is not on the hive yet" };
      try {
        await device.putDraft(names.idOf(seat), text, at);
        return { ok: true };
      } catch (wrong) { return { ok: false, error: wrong.message }; }
    },

    saw(seat, at) {
      const when = Date.parse(at);
      if (!Number.isFinite(when) || when <= (seen.get(seat) || 0)) return false;
      seen.delete(seat);
      seen.set(seat, Math.min(when, Date.now()));
      if (seen.size > SEEN_KEPT) seen.delete(seen.keys().next().value);
      return true;
    },

    async placed({ on = [], off = [], archived = [] } = {}) {
      const next = { on: on.slice(0, PLACES_KEPT), off: off.slice(0, PLACES_KEPT), archived: archived.slice(0, PLACES_KEPT) };
      if (JSON.stringify(next) === JSON.stringify(await placesNow())) return false;
      places = next;
      await kept().set(PLACES_FILE, next);
      if (runner?.running) runner.tellPlaces();
      return true;
    },

    async buzz(seat, text, { answers = [] } = {}) {
      if (!runner?.following.includes(seat)) return { ok: false, error: NOT_TRAVELLING };
      const before = buzzed.get(seat);
      if (now() - before < BUZZ_REST_MS) return { ok: false, error: "this chat notified them less than a minute ago: put what is new in the conversation, or wait" };
      buzzed.set(seat, now());
      const id = names.idOf(seat);
      const line = String(text || "").slice(0, 200);
      const offered = offeredIn(answers);
      try {
        await device.write(id, { type: "buzz", text: line, ...(offered.length ? { answers: offered } : {}) }, { wake: "buzz", notice: { title: device.replica.get(id)?.title || seat, text: line } });
        return { ok: true };
      } catch (wrong) {
        if (before) buzzed.set(seat, before);
        else buzzed.delete(seat);
        return { ok: false, error: wrong.message };
      }
    },

    async call(seat, text, { answers = [], at = 0 } = {}) {
      if (!runner?.following.includes(seat)) return { ok: false, error: NOT_TRAVELLING };
      const before = called.get(seat);
      if (!at && now() - before < CALL_REST_MS) return { ok: false, error: "this chat called them less than five minutes ago: put what is new in the conversation, or wait" };
      const id = randomUUID().replaceAll("-", "").slice(0, 16);
      const chat = names.idOf(seat);
      const line = String(text || "").slice(0, CALL_CHARS);
      const offered = offeredIn(answers);
      if (!at) called.set(seat, now());
      try {
        await device.write(chat, { type: "call", id, text: line, ...(at ? { at } : {}), ...(offered.length ? { answers: offered } : {}) }, { wake: "call", call: { id, at }, notice: { title: device.replica.get(chat)?.title || seat, text: line.slice(0, 200) } });
        return { ok: true, id };
      } catch (wrong) {
        if (!at) before ? called.set(seat, before) : called.delete(seat);
        return { ok: false, error: wrong.message };
      }
    },

    async hangUp(seat) {
      if (!runner?.following.includes(seat)) return { ok: false, error: NOT_TRAVELLING };
      try {
        await device.write(names.idOf(seat), { type: "note", subtype: "hung_up", text: "hung up the call" });
        return { ok: true };
      } catch (wrong) {
        return { ok: false, error: wrong.message };
      }
    },

    async takeCallOff(seat, id) {
      if (!runner?.following.includes(seat)) return { ok: false, error: NOT_TRAVELLING };
      try {
        await device.takeCallOff(names.idOf(seat), id);
        return { ok: true };
      } catch (wrong) {
        return { ok: false, error: wrong.message };
      }
    },

    state() {
      return { enrolled: !!device?.person, host: device?.host || "", running: !!runner?.running, following: runner?.following || [], why: lastWhy };
    },

    stop() {
      deaf();
      screens?.stop();
      runner?.stop();
      runner = null;
    }
  };
}
