const { createHash, createPublicKey, randomBytes } = require("node:crypto");
const cbor = require("./passkey-cbor.js");
const { codeFor, handshakeKey, newKey, readAdvert, startHandshake, tunnelUrl } = require("./passkey-tunnel.js");

const SECRET_BYTES = 16;
const SPEAKS = "fido.cable";
const CONNECT_WAIT = 20000;
const LINGER = 1500;
const COMMAND = { create: 1, get: 2 };
const SAID = { close: 0, passkey: 1 };
const MOST = { credentials: 64, id: 1400, challenge: 8192 };
const RS256 = -257;
const EDDSA = -8;
const CURVES = { 1: ["P-256", "EC"], 2: ["P-384", "EC"], 3: ["P-521", "EC"], 6: ["Ed25519", "OKP"] };
const TROUBLE = {
  0x19: ["InvalidStateError", "known"],
  0x26: ["NotSupportedError", "unsupported"],
  0x27: ["NotAllowedError", "declined"],
  0x2b: ["NotSupportedError", "unsupported"],
  0x2d: ["NotAllowedError", "declined"],
  0x2e: ["NotAllowedError", "none"],
  0x2f: ["NotAllowedError", "late"],
  0x3a: ["NotAllowedError", "late"]
};

const bytesOf = (text) => Buffer.from(String(text), "base64url");
const textOf = (bytes) => Buffer.from(bytes).toString("base64url");
const sha256 = (part) => createHash("sha256").update(part).digest();

class PhoneTrouble extends Error {
  constructor(name, why, message) {
    super(message);
    this.name = name;
    this.why = why;
  }
}

const lost = () => new PhoneTrouble("NotAllowedError", "lost", "the connection with the phone was lost");

function siteOf(kind, options, origin) {
  const asked = kind === "create" ? options.rp?.id : options.rpId;
  return String(asked || new URL(origin).hostname).toLowerCase();
}

function siteFits(site, origin) {
  const host = new URL(origin).hostname;
  return site === host || (site.includes(".") && host.endsWith(`.${site}`) && !/^[\d.]+$/.test(host) && !host.startsWith("["));
}

function fitsAPhone(kind, options) {
  const text = (value, most) => value === undefined || value === null || (typeof value === "string" && value.length <= most);
  const list = (kind === "create" ? options.excludeCredentials : options.allowCredentials) || [];
  const fits = typeof options.challenge === "string" && options.challenge.length <= MOST.challenge
    && Array.isArray(list) && list.length <= MOST.credentials && list.every((one) => text(one?.id, MOST.id));
  if (kind === "get" || !fits) return fits;
  const ways = options.pubKeyCredParams || [];
  const { rp, user } = options;
  return Array.isArray(ways) && ways.length <= MOST.credentials
    && typeof user?.id === "string" && [user.id, user.name, user.displayName, rp?.name].every((one) => text(one, MOST.id));
}

const listed = (list) => {
  const known = (list || []).filter((one) => one?.id).map((one) => ({ id: bytesOf(one.id), type: "public-key" }));
  return known.length ? known : undefined;
};

function clientDataOf(kind, options, origin) {
  return Buffer.from(JSON.stringify({ type: `webauthn.${kind}`, challenge: textOf(bytesOf(options.challenge)), origin, crossOrigin: false }), "utf8");
}

const wantsResident = (options) => {
  const choice = options.authenticatorSelection || {};
  return choice.residentKey ? choice.residentKey !== "discouraged" : !!choice.requireResidentKey;
};

const wantsProof = (kind, options) => (kind === "create" ? options.authenticatorSelection?.userVerification : options.userVerification) || "preferred";

