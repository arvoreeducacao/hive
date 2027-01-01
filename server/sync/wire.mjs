import { createCipheriv, createDecipheriv, createHash, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync } from "node:crypto";
import { fingerprintOf, framed, fromB64, publicSigner, sign, toB64, verify } from "./crypto.mjs";

export const WIRE_TAG = "hive-wire-v1";
export const WIRE_VERSION = 1;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

const digestOf = (role, facts) => framed([WIRE_TAG, role, facts.audience, facts.link, facts.caller, facts.host, fromB64(facts.callerKey), fromB64(facts.hostKey)]);

function newHalf() {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  return { privateKey, key: publicKey.export({ format: "jwk" }).x };
}

function sharedWith(half, theirs) {
  if (fromB64(theirs).length !== KEY_BYTES) throw new Error("the other side sent a key of the wrong size");
  const publicKey = createPublicKey({ key: { kty: "OKP", crv: "X25519", x: String(theirs) }, format: "jwk" });
  return diffieHellman({ privateKey: half.privateKey, publicKey });
}

function keysFor(role, shared, facts) {
  const salt = createHash("sha256").update(digestOf("keys", facts)).digest();
  const both = Buffer.from(hkdfSync("sha256", shared, salt, WIRE_TAG, KEY_BYTES * 2));
  const fromCaller = both.subarray(0, KEY_BYTES);
  const fromHost = both.subarray(KEY_BYTES);
  return role === "caller" ? { send: fromCaller, take: fromHost } : { send: fromHost, take: fromCaller };
}

async function provedBy(role, facts, { signer, fingerprint, signature }) {
  const raw = fromB64(String(signer || ""));
  if (raw.length !== KEY_BYTES || (await fingerprintOf(raw)) !== fingerprint) return false;
  try { return await verify(await publicSigner(raw), fromB64(String(signature || "")), digestOf(role, facts)); } catch { return false; }
}

const nonceOf = (count) => {
  const nonce = Buffer.alloc(12);
  nonce.writeBigUInt64BE(count, 4);
  return nonce;
};

export function createSealer({ send, take }) {
  let sent = 0n;
  let taken = 0n;
  return {
    seal(plain) {
      const cipher = createCipheriv("aes-256-gcm", send, nonceOf(sent));
      sent += 1n;
      return Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    },
    open(sealed) {
      if (sealed.length < TAG_BYTES) throw new Error("that piece is too short to be sealed");
      const decipher = createDecipheriv("aes-256-gcm", take, nonceOf(taken));
      taken += 1n;
      decipher.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
      return Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - TAG_BYTES)), decipher.final()]);
    }
  };
}

export function callWire({ link, audience, caller, host, signer, hostSigner }) {
  const half = newHalf();
  return {
    hello: { v: WIRE_VERSION, key: half.key },
    async finish(said) {
      if (said?.v !== WIRE_VERSION) throw new Error("the two computers speak different versions of the link: update both");
      const facts = { link, audience, caller, host, callerKey: half.key, hostKey: String(said.key || "") };
      if (!(await provedBy("host", facts, { signer: hostSigner, fingerprint: host, signature: said.signature }))) throw new Error("the computer that answered is not the one that was paired");
      const keys = keysFor("caller", sharedWith(half, facts.hostKey), facts);
      return { proof: { signature: toB64(await sign(signer, digestOf("caller", facts))) }, sealer: createSealer(keys) };
    }
  };
}

export async function answerWire({ link, audience, caller, host, signer, callerSigner, hello }) {
  if (hello?.v !== WIRE_VERSION) throw new Error("the two computers speak different versions of the link: update both");
  const half = newHalf();
  const facts = { link, audience, caller, host, callerKey: String(hello.key || ""), hostKey: half.key };
  const keys = keysFor("host", sharedWith(half, facts.callerKey), facts);
  return {
    reply: { v: WIRE_VERSION, key: half.key, signature: toB64(await sign(signer, digestOf("host", facts))) },
    async finish(said) {
      if (!(await provedBy("caller", facts, { signer: callerSigner, fingerprint: caller, signature: said?.signature }))) throw new Error("the computer that called did not prove who it is");
      return createSealer(keys);
    }
  };
}
