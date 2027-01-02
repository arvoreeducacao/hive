import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSyncBroker } from "../sync/broker.mjs";
import { NAMED_BY_VERSION, isSyncPath, phoneFile, phoneFiles, serveSync } from "../sync/mount.mjs";
import { createContext, runInContext } from "node:vm";
import { aadOf, bytesOf, encrypt, exportPair, keyIdOf, newAgreer, random, rawPublic, seal, toB64 } from "../sync/crypto.mjs";
import { newIdentity } from "../identity.mjs";
import { PDF_ENGINE, PDF_WORKER } from "../phone/pdf-pages.mjs";
import { birthTrouble } from "../phone/trouble.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));

test("every file the phone page asks for is one the server serves, and the offline shell lists the same ones", () => {
  const sw = readFileSync(join(HERE, "phone", "sw.js"), "utf8");
  const cached = JSON.parse(sw.match(/const FILES = (\[[^\]]+\]);/)[1]);
  for (const path of cached) assert.ok(phoneFile(path), `${path} is cached for offline but the server does not serve it`);
  for (const rel of phoneFiles()) assert.ok(cached.includes(`/phone${rel === "/" ? "/" : rel}`) || rel === "/index.html" || rel === "/sw.js" || rel === "/page-host" || NAMED_BY_VERSION.test(`/phone${rel}`), `/phone${rel} is served but never cached for offline`);
  const page = readFileSync(join(HERE, "phone", "index.html"), "utf8");
  for (const src of [...page.matchAll(/(?:src|href)="(\/phone\/[^"]+)"/g)].map((one) => one[1])) assert.ok(phoneFile(src), `${src} is on the page but not served`);
  const sheet = readFileSync(join(HERE, "phone", "cell.css"), "utf8");
  for (const src of [...sheet.matchAll(/url\("(\/[^"]+)"\)/g)].map((one) => one[1])) assert.ok(phoneFile(src), `${src} is in the sheet but not served`);
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  for (const src of [...app.matchAll(/from "(\/phone\/[^"]+)"/g)].map((one) => one[1])) assert.ok(phoneFile(src), `${src} is imported but not served`);
  for (const src of [PDF_ENGINE, PDF_WORKER]) assert.ok(phoneFile(src) && NAMED_BY_VERSION.test(src), `${src} opens a PDF but is not served as a file that never changes`);
});

test("the page takes the whole screen of the app around it, and no header sits under the clock", () => {
  const page = readFileSync(join(HERE, "phone", "index.html"), "utf8");
  const sheet = readFileSync(join(HERE, "phone", "cell.css"), "utf8");
  assert.match(page.slice(0, page.indexOf("</head>")), /<meta name="tools-app" content="edge-to-edge">/);
  assert.match(page, /--head: env\(safe-area-inset-top, 0px\); --bar-h: calc\(60px \+ var\(--head\)\);/);
  assert.match(page, /\n  \.bar \{ position: absolute; top: var\(--head\);/);
  assert.match(sheet, /#boardScreen \.bar \{[^}]*margin-top: var\(--head\);/);
  assert.doesNotMatch(page.match(/\n  body \{[^}]*\}/)[0], /safe-area-inset-top/);
  assert.match(page, /html\.in-app \.edge \{ display: block;[^}]*height: 4px;[^}]*opacity: 0;/, "the app around the page reads its color at the top, and a light card under the header is not that color");
});

test("the phone's face, markdown, WebRTC shield and ear are the desktop's own, to the byte", () => {
  for (const ear of ["stt-sound.mjs", "stt-worklet.mjs"]) assert.equal(readFileSync(join(HERE, "phone", ear), "utf8"), readFileSync(join(HERE, "..", "app", "assets", ear), "utf8"), `the phone's ear drifted from the desktop's — copy app/assets/${ear} over server/phone/${ear}`);
  assert.equal(readFileSync(join(HERE, "phone", "page-shield.mjs"), "utf8"), readFileSync(join(HERE, "..", "app", "assets", "page-shield.mjs"), "utf8"), "the phone's page shield drifted from the desktop's — copy app/assets/page-shield.mjs over server/phone/page-shield.mjs");
  assert.equal(readFileSync(join(HERE, "phone", "avatar.mjs"), "utf8"), readFileSync(join(HERE, "..", "app", "assets", "avatar", "avatar.mjs"), "utf8"), "the phone's face drifted from the desktop's — copy app/assets/avatar/avatar.mjs over server/phone/avatar.mjs");
  for (const [mine, theirs] of [["figtree-latin.woff2", "figtree-normal-latin.woff2"], ["figtree-latin-ext.woff2", "figtree-normal-latin-ext.woff2"]]) assert.ok(readFileSync(join(HERE, "phone", mine)).equals(readFileSync(join(HERE, "..", "app", "assets", "fonts", theirs))), `the phone's type drifted from the desktop's — copy app/assets/fonts/${theirs} over server/phone/${mine}`);
  assert.equal(readFileSync(join(HERE, "phone", "file-preview.mjs"), "utf8"), readFileSync(join(HERE, "..", "app", "src", "app", "file-preview.js"), "utf8"), "the phone tells files apart unlike the desktop: copy app/src/app/file-preview.js over server/phone/file-preview.mjs");
  const mine = readFileSync(join(HERE, "phone", "markdown.mjs"), "utf8").split("\n");
  const theirs = readFileSync(join(HERE, "..", "app", "assets", "markdown.mjs"), "utf8").split("\n");
  assert.equal(mine[0], "const phrase = (text) => text;");
  assert.equal(theirs[0], 'import { phrase } from "./i18n.mjs";');
  assert.deepEqual(mine.slice(1), theirs.slice(1), "the phone's markdown drifted from the desktop's — copy app/assets/markdown.mjs over server/phone/markdown.mjs and put the first line back");
});

test("the page comes out of the server's door with its types, without a signature, and the sync door refuses the unsigned", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "hive-phone-page-"));
  const pod = newIdentity("pod");
  const broker = createSyncBroker({ dataDir, audience: pod.fingerprint, owner: "jonas" });
  const http = createServer((request, response) => {
    const url = new URL(request.url, "http://sync");
    if (isSyncPath(url.pathname)) return serveSync(broker, request, response, url);
    response.writeHead(404);
    response.end();
  });
  await new Promise((ready) => http.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${http.address().port}`;
  try {
    const page = await fetch(`${url}/phone/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
    assert.match(await page.text(), /<title>Hive<\/title>/);
    assert.match(page.headers.get("content-security-policy"), /media-src 'self' blob:/, "a video that came from the computer plays from the page's own memory");
    const reader = await fetch(`${url}${PDF_WORKER}`);
    assert.equal(reader.headers.get("content-type"), "text/javascript");
    assert.match(reader.headers.get("cache-control"), /immutable/);
    assert.equal(reader.headers.get("content-encoding"), "gzip");
    assert.ok(Buffer.from(await reader.arrayBuffer()).equals(readFileSync(phoneFile(PDF_WORKER).file)));
    const script = await fetch(`${url}/phone/device.mjs`);
    assert.equal(script.headers.get("cache-control"), "no-store");
    assert.equal(script.headers.get("content-type"), "text/javascript");
    assert.equal((await fetch(`${url}/phone/../server.mjs`)).status, 404);
    assert.equal((await fetch(`${url}/phone/nope.js`)).status, 404);
    const hello = await (await fetch(`${url}/sync/hello`)).json();
    assert.equal(hello.audience, pod.fingerprint);
    assert.equal(hello.person, "jonas");
    assert.equal((await fetch(`${url}/sync/seats`)).status, 401);
    assert.equal((await fetch(`${url}/sync/stream`)).status, 401);
  } finally {
    http.closeAllConnections?.();
    await new Promise((done) => http.close(() => done()));
    broker.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

function runTheWorker({ kept = {}, names = {} } = {}) {
  const heard = new Map();
  const shown = [];
  const waited = [];
  const sandbox = {
    self: {
      addEventListener: (kind, fn) => heard.set(kind, fn),
      skipWaiting: () => {},
      clients: { claim: () => {}, matchAll: async () => [], openWindow: async () => {} },
      registration: { showNotification: async (title, options) => shown.push({ title, ...options }) }
    },
    caches: { open: async () => ({ match: async () => new Response(JSON.stringify(names), { headers: { "content-type": "application/json" } }) }) },
    indexedDB: {
      open: () => {
        const asked = {};
        queueMicrotask(() => {
          asked.result = { transaction: () => ({ objectStore: () => ({ get: (key) => {
            const req = {};
            queueMicrotask(() => { req.result = kept[key]; req.onsuccess?.(); });
            return req;
          } }) }) };
          asked.onsuccess?.();
        });
        return asked;
      }
    },
    crypto: globalThis.crypto, atob, btoa, TextEncoder, TextDecoder, Response, URL, queueMicrotask, console,
    Request: class { constructor(path) { this.url = new URL(path, "https://hive.test").href; } }
  };
  createContext(sandbox);
  runInContext(readFileSync(join(HERE, "phone", "sw.js"), "utf8"), sandbox);
  return {
    shown,
    async push(payload) {
      heard.get("push")({ data: { json: () => payload }, waitUntil: (job) => waited.push(job) });
      await Promise.all(waited);
    }
  };
}

test("the push tells the phone which chat came back and what it said, and falls back to the names it kept when it cannot open the line", async () => {
  const raw = random(32);
  const keyId = await keyIdOf(raw);
  const box = await encrypt(raw, aadOf({ seat: "jonas-1", lane: "notice", seq: 7, keyId }), bytesOf(JSON.stringify({ title: "a fila do suporte", text: "são 135 abertos, 27 de verdade" })));
  const kept = { seatKeys: { "jonas-1": { [keyId]: toB64(raw) } } };
  const names = { names: { "jonas-1": "o nome velho" }, words: { chat: "um chat", done: "terminou o turno", needs: "está esperando você", more: "e outros {n} chats voltaram" } };

  const worker = runTheWorker({ kept, names });
  await worker.push({ seat: "jonas-1", wake: "done", seq: 7, n: { keyId, nonce: box.nonce, ct: box.ct } });
  assert.deepEqual({ title: worker.shown[0].title, body: worker.shown[0].body }, { title: "a fila do suporte", body: "são 135 abertos, 27 de verdade" });

  await worker.push({ seat: "jonas-1", wake: "done", seq: 7, more: 3, n: { keyId, nonce: box.nonce, ct: box.ct } });
  assert.equal(worker.shown[1].body, "são 135 abertos, 27 de verdade\ne outros 3 chats voltaram");

  const blind = runTheWorker({ kept: {}, names });
  await blind.push({ seat: "jonas-1", wake: "needs", seq: 7, n: { keyId, nonce: box.nonce, ct: box.ct } });
  assert.deepEqual({ title: blind.shown[0].title, body: blind.shown[0].body }, { title: "o nome velho", body: "está esperando você" }, "a phone that cannot open the line still says which chat and what it wants");

  const bare = runTheWorker({ kept: {}, names: { words: names.words } });
  await bare.push({ seat: "jonas-2", wake: "done", seq: 1 });
  assert.deepEqual({ title: bare.shown[0].title, body: bare.shown[0].body }, { title: "um chat", body: "terminou o turno" });
});

test("the push opens a line whose key this phone never held, with the copy sealed for it, however its identity is kept", async () => {
  const raw = random(32);
  const keyId = await keyIdOf(raw);
  const box = await encrypt(raw, aadOf({ seat: "jonas-1", lane: "notice", seq: 7, keyId }), bytesOf(JSON.stringify({ title: "a fila do suporte", text: "são 135 abertos" })));
  const mine = await newAgreer(true);
  const payload = { seat: "jonas-1", wake: "done", seq: 7, n: { keyId, nonce: box.nonce, ct: box.ct }, w: await seal(await rawPublic(mine.publicKey), raw) };
  const names = { names: { "jonas-1": "o nome velho" }, words: { done: "terminou o turno" } };
  for (const agreer of [mine, await exportPair(mine)]) {
    const worker = runTheWorker({ kept: { identity: { agreer } }, names });
    await worker.push(payload);
    assert.deepEqual([worker.shown[0].title, worker.shown[0].body], ["a fila do suporte", "são 135 abertos"]);
  }
  const other = runTheWorker({ kept: { identity: { agreer: await newAgreer(true) } }, names });
  await other.push(payload);
  assert.equal(other.shown[0].body, "terminou o turno", "another phone opened a line sealed for this one");
});

function stageNewChat({ pictures = [], files = [], prompt = "fix the login", ask = async () => ({ picture: "phone-1.jpg" }) } = {}) {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const handler = app.match(/\$\("draftCompose"\)\.onsubmit = async \(event\) => \{[\s\S]*?\n\};\n/)[0];
  const functions = ["async function sendAhead", "async function sendFileAhead", "async function sendFilesAhead", "function forgetBirth", "function giveUpBirth"].map((head) => app.slice(app.indexOf(`${head}(`)).match(/^[\s\S]*?\n\}\n/)[0]).join("\n");
  const element = () => ({ value: "", disabled: false, hidden: false, style: {} });
  const elements = { draftTyped: { ...element(), value: prompt } };
  const asked = [];
  const notes = [];
  const screens = [];
  const dropped = [];
  const kept = [];
  const painted = [];
  const sandbox = {
    $: (id) => (elements[id] ||= element()),
    device: { ask, askBirth: async (mac, mission) => { asked.push(mission); return { id: `birth-${asked.length}` }; } },
    lookForTheMac: () => new Promise((done) => setTimeout(done, 5)),
    macOnline: () => ({ name: "Mac", fingerprint: "mac" }),
    offers: { data: null },
    draftPick: {},
    whereWanted: "local",
    BIRTH_WAIT_MS: 60000,
    BEING_BORN: ":opening",
    t: (text, vars = {}) => text.replace(/\{(\w+)\}/g, (whole, key) => vars[key] ?? whole),
    raised: (text) => text,
    paintDraft() {}, cleanDraft() {}, paintThread() {}, fitMission() {}, tap() {}, toast: (text) => notes.push(text), draftAgent: () => "claude", paintTray() {}, toB64,
    birthTrouble,
    draftTrouble: (trouble) => notes.push(trouble.title),
    keepMission: (text) => kept.push(text),
    paintBirth: () => painted.push(sandbox.born.failed?.kind || "opening"),
    showBeingBorn(text, sending, papers) { sandbox.born = { text, pictures: [...sending], files: [...papers] }; sandbox.shown = ":opening"; },
    whereAmI: () => ({ screen: "seat" }),
    land: (state) => screens.push(state.screen),
    show() {},
    withoutMotion: (change) => change(),
    restDraft() { elements.draftSend.disabled = false; elements.draftTyped.disabled = false; },
    PICTURE_WAIT_MS: 1000,
    rememberFilm() {},
    FILE_PIECE_BYTES: 2,
    URL: { revokeObjectURL: (one) => dropped.push(one) },
    setTimeout, clearTimeout,
  };
  createContext(sandbox);
  runInContext(`var pendingBirth = null;\nvar born = null;\nvar shown = "";\nvar warmed = "";\nvar DRAFT_BOX = { tray: "draftTray", pictures: [], files: [] };\n${functions}\n${handler}`, sandbox);
  sandbox.DRAFT_BOX.pictures.push(...pictures);
  sandbox.DRAFT_BOX.files.push(...files);
  const submit = sandbox.$("draftCompose").onsubmit;
  return { asked, dropped, kept, notes, painted, screens, sandbox, tap: () => submit({ preventDefault() {} }), rest: () => clearTimeout(sandbox.pendingBirth?.timer) };
}

test("two quick taps on send while a new chat is being asked for open one chat, not two", async () => {
  const it = stageNewChat();
  await Promise.all([it.tap(), it.tap()]);
  assert.equal(it.asked.length, 1, "a double tap asked the Mac for two chats");
  assert.equal(it.asked[0].pictures, undefined);
  it.rest();
});

test("the pictures of a new chat reach the computer before the chat is asked for, and leave the box with it", async () => {
  const sent = [];
  const pictures = [{ bytes: new Uint8Array([1, 2]), preview: "blob:1" }, { bytes: new Uint8Array([3]), preview: "blob:2" }];
  const it = stageNewChat({ pictures, prompt: "", ask: async (mac, kind, payload) => { sent.push({ mac, kind, ...payload }); return { picture: `phone-${sent.length}.jpg` }; } });
  await it.tap();
  assert.deepEqual(sent, [{ mac: "mac", kind: "picture", mime: "image/jpeg", data: "AQI" }, { mac: "mac", kind: "picture", mime: "image/jpeg", data: "Aw" }]);
  assert.deepEqual([...it.asked[0].pictures], ["phone-1.jpg", "phone-2.jpg"], "a chat opens from pictures alone, in the order they were added");
  assert.equal(it.sandbox.DRAFT_BOX.pictures.length, 0);
  it.sandbox.giveUpBirth(new Error("no room"));
  assert.deepEqual([it.sandbox.DRAFT_BOX.pictures.length, it.dropped.length], [2, 0], "a chat that did not open gives the pictures back whole");
  assert.deepEqual([it.sandbox.born.failed.raw, it.painted.at(-1), it.screens.length], ["no room", "failed", 0], "the message stays on the screen where it was sent, with what went wrong under it");
  it.rest();
});

test("a file shared with a new chat reaches the computer in pieces, one after the other, and comes back if the chat did not open", async () => {
  const sent = [];
  const held = {};
  const ask = async (mac, kind, { name, attachment, from, data }) => {
    const id = attachment || `phone-${name}`;
    assert.equal(held[id] || 0, from, "a piece went out before the one behind it");
    held[id] = from + Buffer.from(data, "base64url").length;
    sent.push([kind, id, from]);
    return { attachment: id };
  };
  const files = [new File(["abc"], "plan.pdf"), new File(["d"], "list.csv")];
  const it = stageNewChat({ files, prompt: "", ask });
  await it.tap();
  assert.deepEqual(sent, [["attachment", "phone-plan.pdf", 0], ["attachment", "phone-plan.pdf", 2], ["attachment", "phone-list.csv", 0]]);
  assert.deepEqual([...it.asked[0].attachments], ["phone-plan.pdf", "phone-list.csv"], "a chat opens from files alone, in the order they came");
  assert.equal(it.sandbox.DRAFT_BOX.files.length, 0);
  it.sandbox.giveUpBirth(new Error("no room"));
  assert.equal(it.sandbox.DRAFT_BOX.files.length, 2);
  it.rest();
});

test("two handfuls of pictures added at once never pass the limit of one message", async () => {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const dropped = [];
  let made = 0;
  const sandbox = {
    PICTURES_CEILING: 6,
    shrink: () => new Promise((done) => setTimeout(done, 1, { preview: `blob:${made += 1}` })),
    URL: { revokeObjectURL: (one) => dropped.push(one) },
    toast() {}, paintTray() {}, t: (text) => text
  };
  createContext(sandbox);
  runInContext(app.match(/async function addPictures\([\s\S]*?\n\}\n/)[0], sandbox);
  const box = { pictures: [] };
  const handful = Array.from({ length: 5 }, () => ({ type: "image/png" }));
  await Promise.all([sandbox.addPictures(box, handful), sandbox.addPictures(box, handful)]);
  assert.equal(box.pictures.length, 6);
  assert.equal(dropped.length, made - 6, "a picture left out kept its preview in memory");
});

test("a picture still being made when another chat opens in its place does not land in that chat", async () => {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const dropped = [];
  const sandbox = {
    PICTURES_CEILING: 6,
    shrink: () => new Promise((done) => setTimeout(done, 5, { preview: "blob:late" })),
    URL: { revokeObjectURL: (one) => dropped.push(one) },
    toast() {}, paintTray() {}, t: (text) => text
  };
  createContext(sandbox);
  runInContext(["async function addPictures", "function emptyBox"].map((head) => app.slice(app.indexOf(`${head}(`)).match(/^[\s\S]*?\n\}\n/)[0]).join("\n"), sandbox);
  const box = { pictures: [{ preview: "blob:first" }], files: [{ name: "plan.pdf" }], emptied: 0 };
  const late = sandbox.addPictures(box, [{ type: "image/png" }]);
  sandbox.emptyBox(box);
  await late;
  assert.deepEqual([box.pictures.length, box.files.length], [0, 0]);
  assert.deepEqual(dropped, ["blob:first", "blob:late"]);
});

function stageOpening({ seats = {}, shown = "" } = {}) {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const functions = ["function openAsked", "function emptyBox", "function enter"].map((head) => app.slice(app.indexOf(`${head}(`)).match(/^[\s\S]*?\n\}\n/)[0]).join("\n");
  const rules = app.match(/const bringsShared = [\s\S]*?const startsNew = [^\n]*\n/)[0];
  const did = [];
  const say = (name) => (...rest) => { did.push([name, ...rest]); };
  const sandbox = {
    did, shown, screen: shown ? "seat" : "fleet",
    device: { seats: new Map(Object.entries(seats)) },
    SEAT_BOX: { name: "chat", pictures: [{ preview: "blob:old" }], files: [], emptied: 0 },
    DRAFT_BOX: { name: "new", talk: "draftTalk", pictures: [], files: [], emptied: 0 },
    URL: { revokeObjectURL() {} },
    history: { back: say("back") },
    $: () => ({ click: say("talk") }),
    cellOn: () => true, canListen: () => true, paintTray() {}, paintDraft() {}, bringOffers() {},
    withoutMotion: (change) => { did.push(["still"]); change(); },
    openSeat: say("seat"), openDraft: say("draft"), openBoard: say("board"), catchUpSeat: say("caught up"), openWhenItComes: say("waits for"),
    awaitGift: (box, files) => ({ box: box.name, files }),
    landGift: (gift, box) => did.push(["gift", box.name, gift.files])
  };
  sandbox.seatInFront = (id) => sandbox.shown === id;
  sandbox.whereAmI = () => ({ screen: sandbox.screen });
  createContext(sandbox);
  runInContext(`${rules}\n${functions}`, sandbox);
  return { did, sandbox, ask: (query, files = 0) => sandbox.openAsked(new URLSearchParams(query), { files }) };
}