function requestFor(kind, options, site, clientData) {
  const proof = wantsProof(kind, options) === "discouraged" ? undefined : true;
  if (kind === "get") {
    return Buffer.concat([Buffer.from([COMMAND.get]), cbor.encode(new Map([
      [1, site],
      [2, sha256(clientData)],
      [3, listed(options.allowCredentials)],
      [5, proof && { uv: true }]
    ]))]);
  }
  const ways = (options.pubKeyCredParams || []).filter((one) => one?.type === "public-key" && Number.isSafeInteger(one.alg)).map(({ alg }) => ({ alg, type: "public-key" }));
  const extras = { rk: wantsResident(options) || undefined, uv: proof };
  return Buffer.concat([Buffer.from([COMMAND.create]), cbor.encode(new Map([
    [1, sha256(clientData)],
    [2, { id: site, name: String(options.rp?.name || site) }],
    [3, { id: bytesOf(options.user.id), name: String(options.user.name || ""), displayName: String(options.user.displayName || options.user.name || "") }],
    [4, ways.length ? ways : [{ alg: -7, type: "public-key" }, { alg: RS256, type: "public-key" }]],
    [5, listed(options.excludeCredentials)],
    [7, extras.rk || extras.uv ? extras : undefined]
  ]))]);
}

function readAuthData(authData, site) {
  if (!Buffer.isBuffer(authData) || authData.length < 37 || !authData.subarray(0, 32).equals(sha256(site))) throw new PhoneTrouble("NotAllowedError", "strange", "the phone answered for another site");
  const flags = authData[32];
  const said = { present: !!(flags & 1), verified: !!(flags & 4), id: null, key: null };
  if (!(flags & 64)) return said;
  const size = authData.readUInt16BE(53);
  said.id = authData.subarray(55, 55 + size);
  said.key = cbor.decodeFirst(authData.subarray(55 + size)).value;
  return said;
}

function publicKeyOf(key) {
  try {
    const kind = key.get(1);
    if (kind === 3) return createPublicKey({ format: "jwk", key: { kty: "RSA", n: textOf(key.get(-1)), e: textOf(key.get(-2)) } }).export({ format: "der", type: "spki" });
    const [crv, kty] = CURVES[key.get(-1)] || [];
    if (!crv) return null;
    const jwk = { kty, crv, x: textOf(key.get(-2)) };
    if (kty === "EC") jwk.y = textOf(key.get(-3));
    return createPublicKey({ format: "jwk", key: jwk }).export({ format: "der", type: "spki" });
  } catch {
    return null;
  }
}

function credentialFrom({ kind, options, site, clientData, answer, transports }) {
  const status = answer[0];
  if (status !== 0) {
    const [name, why] = TROUBLE[status] || ["NotAllowedError", "strange"];
    throw new PhoneTrouble(name, why, `the phone did not give the passkey (code ${status})`);
  }
  const said = cbor.decode(answer.subarray(1));
  const authData = said.get(2);
  const seen = readAuthData(authData, site);
  if (!seen.present || (wantsProof(kind, options) === "required" && !seen.verified)) throw new PhoneTrouble("NotAllowedError", "strange", "the phone did not check who is holding it");
  const made = (id, response, clientExtensionResults = {}) => ({ id: textOf(id), rawId: textOf(id), type: "public-key", authenticatorAttachment: "cross-platform", clientExtensionResults, response: { clientDataJSON: textOf(clientData), authenticatorData: textOf(authData), ...response } });
  if (kind === "get") {
    const only = options.allowCredentials?.length === 1 ? bytesOf(options.allowCredentials[0].id) : null;
    const id = said.get(1)?.get("id") || only;
    if (!id) throw new PhoneTrouble("NotAllowedError", "strange", "the phone did not say which passkey it used");
    const user = said.get(4)?.get("id");
    return made(id, { signature: textOf(said.get(3)), userHandle: user ? textOf(user) : null });
  }
  if (!seen.id || !seen.key) throw new PhoneTrouble("NotAllowedError", "strange", "the phone did not send the new passkey");
  const plain = !options.attestation || options.attestation === "none";
  const attestationObject = cbor.encode({ fmt: plain ? "none" : said.get(1), attStmt: plain ? {} : said.get(3) || {}, authData });
  const publicKey = publicKeyOf(seen.key);
  return made(seen.id, {
    attestationObject: textOf(attestationObject),
    publicKey: publicKey ? textOf(publicKey) : null,
    publicKeyAlgorithm: seen.key.get(3),
    transports
  }, options.extensions?.credProps ? { credProps: { rk: wantsResident(options) } } : {});
}

