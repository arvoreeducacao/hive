const { createCipheriv, createDecipheriv, createECDH, createHash, createHmac, hkdfSync, timingSafeEqual } = require("node:crypto");
const cbor = require("./passkey-cbor.js");

const CURVE = "prime256v1";
const POINT = 65;
const TAG = 16;
const BLOCK = 16;
const PAD_TO = 32;
const FOR = { advert: 1, tunnel: 2, handshake: 3 };
const TUNNELS = ["cable.ua5v.com", "cable.auth.com"];
const LETTERS = "abcdefghijklmnopqrstuvwxyz234567";
const ENDINGS = ["com", "org", "net", "info"];
const PROTOCOL = "Noise_KNpsk0_P256_AESGCM_SHA256";
const DIGITS = [0, 3, 5, 8, 10, 13, 15, 17];
const NOTHING = Buffer.alloc(0);

const hex = (bytes) => bytes.toString("hex").toUpperCase();
const sha256 = (...parts) => parts.reduce((hash, part) => hash.update(part), createHash("sha256")).digest();
const stretch = (secret, salt, info, size) => Buffer.from(hkdfSync("sha256", secret, salt, info, size));

function derive(secret, salt, purpose, size) {
  const info = Buffer.alloc(4);
  info.writeUInt32LE(purpose);
  return stretch(secret, salt, info, size);
}

function newKey() {
  const key = createECDH(CURVE);
  key.generateKeys();
  return key;
}

function digitsOf(bytes) {
  let out = "";
  for (let at = 0; at < bytes.length; at += 7) {
    const piece = bytes.subarray(at, at + 7);
    let value = 0n;
    for (let i = piece.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(piece[i]);
    out += value.toString().padStart(DIGITS[piece.length], "0");
  }
  return out;
}

function codeFor({ key, secret, kind, now = Date.now() }) {
  const said = new Map([
    [0, key.getPublicKey(null, "compressed")],
    [1, secret],
    [2, TUNNELS.length],
    [3, Math.floor(now / 1000)],
    [4, false],
    [5, kind === "create" ? "mc" : "ga"]
  ]);
  return `FIDO:/${digitsOf(cbor.encode(said))}`;
}

function readAdvert(advert, secret) {
  const keys = derive(secret, NOTHING, FOR.advert, 64);
  const sealed = advert.subarray(0, BLOCK);
  const tag = createHmac("sha256", keys.subarray(32)).update(sealed).digest().subarray(0, 4);
  if (advert.length !== BLOCK + 4 || !timingSafeEqual(tag, advert.subarray(BLOCK))) return null;
  const open = createDecipheriv("aes-256-ecb", keys.subarray(0, 32), null).setAutoPadding(false);
  const plain = Buffer.concat([open.update(sealed), open.final()]);
  return plain[0] === 0 && tunnelHost(plain.readUInt16LE(14)) ? plain : null;
}

function tunnelHost(domain) {
  if (domain < 256) return TUNNELS[domain] || "";
  const place = Buffer.alloc(3);
  place.writeUInt16LE(domain);
  let left = sha256(Buffer.from("caBLEv2 tunnel server domain"), place).readBigUInt64LE(0);
  const ending = ENDINGS[Number(left & 3n)];
  left >>= 2n;
  let name = "";
  while (left) {
    name += LETTERS[Number(left & 31n)];
    left >>= 5n;
  }
  return `cable.${name}.${ending}`;
}

function tunnelUrl(plain, secret) {
  const route = hex(plain.subarray(11, 14));
  const tunnel = hex(derive(secret, NOTHING, FOR.tunnel, 16));
  return `wss://${tunnelHost(plain.readUInt16LE(14))}/cable/connect/${route}/${tunnel}`;
}

const handshakeKey = (plain, secret) => derive(secret, plain, FOR.handshake, 32);

function seal(key, nonce, plain, bound = NOTHING) {
  const lock = createCipheriv("aes-256-gcm", key, nonce).setAAD(bound);
  return Buffer.concat([lock.update(plain), lock.final(), lock.getAuthTag()]);
}

function unseal(key, nonce, sealed, bound = NOTHING) {
  if (sealed.length < TAG) throw new Error("the phone sent a message that is too short");
  const open = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG }).setAAD(bound);
  open.setAuthTag(sealed.subarray(sealed.length - TAG));
  return Buffer.concat([open.update(sealed.subarray(0, sealed.length - TAG)), open.final()]);
}

function noise() {
  let chain = Buffer.alloc(32);
  chain.write(PROTOCOL, "latin1");
  let hash = Buffer.from(chain);
  let key = null;
  let count = 0;
  const mixHash = (part) => { hash = sha256(hash, part); };
  const nonce = () => {
    const out = Buffer.alloc(12);
    out.writeUInt32BE(count++, 0);
    return out;
  };
  return {
    mixHash,
    mixKey(part) {
      const both = stretch(part, chain, NOTHING, 64);
      chain = both.subarray(0, 32);
      key = both.subarray(32);
      count = 0;
    },
    mixKeyAndHash(part) {
      const all = stretch(part, chain, NOTHING, 96);
      chain = all.subarray(0, 32);
      mixHash(all.subarray(32, 64));
      key = all.subarray(64);
      count = 0;
    },
    seal(plain) {
      const sealed = seal(key, nonce(), plain, hash);
      mixHash(sealed);
      return sealed;
    },
    unseal(sealed) {
      const plain = unseal(key, nonce(), sealed, hash);
      mixHash(sealed);
      return plain;
    },
    keys() {
      const both = stretch(NOTHING, chain, NOTHING, 64);
      return [both.subarray(0, 32), both.subarray(32)];
    }
  };
}

function channel(readKey, writeKey) {
  const counts = { read: 0, write: 0 };
  const nonce = (way) => {
    const out = Buffer.alloc(12);
    out.writeUInt32BE(counts[way]++, 8);
    return out;
  };
  return {
    seal(plain) {
      const padded = Buffer.alloc(Math.ceil((plain.length + 1) / PAD_TO) * PAD_TO);
      padded.set(plain);
      padded[padded.length - 1] = padded.length - plain.length - 1;
      return seal(writeKey, nonce("write"), padded);
    },
    unseal(sealed) {
      const padded = unseal(readKey, nonce("read"), sealed);
      const size = padded.length - 1 - padded[padded.length - 1];
      if (size < 0) throw new Error("the phone sent a message with a wrong size");
      return padded.subarray(0, size);
    }
  };
}

function startHandshake({ key, shared }) {
  const state = noise();
  const once = newKey();
  state.mixHash(Buffer.from([1]));
  state.mixHash(key.getPublicKey());
  state.mixKeyAndHash(shared);
  state.mixHash(once.getPublicKey());
  state.mixKey(once.getPublicKey());
  const hello = Buffer.concat([once.getPublicKey(), state.seal(NOTHING)]);
  return {
    hello,
    finish(answer) {
      if (answer.length !== POINT + TAG) throw new Error("the phone answered the handshake with a wrong size");
      const theirs = answer.subarray(0, POINT);
      state.mixHash(theirs);
      state.mixKey(theirs);
      state.mixKey(once.computeSecret(theirs));
      state.mixKey(key.computeSecret(theirs));
      state.unseal(answer.subarray(POINT));
      const [write, read] = state.keys();
      return channel(read, write);
    }
  };
}

module.exports = { FOR, channel, codeFor, derive, digitsOf, handshakeKey, newKey, noise, readAdvert, startHandshake, tunnelHost, tunnelUrl };