test("what is shared into the chat on the screen only adds to it: nothing opens, slides or empties", () => {
  const it = stageOpening({ seats: { plan: {} }, shown: "plan" });
  assert.equal(it.ask("open=plan&share=1", 1), true);
  assert.deepEqual(it.did, [["caught up", "plan"], ["gift", "chat", 1]]);
  assert.equal(it.sandbox.SEAT_BOX.pictures.length, 1);
});

test("what is shared into another chat opens it without a slide, and what waited in the box of the old one stays out", () => {
  const it = stageOpening({ seats: { plan: {}, trip: {} }, shown: "plan" });
  assert.equal(it.ask("open=trip&share=1", 2), true);
  assert.deepEqual(it.did, [["still"], ["seat", "trip"], ["gift", "chat", 2]]);
  assert.equal(it.sandbox.SEAT_BOX.pictures.length, 0);
});

test("a share into a closed chat starts a new one, and an address this page cannot open is left to the app", () => {
  const closed = stageOpening({ seats: { plan: { closedAt: 5 } } });
  assert.equal(closed.ask("open=plan&share=1", 1), true);
  assert.deepEqual(closed.did, [["still"], ["draft"], ["gift", "new", 1]]);
  const it = stageOpening({ seats: { plan: {} } });
  for (const query of ["open=gone", "open=gone&share=1", "code=ABCD2345", "forget=1&open=plan", ""]) assert.equal(it.ask(query), false, query);
  assert.deepEqual(it.did, []);
  assert.equal(it.ask("new=voice"), true);
  assert.deepEqual(it.did, [["still"], ["draft"], ["talk"]]);
});

