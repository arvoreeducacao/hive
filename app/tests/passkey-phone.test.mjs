import { test } from "node:test";
import assert from "node:assert/strict";
import { ECDH, createCipheriv, createHash, createHmac, createVerify, generateKeyPairSync, randomBytes, sign as signWith } from "node:crypto";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const cbor = require("../main/passkey-cbor.js");
const { FOR, channel, codeFor, derive, digitsOf, handshakeKey, newKey, noise, readAdvert, tunnelHost } = require("../main/passkey-tunnel.js");
const { askPhone, requestFor, siteFits, siteOf } = require("../main/passkey-phone.js");

const NOTHING = Buffer.alloc(0);
const ORIGIN = "https://accounts.example.com";
const sha256 = (part) => createHash("sha256").update(part).digest();
const text = (bytes) => Buffer.from(bytes).toString("base64url");
const settled = () => new Promise((done) => setTimeout(done, 5));

function bytesOf(digits) {
  const sizes = { 17: 7, 15: 6, 13: 5, 10: 4, 8: 3, 5: 2, 3: 1 };
  const out = [];
  for (let at = 0; at < digits.length; at += 17) {
    const piece = digits.slice(at, at + 17);
    let value = BigInt(piece);
    for (let i = 0; i < sizes[piece.length]; i++) { out.push(Number(value & 255n)); value >>= 8n; }
  }
  return Buffer.from(out);
}

function phoneThatScans(code, { domain = 1 } = {}) {
  const said = cbor.decode(bytesOf(code.slice("FIDO:/".length)));
  const secret = said.get(1);
  const plain = Buffer.concat([Buffer.from([0]), randomBytes(10), Buffer.from([1, 2, 3]), Buffer.from([domain & 255, domain >> 8])]);
  const keys = derive(secret, NOTHING, FOR.advert, 64);
  const lock = createCipheriv("aes-256-ecb", keys.subarray(0, 32), null).setAutoPadding(false);
  const sealed = Buffer.concat([lock.update(plain), lock.final()]);
  const advert = Buffer.concat([sealed, createHmac("sha256", keys.subarray(32)).update(sealed).digest().subarray(0, 4)]);
  return { secret, plain, advert, pcKey: ECDH.convertKey(said.get(0), "prime256v1", undefined, undefined, "uncompressed") };
}

function answerHello({ pcKey, shared, hello }) {
  const state = noise();
  const once = newKey();
  const theirs = hello.subarray(0, 65);
  state.mixHash(Buffer.from([1]));
  state.mixHash(pcKey);
  state.mixKeyAndHash(shared);
  state.mixHash(theirs);
  state.mixKey(theirs);
  state.unseal(hello.subarray(65));
  state.mixHash(once.getPublicKey());
  state.mixKey(once.getPublicKey());
  state.mixKey(once.computeSecret(theirs));
  state.mixKey(once.computeSecret(pcKey));
  const answer = Buffer.concat([once.getPublicKey(), state.seal(NOTHING)]);
  const [read, write] = state.keys();
  return { answer, line: channel(read, write) };
}

const passkey = generateKeyPairSync("ec", { namedCurve: "P-256" });
const CREDENTIAL = Buffer.from("the passkey of ana");

function cose() {
  const jwk = passkey.publicKey.export({ format: "jwk" });
  return cbor.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
}

function authenticator(request, { site, flags = 5 }) {
  const asked = cbor.decode(request.subarray(1));
  const start = Buffer.concat([sha256(site), Buffer.from([flags]), Buffer.alloc(4)]);
  if (request[0] === 2) {
    const signature = signWith("sha256", Buffer.concat([start, asked.get(2)]), passkey.privateKey);
    return Buffer.concat([Buffer.from([0]), cbor.encode(new Map([[1, { id: CREDENTIAL, type: "public-key" }], [2, start], [3, signature], [4, { id: Buffer.from("ana") }]]))]);
  }
  const size = Buffer.alloc(2);
  size.writeUInt16BE(CREDENTIAL.length);
  const authData = Buffer.concat([sha256(site), Buffer.from([flags | 64]), Buffer.alloc(4), Buffer.alloc(16), size, CREDENTIAL, cose()]);
  return Buffer.concat([Buffer.from([0]), cbor.encode(new Map([[1, "packed"], [2, authData], [3, { alg: -7, sig: Buffer.from("x") }]]))]);
}

