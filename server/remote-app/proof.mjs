import { createHash, createPublicKey, verify } from "node:crypto";

export const PROOF_SKEW_MS = 90 * 1000;
export const PROOFS_HELD = 20000;
const COORDINATE_BYTES = 32;
const SIGNATURE_BYTES = 64;
const JTI_CEILING = 256;
const PROOF_CEILING = 4096;

export const hashOf = (text) => createHash("sha256").update(text).digest("base64url");

export const thumbprintOf = ({ crv, kty, x, y }) => hashOf(JSON.stringify({ crv, kty, x, y }));

function bytesOf(text, length) {
  if (typeof text !== "string") return null;
  const bytes = Buffer.from(text, "base64url");
  return bytes.length === length && bytes.toString("base64url") === text ? bytes : null;
}

function readPart(text) {
  try {
    const read = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
    return read && typeof read === "object" ? read : null;
  } catch {
    return null;
  }
}

const no = (why) => ({ ok: false, why });

export function checkProof({ proof, method, urls, token = "", thumbprint = "", now = Date.now() }) {
  if (typeof proof !== "string" || !proof || proof.length > PROOF_CEILING) return no("invalid_proof");
  const parts = proof.split(".");
  if (parts.length !== 3) return no("invalid_proof");
  const header = readPart(parts[0]);
  const said = readPart(parts[1]);
  const signature = bytesOf(parts[2], SIGNATURE_BYTES);
  const key = header?.jwk;
  if (!said || !signature || header.typ !== "dpop+jwt" || header.alg !== "ES256") return no("invalid_proof");
  if (key?.kty !== "EC" || key.crv !== "P-256" || key.d !== undefined) return no("invalid_proof");
  if (!bytesOf(key.x, COORDINATE_BYTES) || !bytesOf(key.y, COORDINATE_BYTES)) return no("invalid_proof");
  if (typeof said.jti !== "string" || !said.jti || said.jti.length > JTI_CEILING || !Number.isInteger(said.iat)) return no("invalid_proof");

  const mine = thumbprintOf(key);
  if (thumbprint && thumbprint !== mine) return no("key_mismatch");
  if (said.htm !== method || !urls.includes(said.htu)) return no("request_mismatch");
  if (token && said.ath !== hashOf(token)) return no("token_mismatch");

  let genuine = false;
  try {
    const publicKey = createPublicKey({ key: { kty: key.kty, crv: key.crv, x: key.x, y: key.y }, format: "jwk" });
    genuine = verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
  } catch {}
  if (!genuine) return no("invalid_proof");
  if (Math.abs(now - said.iat * 1000) > PROOF_SKEW_MS) return no("time_window");
  return { ok: true, thumbprint: mine, once: `${mine}:${said.jti}` };
}

export function createOnce({ now = () => Date.now(), lastsMs = PROOF_SKEW_MS * 2 + 1000, ceiling = PROOFS_HELD } = {}) {
  const used = new Map();
  return {
    take(once) {
      const at = now();
      for (const [key, until] of used) {
        if (until > at) break;
        used.delete(key);
      }
      if (used.has(once) || used.size >= ceiling) return false;
      used.set(once, at + lastsMs);
      return true;
    },
    knows: (once) => used.get(once) > now(),
    get size() { return used.size; }
  };
}