test("a computer too old to take a picture ahead of the chat opens nothing, and the message stays in the box", async () => {
  const it = stageNewChat({ pictures: [{ bytes: new Uint8Array([1]), preview: "blob:1" }], ask: async () => { throw new Error("this computer does not answer that"); } });
  await it.tap();
  assert.equal(it.asked.length, 0, "the chat opened without its picture");
  assert.equal(it.sandbox.pendingBirth, null);
  assert.equal(it.sandbox.DRAFT_BOX.pictures.length, 1);
  assert.equal(it.sandbox.$("draftTyped").value, "fix the login");
  assert.equal(it.kept.at(-1), "fix the login", "the text survives the page being closed");
  assert.match(it.sandbox.born.failed.raw, /older than this page/);
  assert.equal(it.painted.at(-1), "failed", "the message shows as if it had been sent");
});

test("a chat that did not open while the person was somewhere else says so and leaves the message in the new chat", async () => {
  const it = stageNewChat({ ask: async () => ({}) });
  await it.tap();
  it.sandbox.shown = "";
  it.sandbox.giveUpBirth(new Error("no room"));
  assert.equal(it.sandbox.born, null);
  assert.equal(it.sandbox.$("draftTyped").value, "fix the login");
  assert.match(it.notes.at(-1), /Your message is in the new chat/);
  it.rest();
});

