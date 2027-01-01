import { checkCodeOf, fingerprintOf, fromB64, publicSigner, verifyRequest } from "./crypto.mjs";

export const TRUST_KEY = "trusted";
export const NEVER_TRUSTED = new Set(["pod"]);
export const SCREEN = "screen";

const emptyBook = () => ({ devices: {}, seals: false });

export async function provedBody({ proof, body, method = "POST", path, signer, fingerprint, audience }) {
  if (!proof?.signature || typeof body !== "string") return null;
  try {
    const raw = fromB64(signer);
    if ((await fingerprintOf(raw)) !== fingerprint) return null;
    const fields = { method, path, body, at: proof.at, nonce: proof.nonce, audience };
    return (await verifyRequest(await publicSigner(raw), proof.signature, fields)) ? JSON.parse(body) : null;
  } catch { return null; }
}

export function createTrust({ store, now = () => Date.now(), log = () => {} }) {
  let book = null;
  let met = [];
  let me = "";
  let mySigner = "";
  let host = "";

  const save = () => store.set(TRUST_KEY, book);
  const pinOf = (fingerprint) => (Object.hasOwn(book?.devices || {}, fingerprint) ? book.devices[fingerprint] : null);
  const admits = (one) => {
    const pin = pinOf(one?.fingerprint);
    return !!pin && !!one.agreer && pin.agreer === one.agreer;
  };
  const checkOf = (one) => checkCodeOf(fromB64(one.signer), fromB64(one.agreer), one.kind === SCREEN ? fromB64(mySigner) : null);
  const mayAsk = (one) => !!one.agreer && one.fingerprint !== me && one.fingerprint !== host && !NEVER_TRUSTED.has(one.kind);

  function pin(one, how) {
    book.devices[one.fingerprint] = { agreer: one.agreer, name: String(one.name || ""), kind: String(one.kind || ""), at: now(), how };
  }

  return {
    admits,
    bodyProvedBy: (from, { proof, body, path, audience }) => provedBody({ proof, body, path, signer: from.signer, fingerprint: from.fingerprint, audience }),
    get seals() { return !!book?.seals; },

    async meet({ people, person, fingerprint, audience, seals, gaveKeys }) {
      me = fingerprint;
      host = audience;
      mySigner = people.find((one) => one.fingerprint === fingerprint)?.signer || "";
      met = people.filter((one) => one.person === person && mayAsk(one));
      book = (await store.get(TRUST_KEY)) || null;
      const first = !book;
      if (first) {
        book = emptyBook();
        if (gaveKeys) for (const one of met) if (one.kind !== SCREEN) pin(one, "kept");
        log(`sync: this computer keeps its own list of devices now, ${Object.keys(book.devices).length} came along from before`);
      }
      const there = new Set(people.map((one) => one.fingerprint));
      const left = Object.keys(book.devices).filter((one) => !there.has(one));
      for (const one of left) delete book.devices[one];
      const sealsNow = !!seals && !book.seals;
      if (sealsNow) book.seals = true;
      if (first || left.length || sealsNow) await save();
      return left.length > 0;
    },

    async waiting() {
      if (!book) return [];
      const asking = met.filter((one) => !admits(one));
      return Promise.all(asking.map(async (one) => ({
        fingerprint: one.fingerprint, name: one.name, kind: one.kind, pairedAt: one.pairedAt || 0, hosted: !!one.hosted, changed: !!pinOf(one.fingerprint),
        check: one.signer ? await checkOf(one) : ""
      })));
    },

    async allow(fingerprint, check) {
      const one = met.find((each) => each.fingerprint === fingerprint);
      if (!one) return { error: "that device is not asking to come in" };
      if ((one.signer || one.kind === SCREEN) && (await checkOf(one)) !== check) return { error: "that device changed its keys, look at the code again" };
      pin(one, "allowed");
      await save();
      return { allowed: true };
    },

    screenSigner(fingerprint) {
      const one = met.find((each) => each.fingerprint === fingerprint);
      return one?.signer && pinOf(fingerprint)?.kind === SCREEN && admits(one) ? one.signer : "";
    },

    async drop(fingerprint) {
      if (!pinOf(fingerprint)) return false;
      delete book.devices[fingerprint];
      await save();
      return true;
    },

    async cardKeyOf(phone, audience) {
      const pin = pinOf(phone.fingerprint);
      if (!pin) return "";
      if (phone.agreer === pin.agreer || phone.agreer === pin.card) return phone.agreer;
      const signer = met.find((one) => one.fingerprint === phone.fingerprint)?.signer || "";
      const said = await provedBody({ proof: phone.proof, body: phone.proof?.body, path: "/live/phone", signer, fingerprint: phone.fingerprint, audience });
      const firstSight = pin.how === "kept" && !pin.card;
      if (said?.key !== phone.agreer && book.seals && !firstSight) return "";
      pin.card = phone.agreer;
      await save();
      return phone.agreer;
    }
  };
}