function world({ framed = true, reply = (request) => authenticator(request, { site: "example.com" }), domain = 1 } = {}) {
  const seen = { urls: [], steps: [], requests: [], listening: false, closed: false, shut: false };
  let hear = null;
  let phone = null;
  class Socket extends EventEmitter {
    constructor(url) {
      super();
      seen.urls.push(url);
      setTimeout(() => this.emit("open"), 0);
    }
    send(data) {
      if (!this.line) {
        const { answer, line } = answerHello({ pcKey: phone.pcKey, shared: handshakeKey(phone.plain, phone.secret), hello: data });
        this.line = line;
        const hello = cbor.encode(new Map([[1, cbor.encode(new Map([[1, ["FIDO_2_0"]], [3, Buffer.alloc(16)], [9, ["internal", "hybrid"]]]))]]));
        const padded = framed ? hello : Buffer.concat([hello, Buffer.alloc(510 - hello.length), Buffer.from([(510 - hello.length) & 255, (510 - hello.length) >> 8])]);
        setTimeout(() => { this.emit("message", answer); this.emit("message", line.seal(padded)); }, 0);
        return;
      }
      const plain = this.line.unseal(data);
      if (framed && plain[0] === 0) { seen.shut = true; return; }
      const request = framed ? plain.subarray(1) : plain;
      seen.requests.push(request);
      const answer = reply(request);
      if (answer) setTimeout(() => this.emit("message", this.line.seal(framed ? Buffer.concat([Buffer.from([1]), answer]) : answer)), 0);
      else setTimeout(() => this.emit("close"), 0);
    }
    terminate() { seen.closed = true; }
  }
  const radio = { listen: ({ heard, changed }) => { hear = heard; seen.listening = true; changed("on"); return () => { seen.listening = false; }; } };
  const begin = (kind, options) => askPhone({ kind, origin: ORIGIN, options, radio, tell: (said) => seen.steps.push(said), open: (url) => new Socket(url) });
  const scan = () => {
    phone = phoneThatScans(seen.steps.find((one) => one.code).code, { domain });
    hear(randomBytes(20));
    hear(phone.advert);
    hear(phone.advert);
  };
  return { begin, scan, seen };
}

const GET = { challenge: text("a challenge"), rpId: "example.com", allowCredentials: [], userVerification: "required" };
const CREATE = { challenge: text("a challenge"), rp: { id: "example.com", name: "Example" }, user: { id: text("ana"), name: "ana@example.com", displayName: "Ana" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }], authenticatorSelection: { residentKey: "required" }, extensions: { credProps: true } };

test("a phone that scans the code signs in, and the signature is good for the page that asked", async () => {
  const { begin, scan, seen } = world();
  const session = begin("get", GET);
  assert.equal(seen.listening, true);
  scan();
  const made = await session.done;
  assert.equal(seen.listening, false, "the radio stops once the phone is found");
  assert.equal(seen.urls.length, 1, "a second advert of the same phone opens nothing");
  assert.match(seen.urls[0], /^wss:\/\/cable\.auth\.com\/cable\/connect\/010203\/[0-9A-F]{32}$/);
  assert.deepEqual(seen.steps.map((one) => one.step).filter(Boolean), ["scan", "found", "approve"]);
  const client = JSON.parse(Buffer.from(made.response.clientDataJSON, "base64url"));
  assert.deepEqual(client, { type: "webauthn.get", challenge: text("a challenge"), origin: ORIGIN, crossOrigin: false });
  const signed = Buffer.concat([Buffer.from(made.response.authenticatorData, "base64url"), sha256(Buffer.from(made.response.clientDataJSON, "base64url"))]);
  assert.equal(createVerify("sha256").update(signed).verify(passkey.publicKey, Buffer.from(made.response.signature, "base64url")), true);
  assert.equal(made.id, text(CREDENTIAL));
  assert.equal(made.response.userHandle, text("ana"));
  assert.equal(made.authenticatorAttachment, "cross-platform");
  await settled();
  assert.equal(seen.shut, true, "the phone is told that it is over");
});

test("a phone saves a new passkey, and the page gets its public key", async () => {
  const { begin, scan, seen } = world();
  const session = begin("create", CREATE);
  scan();
  const made = await session.done;
  assert.deepEqual(Buffer.from(made.response.publicKey, "base64url"), passkey.publicKey.export({ format: "der", type: "spki" }));
  assert.equal(made.response.publicKeyAlgorithm, -7);
  assert.deepEqual(made.response.transports, ["internal", "hybrid"]);
  assert.deepEqual(made.clientExtensionResults, { credProps: { rk: true } });
  const object = cbor.decode(Buffer.from(made.response.attestationObject, "base64url"));
  assert.equal(object.get("fmt"), "none", "a page that did not ask who made the phone is not told");
  assert.equal(object.get("attStmt").size, 0);
  assert.equal(seen.requests[0][0], 1);
});

test("a phone with the older way of talking works too", async () => {
  const { begin, scan } = world({ framed: false, domain: 0 });
  const session = begin("get", GET);
  scan();
  assert.equal((await session.done).id, text(CREDENTIAL));
});