function stageScreenChange() {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const functions = ["function showBeingBorn", "function giveUpBirth", "function forgetBirth", "function becomeSeat"].map((head) => app.slice(app.indexOf(`${head}(`)).match(/^[\s\S]*?\n\}\n/)[0]).join("\n");
  const painted = [];
  let change = null;
  const sandbox = {
    $: () => ({ value: "", disabled: false }),
    BEING_BORN: ":opening",
    titleOfMission: (text) => text,
    birthTrouble, clearTimeout, URL: { revokeObjectURL() {} },
    morph: (kind, asked) => { change = asked.change; },
    land() {}, restDraft() {}, keepMission() {}, paintTray() {}, paintKids() {}, paintThread() {}, keepShownDraft() {}, titleShown: () => "", t: (text) => text, raised: (text) => text,
    paintSeat: (id) => { sandbox.shown = id; painted.push([id, sandbox.born?.text, sandbox.born?.failed?.raw || ""]); },
    paintBirth: () => painted.push(["again", sandbox.born.text, sandbox.born.failed.raw]),
    toast: (text) => painted.push(["toast", text]),
    whereAmI: () => ({ screen: "draft" }), fitMission() {}, draftTrouble: () => painted.push(["draft"])
  };
  createContext(sandbox);
  runInContext(`var pendingBirth = null;\nvar born = null;\nvar shown = "";\nvar whereWanted = "local";\nvar DRAFT_BOX = { tray: "draftTray", pictures: [], files: [] };\n${functions}`, sandbox);
  return { painted, sandbox, turn: () => change() };
}