function readGreeting(plain) {
  let greeting = null;
  let framed = true;
  try { greeting = cbor.decode(plain); } catch {
    framed = false;
    const padded = plain.length > 1 ? plain.readUInt16LE(plain.length - 2) + 2 : Infinity;
    if (padded <= plain.length) greeting = cbor.decode(plain.subarray(0, plain.length - padded));
  }
  if (!(greeting instanceof Map) || !Buffer.isBuffer(greeting.get(1))) throw new PhoneTrouble("NotAllowedError", "strange", "the phone did not say what it can do");
  let transports = null;
  try { transports = cbor.decode(greeting.get(1)).get(9); } catch {}
  return { framed, transports: Array.isArray(transports) ? transports.filter((one) => typeof one === "string") : ["hybrid", "internal"] };
}

function dial(url) {
  const { WebSocket } = require("ws");
  return new WebSocket(url, [SPEAKS], { origin: new URL(url).origin, handshakeTimeout: CONNECT_WAIT, maxPayload: 1 << 20, followRedirects: false });
}

function askPhone({ kind, origin, options, radio, tell, open = dial, now = Date.now }) {
  const site = siteOf(kind, options, origin);
  const clientData = clientDataOf(kind, options, origin);
  const key = newKey();
  const secret = randomBytes(SECRET_BYTES);
  let deaf = () => {};
  let socket = null;
  let line = null;
  let over = false;
  let timer = null;
  let settle = null;

  const done = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const leave = (soon) => {
    over = true;
    deaf();
    clearTimeout(timer);
    if (!socket) return;
    const held = socket;
    if (!line) return held.terminate();
    try { held.send(line.seal(Buffer.from([SAID.close]))); } catch {}
    setTimeout(() => held.terminate(), soon ? 0 : LINGER).unref?.();
  };
  const fail = (err) => {
    if (over) return;
    leave(true);
    settle.reject(err instanceof PhoneTrouble ? err : new PhoneTrouble("NotAllowedError", "strange", String(err?.message || err)));
  };

  const meet = (plain) => {
    deaf();
    tell({ step: "found" });
    const greet = startHandshake({ key, shared: handshakeKey(plain, secret) });
    let greeting = null;
    timer = setTimeout(() => fail(lost()), CONNECT_WAIT);
    socket = open(tunnelUrl(plain, secret));
    socket.on("open", () => socket.send(greet.hello));
    socket.on("error", () => fail(lost()));
    socket.on("close", () => fail(lost()));
    socket.on("message", (raw) => {
      if (over) return;
      try {
        const data = Buffer.from(raw);
        if (!line) { line = greet.finish(data); return; }
        const plainText = line.unseal(data);
        if (!greeting) {
          greeting = readGreeting(plainText);
          clearTimeout(timer);
          const request = requestFor(kind, options, site, clientData);
          socket.send(line.seal(greeting.framed ? Buffer.concat([Buffer.from([SAID.passkey]), request]) : request));
          tell({ step: "approve" });
          return;
        }
        if (greeting.framed && plainText[0] === SAID.close) return fail(lost());
        if (greeting.framed && plainText[0] !== SAID.passkey) return;
        const credential = credentialFrom({ kind, options, site, clientData, answer: greeting.framed ? plainText.subarray(1) : plainText, transports: greeting.transports });
        leave(false);
        settle.resolve(credential);
      } catch (err) { fail(err); }
    });
  };

  tell({ step: "scan", code: codeFor({ key, secret, kind, now: now() }) });
  try {
    deaf = radio.listen({
      heard: (advert) => {
        if (over || socket) return;
        const plain = readAdvert(advert, secret);
        if (plain) meet(plain);
      },
      changed: (state) => { if (!over && !socket) tell({ radio: state }); }
    });
  } catch (err) { fail(err); }

  return { done, stop: () => { if (!over) { leave(true); settle.reject(new PhoneTrouble("NotAllowedError", "stopped", "the passkey was not given")); } } };
}

module.exports = { PhoneTrouble, askPhone, clientDataOf, credentialFrom, fitsAPhone, readGreeting, requestFor, siteFits, siteOf };