test("each trouble has its own reason, and nothing passes for another site or without the check of the person", async () => {
  const cases = [
    [() => Buffer.from([0x2e]), "none", "NotAllowedError"],
    [() => Buffer.from([0x27]), "declined", "NotAllowedError"],
    [() => Buffer.from([0x19]), "known", "InvalidStateError"],
    [() => null, "lost", "NotAllowedError"],
    [(request) => authenticator(request, { site: "evil.com" }), "strange", "NotAllowedError"],
    [(request) => authenticator(request, { site: "example.com", flags: 1 }), "strange", "NotAllowedError"],
    [() => Buffer.from([0, 0xff]), "strange", "NotAllowedError"]
  ];
  for (const [reply, why, name] of cases) {
    const { begin, scan, seen } = world({ reply });
    const session = begin("get", GET);
    scan();
    await assert.rejects(session.done, (err) => err.why === why && err.name === name, why);
    await settled();
    assert.equal(seen.closed, true);
  }
});

test("a request that is stopped closes the radio and never answers", async () => {
  const { begin, scan, seen } = world();
  const session = begin("get", GET);
  session.stop();
  await assert.rejects(session.done, { why: "stopped" });
  assert.equal(seen.listening, false);
  scan();
  assert.equal(seen.urls.length, 0);
});

test("the code says the key, the secret and what is asked", () => {
  const key = newKey();
  const secret = randomBytes(16);
  const code = codeFor({ key, secret, kind: "create", now: 1798750000123 });
  assert.match(code, /^FIDO:\/\d+$/);
  const said = cbor.decode(bytesOf(code.slice(6)));
  assert.deepEqual([said.get(0), said.get(1), said.get(2), said.get(3), said.get(4), said.get(5)], [key.getPublicKey(null, "compressed"), secret, 2, 1798750000, false, "mc"]);
  assert.equal(digitsOf(Buffer.from([1])), "001");
  assert.equal(digitsOf(Buffer.alloc(7, 255)), "72057594037927935");
  assert.equal(digitsOf(Buffer.alloc(8, 0)), "0".repeat(20));
});

test("an advert that is not ours is nothing", () => {
  const secret = randomBytes(16);
  assert.equal(readAdvert(randomBytes(20), secret), null);
  assert.equal(readAdvert(randomBytes(21), secret), null);
});

test("the two known relays and the worked out ones have the address the standard gives", () => {
  assert.equal(tunnelHost(0), "cable.ua5v.com");
  assert.equal(tunnelHost(1), "cable.auth.com");
  assert.equal(tunnelHost(2), "");
  assert.equal(tunnelHost(266), "cable.wufkweyy3uaxb.com");
});

test("the request carries what the page asked, in the order a phone wants", () => {
  const get = cbor.decode(requestFor("get", { ...GET, allowCredentials: [{ id: text("one"), type: "public-key", transports: ["usb"] }] }, "example.com", Buffer.from("{}")).subarray(1));
  assert.deepEqual([...get.keys()], [1, 2, 3, 5]);
  assert.deepEqual(get.get(3)[0], new Map([["id", Buffer.from("one")], ["type", "public-key"]]));
  assert.equal(get.get(5).get("uv"), true);
  assert.equal(cbor.decode(requestFor("get", { ...GET, userVerification: "discouraged" }, "example.com", Buffer.from("{}")).subarray(1)).has(5), false);
  const create = cbor.decode(requestFor("create", CREATE, "example.com", Buffer.from("{}")).subarray(1));
  assert.deepEqual([...create.keys()], [1, 2, 3, 4, 7]);
  assert.deepEqual([...create.get(3).keys()], ["id", "name", "displayName"]);
  assert.deepEqual(create.get(7), new Map([["rk", true], ["uv", true]]));
});

test("a page asks only for its own site or the one above it", () => {
  assert.equal(siteOf("get", {}, ORIGIN), "accounts.example.com");
  assert.equal(siteFits("example.com", ORIGIN), true);
  assert.equal(siteFits("accounts.example.com", ORIGIN), true);
  for (const wrong of ["com", "ample.com", "other.com", "deep.accounts.example.com", ""]) assert.equal(siteFits(wrong, ORIGIN), false, wrong);
  assert.equal(siteFits("0.0.1", "https://127.0.0.1"), false);
});

test("a message of the phone that is cut, too deep or too long is refused", () => {
  assert.throws(() => cbor.decode(Buffer.from([0x42, 1])));
  assert.throws(() => cbor.decode(Buffer.from([0x01, 0x01])));
  assert.throws(() => cbor.decode(Buffer.alloc(100, 0x81)));
  assert.throws(() => cbor.decode(Buffer.from([0x9b, 0, 0, 0, 1, 0, 0, 0, 0])));
  const value = new Map([[1, -7], [-257, "ç"], ["alg", [true, false, null]], ["big", 70000], ["far", 2 ** 40]]);
  const back = cbor.decode(cbor.encode(value));
  assert.equal(back.size, value.size);
  for (const [key, held] of value) assert.deepEqual(back.get(key), held);
});