test("a chat that fails before its screen is up shows the message and the reason once the screen comes", () => {
  const it = stageScreenChange();
  it.sandbox.showBeingBorn("sort the bills", []);
  it.sandbox.giveUpBirth(new Error("no room"));
  assert.deepEqual(it.painted, [], "nothing shows over the screen that is leaving");
  it.turn();
  assert.deepEqual(it.painted, [[":opening", "sort the bills", "no room"]]);
});

test("a chat that opens before its screen is up lands on the chat itself", () => {
  const it = stageScreenChange();
  it.sandbox.showBeingBorn("sort the bills", []);
  it.sandbox.becomeSeat("bills");
  it.turn();
  assert.deepEqual(it.painted, [["bills", "sort the bills", ""]]);
});

const policyOf = (text) => text.split(";").map((one) => one.trim()).filter(Boolean);

test("a page the chat drew reaches no network on the phone, and its host comes from the server sandboxed by its own response", async () => {
  const { PAGE_HOST, PAGE_HOST_POLICY, PAGE_PING_MESSAGE, PAGE_POLICY, PAGE_READY_MESSAGE, PAGE_SHOWN_MESSAGE, PAGE_SOURCE_MESSAGE, dressPage } = await import("../phone/pages.mjs");
  const desktop = [...readFileSync(join(HERE, "..", "app", "src", "app", "page-dress.js"), "utf8").match(/const PAGE_POLICY = \[([\s\S]*?)\]\.join/)[1].matchAll(/"([^"]+)"/g)].map((one) => one[1]);
  const phone = policyOf(PAGE_POLICY);
  assert.deepEqual(phone, desktop.map((rule) => (rule.startsWith("connect-src") ? "connect-src 'none'" : rule.split(" ").filter((word) => word !== "https:").join(" "))), "the phone differs from the desktop only by reaching no network: no https source and no connection, since the phone has no guard for private addresses");
  assert.ok(phone.includes("webrtc 'block'"));
  assert.doesNotMatch(PAGE_POLICY, /https:|http:|\*/);
  assert.deepEqual(policyOf(PAGE_HOST_POLICY), ["sandbox allow-scripts", ...phone, "frame-ancestors 'self'"]);

  const dataDir = mkdtempSync(join(tmpdir(), "hive-page-host-"));
  const broker = createSyncBroker({ dataDir, audience: newIdentity("pod").fingerprint, owner: "jonas" });
  const http = createServer((request, response) => serveSync(broker, request, response, new URL(request.url, "http://sync")));
  await new Promise((ready) => http.listen(0, "127.0.0.1", ready));
  try {
    const host = await fetch(`http://127.0.0.1:${http.address().port}${PAGE_HOST}`);
    assert.equal(host.status, 200);
    assert.equal(host.headers.get("content-security-policy"), PAGE_HOST_POLICY, "the host is sandboxed by the response, so even opened on its own it has no origin of the phone");
    assert.equal(host.headers.get("referrer-policy"), "no-referrer");
    const page = await fetch(`http://127.0.0.1:${http.address().port}/phone/`);
    assert.doesNotMatch(page.headers.get("content-security-policy"), /sandbox/);
  } finally {
    await new Promise((done) => http.close(done));
    broker.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
  const sw = readFileSync(join(HERE, "phone", "sw.js"), "utf8");
  assert.ok(!JSON.parse(sw.match(/const FILES = (\[[^\]]+\]);/)[1]).includes(PAGE_HOST), "a sandboxed frame is never served by the worker, so the host is not cached for it");

  const script = readFileSync(join(HERE, "phone", "page-host.html"), "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const word of [PAGE_READY_MESSAGE, PAGE_SOURCE_MESSAGE]) assert.ok(script.includes(`"${word}"`), `the host does not speak ${word}`);
  const parent = { said: [], postMessage(message) { this.said.push(message); } };
  const listeners = new Map();
  const written = [];
  const sandbox = {
    parent,
    addEventListener: (kind, fn) => listeners.set(kind, fn),
    removeEventListener: (kind) => listeners.delete(kind),
    document: { open: () => written.push("open"), write: (html) => written.push(html), close: () => written.push("close") }
  };
  sandbox.window = sandbox;
  createContext(sandbox);
  runInContext(script, sandbox);
  assert.deepEqual(JSON.parse(JSON.stringify(parent.said)), [{ type: PAGE_READY_MESSAGE }]);
  listeners.get("message")({ source: { stranger: true }, data: { type: PAGE_SOURCE_MESSAGE, html: "<p>de outro</p>" } });
  listeners.get("message")({ source: parent, data: { type: "other", html: "<p>x</p>" } });
  assert.deepEqual(written, [], "the host writes only what its parent sends");
  const take = listeners.get("message");
  take({ source: parent, data: { type: PAGE_SOURCE_MESSAGE, html: "<p>funil</p>" } });
  take({ source: parent, data: { type: PAGE_SOURCE_MESSAGE, html: "<p>de novo</p>" } });
  assert.deepEqual(written, ["open", "<p>funil</p>", "close"], "the host writes the page once");

  const dressed = dressPage("<p>x</p>");
  assert.match(dressed, /^<!DOCTYPE html><meta charset="utf-8">.*<meta http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*connect-src 'none'/);
  assert.ok(dressed.includes(PAGE_SHOWN_MESSAGE) && dressed.includes(PAGE_PING_MESSAGE) && dressed.indexOf(PAGE_SHOWN_MESSAGE) < dressed.indexOf("<p>x</p>"), "the page says it is there before its own code runs, holding the parent before the page can shadow it");
  assert.doesNotMatch(dressed, /hive-page-height/);
  assert.match(dressPage("<!doctype html><p>x</p>", { report: true }), /^<!doctype html><meta charset="utf-8">[\s\S]*hive-page-height[\s\S]*<p>x<\/p>$/);
});

test("before any code of the page runs, the phone puts the desktop's own shield in the page: no WebRTC and no frame of its own", async () => {
  const { PAGE_POLICY, PAGE_HOST_POLICY, dressPage } = await import("../phone/pages.mjs");
  const { PAGE_SHIELD } = await import("../phone/page-shield.mjs");
  assert.ok(policyOf(PAGE_POLICY).includes("webrtc 'block'") && policyOf(PAGE_HOST_POLICY).includes("webrtc 'block'"), "where the browser knows the directive, the policy blocks WebRTC too");
  const dressed = dressPage('<p>x</p><template shadowrootmode="closed"><iframe></iframe></template><script>page()</script>', { report: true });
  const scripts = [...dressed.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts[0][1], PAGE_SHIELD, "the shield is the first script of the page");
  assert.ok(scripts[0].index < dressed.indexOf("<p>x</p>") && scripts.at(-1)[1] === "page()", "the shield comes before the page's markup and code");
  assert.doesNotMatch(dressed, /\sshadowrootmode=/i, "a declarative shadow root would hide a frame from the shield");
});

const appPiece = (app, name) => app.match(new RegExp(`(?:async )?function ${name}\\(.*\\{\\n[\\s\\S]*?\\n\\}\\n`))[0];

function fakeDom() {
  const node = (tag) => {
    const el = {
      tagName: tag.toUpperCase(), attrs: {}, style: {}, dataset: {}, children: [], listeners: {}, isConnected: true, textContent: "", className: "", type: "",
      setAttribute(name, value) { this.attrs[name] = String(value); },
      getAttribute(name) { return this.attrs[name] ?? null; },
      addEventListener(kind, fn) { (this.listeners[kind] ||= []).push(fn); },
      appendChild(child) { this.children.push(child); return child; },
      replaceChildren(...kids) { for (const kid of this.children) kid.isConnected = false; this.children = kids; },
      fire(kind) { for (const fn of this.listeners[kind] || []) fn(); }
    };
    return el;
  };
  return { createElement: node };
}

test("the phone draws the page in a sandboxed frame of its own, hands the page only to that frame, sizes it only by that frame's window, and closes a page that leaves", async () => {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const timers = new Map();
  let made = 0;
  const sandbox = {
    document: fakeDom(),
    t: (text) => text,
    pageSourceOf: async () => "<p>funil</p>",
    dressPage: (html, { report }) => `${report ? "R" : ""}${html}`,
    PAGE_POLICY: "default-src 'none'",
    PAGE_HOST: "/phone/page-host",
    PAGE_READY_MESSAGE: "hive-page-ready", PAGE_SOURCE_MESSAGE: "hive-page-source", PAGE_SHOWN_MESSAGE: "hive-page-shown", PAGE_PING_MESSAGE: "hive-page-ping", PAGE_HEIGHT_MESSAGE: "hive-page-height",
    PAGE_ANSWER_MS: 5000,
    timers,
    setTimeout: (fn, ms) => { made += 1; timers.set(made, { fn, ms }); return made; },
    clearTimeout: (id) => { timers.delete(id); },
    pageHeightOf: (raw) => Math.min(2000, Math.max(80, Number(raw) || 480)),
    fitHeightOf: (raw) => (Number(raw) > 0 ? Math.min(2000, Math.max(80, Math.ceil(raw))) : 0),
    GROWTH_WINDOW_MS: 3000, GROWTH_STEPS: 12,
    pageFrames: new Map(), pageGrowth: new WeakMap(),
    Date
  };
  createContext(sandbox);
  runInContext(`const PAGE_MESSAGES = new Set([PAGE_READY_MESSAGE, PAGE_SHOWN_MESSAGE, PAGE_HEIGHT_MESSAGE]);\n${["grewTooOften", "fitPageFrame", "heardPage", "pageNoteInto", "pageFrameInto", "pageInto"].map((name) => appPiece(app, name)).join("\n")}`, sandbox);

  const box = sandbox.document.createElement("div");
  await sandbox.pageInto(box, { seat: "funil", blob: "b1", title: "o funil", height: 5000, fit: true });
  const frame = box.children[0];
  assert.equal(frame.tagName, "IFRAME");
  assert.equal(frame.getAttribute("sandbox"), "allow-scripts", "the frame is sandboxed by its attribute for its whole life, so anywhere it navigates has no origin of the phone");
  assert.equal(frame.src, "/phone/page-host");
  assert.equal(frame.getAttribute("csp"), "default-src 'none'");
  assert.equal(frame.getAttribute("referrerpolicy"), "no-referrer");
  assert.equal(frame.style.height, "2000px");

  const said = [];
  frame.contentWindow = { postMessage: (message, target) => said.push({ message, target }) };
  const stranger = { postMessage: (message) => said.push({ stranger: message }) };
  sandbox.heardPage({ source: stranger, data: { type: "hive-page-ready" } });
  sandbox.heardPage({ source: null, data: { type: "hive-page-ready" } });
  assert.deepEqual(said, [], "only the frame's own window gets the page");
  sandbox.heardPage({ source: frame.contentWindow, data: { type: "hive-page-ready" } });
  assert.deepEqual(JSON.parse(JSON.stringify(said)), [{ message: { type: "hive-page-source", html: "R<p>funil</p>" }, target: "*" }]);

  sandbox.heardPage({ source: stranger, data: { type: "hive-page-height", height: 300 } });
  assert.equal(frame.style.height, "2000px", "another window does not size this frame");
  sandbox.heardPage({ source: frame.contentWindow, data: { type: "hive-page-height", height: 312.4 } });
  assert.equal(frame.style.height, "313px");
  for (let step = 0; step < 20; step += 1) sandbox.heardPage({ source: frame.contentWindow, data: { type: "hive-page-height", height: 400 + step * 10 } });
  assert.equal(frame.dataset.fit, "held", "a page that keeps growing is held where it is");

  const runTimers = () => { const due = [...sandbox.timers.values()]; sandbox.timers.clear(); for (const one of due) one.fn(); };
  said.length = 0;
  frame.fire("load");
  assert.equal(JSON.parse(JSON.stringify(said))[0].message.type, "hive-page-ping", "every load asks the frame whether the page is still the one it was given");
  assert.equal([...sandbox.timers.values()][0].ms, 5000);
  sandbox.heardPage({ source: stranger, data: { type: "hive-page-shown" } });
  assert.equal(sandbox.timers.size, 1, "a stranger cannot answer for the frame");
  sandbox.heardPage({ source: frame.contentWindow, data: { type: "hive-page-shown" } });
  runTimers();
  assert.equal(box.children[0], frame, "a page that answers stays");
  frame.fire("load");
  sandbox.heardPage({ source: frame.contentWindow, data: { type: "hive-page-ready" } });
  runTimers();
  assert.equal(box.children[0], frame, "a host that loaded again gets the page again and stays");
  frame.fire("load");
  runTimers();
  assert.notEqual(box.children[0], frame, "a load nobody answers for means the frame went to another address, and the page is closed");
  assert.equal(box.children[0].textContent, "the page tried to open another address and was closed");
  assert.equal(sandbox.pageFrames.has(frame), false);
  frame.fire("load");
  assert.equal(sandbox.timers.size, 0, "a closed frame is not watched any more");

  const full = sandbox.document.createElement("div");
  await sandbox.pageInto(full, { seat: "funil", blob: "b1", title: "o funil", fit: false });
  assert.equal(full.children[0].style.height, undefined);
  assert.equal(sandbox.pageFrames.get(full.children[0]).html, "<p>funil</p>", "full screen measures nothing");
});

test("the phone tells the computer once that a finished chat was seen, and only while the person looks at it", async () => {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const code = app.match(/function tellSeen\([\s\S]*?\n\}\n/)[0];
  const asked = [];
  const page = createContext({ Date, SEEN_TOLD_MS: 3 * 3600 * 1000, seenTold: new Map(), document: { hidden: false }, device: { person: "jonas", ask: async (...one) => { asked.push(one); } } });
  runInContext(code, page);
  const now = Date.now();
  const held = (at, ...after) => ({ events: [{ value: { type: "user" } }, { value: { type: "result", ts: new Date(at).toISOString() } }, ...after.map((type) => ({ value: { type } }))] });
  const seat = { id: "agenda", person: "jonas", runner: "mac", online: true, closedAt: 0 };
  page.document.hidden = true;
  page.tellSeen(seat, held(now - 5000));
  page.document.hidden = false;
  page.tellSeen({ ...seat, person: "maria" }, held(now - 5000));
  page.tellSeen({ ...seat, online: false }, held(now - 5000));
  page.tellSeen(seat, held(now - 4 * 3600 * 1000));
  page.tellSeen(seat, { events: [{ value: { type: "user" } }] });
  page.tellSeen(null, null);
  assert.deepEqual(asked, []);
  page.tellSeen(seat, held(now - 5000));
  page.tellSeen(seat, held(now - 5000, "title"));
  assert.deepEqual(asked.map(([to, kind, said]) => [to, kind, said.seat, said.at]), [["mac", "seen", "agenda", now - 5000]]);
  page.tellSeen(seat, held(now - 1000));
  assert.equal(asked.length, 2, "the next turn is told again");
  let answers = false;
  page.device.ask = async (...one) => { asked.push(one); if (!answers) throw new Error("the computer did not answer in time"); };
  page.tellSeen(seat, held(now));
  await new Promise((done) => setTimeout(done, 5));
  answers = true;
  page.tellSeen(seat, held(now));
  page.tellSeen(seat, held(now));
  assert.equal(asked.length, 4, "what the computer did not hear is told once more");
});

test("what lands in the open chat paints on the next frame, even while the list behind it waits its turn", () => {
  const app = readFileSync(join(HERE, "phone", "app.js"), "utf8");
  const code = app.slice(app.indexOf("const FLEET_UNDER_EVERY_MS"), app.indexOf("const spoken ="));
  const painted = [];
  const frames = [];
  const timers = [];
  const clock = { now: 10000 };
  const page = createContext({
    shown: "one",
    Date: { now: () => clock.now },
    requestAnimationFrame: (run) => frames.push(run),
    setTimeout: (run, ms) => timers.push({ run, ms }),
    paintThread: () => painted.push("chat"),
    paintFleet: () => { painted.push("list"); runInContext("fleetPaintedAt = Date.now()", page); }
  });
  runInContext(code, page);
  const lands = () => { runInContext("askPaint({ fleet: true, thread: true })", page); frames.splice(0).forEach((run) => run()); };
  lands();
  clock.now += 100;
  lands();
  clock.now += 100;
  lands();
  assert.deepEqual(painted, ["chat", "list", "chat", "chat"]);
  assert.equal(timers.length, 1);
  clock.now += 1400;
  timers[0].run();
  frames.splice(0).forEach((run) => run());
  assert.deepEqual(painted, ["chat", "list", "chat", "chat", "list"]);
});
