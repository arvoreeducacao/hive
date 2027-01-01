import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sayPage, MAP_CEILING } from "../assets/page-map.mjs";
import { registerBrowserRoutes, browserState } from "../routes/browser.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const server = readFileSync(join(here, "..", "server.mjs"), "utf8");
const browserRoutes = readFileSync(join(here, "..", "routes", "browser.mjs"), "utf8");
const panes = readFileSync(join(here, "..", "src", "app", "chat-and-panes.js"), "utf8");
const ops = readFileSync(join(here, "..", "src", "app", "browser-ops.js"), "utf8");
const hands = readFileSync(join(here, "..", "main", "seat-hands.js"), "utf8");
const core = readFileSync(join(here, "..", "src", "app", "core.js"), "utf8");
const main = readFileSync(join(here, "..", "main.js"), "utf8");
const preload = readFileSync(join(here, "..", "main", "preload.js"), "utf8");
const map = readFileSync(join(here, "..", "assets", "page-map.mjs"), "utf8");

const cut = (text, from, to, what) => {
  const a = text.indexOf(from);
  assert.ok(a >= 0, `${what}: missing ${from}`);
  const b = text.indexOf(to, a);
  assert.ok(b > a, `${what}: missing ${to}`);
  return text.slice(a, b);
};

test("the page is read as roles, names and values — the shape a form can be filled from", () => {
  const said = sayPage({
    url: "http://localhost:3000/writing", title: "Cronograma",
    rows: [
      { ref: "e1", role: "heading", depth: 0, name: "Cronograma", value: "", marks: [] },
      { ref: "e4", role: "textbox", depth: 1, name: "Data de entrega", value: "27/08/2026", marks: ["required"] },
      { ref: "e8", role: "button", depth: 1, name: "Salvar", value: "", marks: ["disabled"] },
      { ref: "e9", role: "link", depth: 1, name: "voltar", value: "", marks: [], url: "/writing" }
    ]
  });
  assert.match(said, /Cronograma — http:\/\/localhost:3000\/writing/);
  assert.match(said, /- heading "Cronograma" \[ref=e1\]/);
  assert.match(said, / {2}- textbox "Data de entrega" = "27\/08\/2026" \[required\] \[ref=e4\]/);
  assert.match(said, /button "Salvar" \[disabled\] \[ref=e8\]/);
  assert.match(said, /link "voltar" → \/writing \[ref=e9\]/);
});

test("the app can actually load the module it maps pages with", () => {
  assert.match(server, /"\/assets\/page-map\.mjs": \["assets\/page-map\.mjs", "text\/javascript"\]/, "an import the server does not serve takes the whole page down");
  assert.match(core, /import \{ readPage, sayPage, reachRef, glideToRef, boxesOfRefs, chooseOption, lookFor, markUpload, forgetUpload \} from "\/assets\/page-map\.mjs";/);
});

test("the map is taken in the page and the refs are kept there, not in the app", () => {
  assert.match(map, /window\.__hiveRefs = seen;/);
  const reach = cut(map, "export function reachRef(ref) {", "\n}\n", "page-map.mjs");
  assert.match(reach, /no map of this page yet — browser_snapshot first/);
  assert.match(reach, /left the page — browser_snapshot again/);
  assert.match(reach, /scrollIntoView/, "an element out of view is brought in before it is clicked");
});

test("the seat acts through a real mouse and a real keyboard, never a javascript call", () => {
  const click = cut(panes, "async function runBrowserClick(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(click, /window\.seatBrowser\.input\(found\.wcId, \{ kind: "click", x: found\.at\.x, y: found\.at\.y, button: job\.button \|\| "left"/);
  assert.ok(!click.includes(".click()"), "el.click() is not what a person does");
  assert.match(hands, /Input\.dispatchMouseEvent/);
  assert.match(main, /onThePage\("seat-browser:input", \(wc, act\) => seatHands\.act\(wc, act \|\| \{\}\)\)/);
  const reached = cut(main, "const onThePage = (channel, run) =>", "\n  });\n", "main.js");
  assert.match(reached, /if \(!isHiveWindow\(event\.sender\)\) return \{ error/, "only a window of the hive drives a page");
  assert.match(reached, /if \(!wc\) return \{ error: "not a seat browser tab" \}/, "input only ever reaches a seat tab");
  assert.match(preload, /input: \(wcId, act\) => ipcRenderer\.invoke\("seat-browser:input", wcId, act\)/);
});

test("the seat's keys never go through the devtools keyboard, which lands them in the person's composer", () => {
  assert.ok(!hands.includes("Input.insertText"), "a hidden tab's text went to whatever the hive had focused");
  assert.ok(!hands.includes("Input.dispatchKeyEvent"), "a hidden tab's Enter sent the chat the person was writing");
});

test("a seat's click gives the focus back to what the person was typing in", () => {
  const born = cut(panes, "function bornWebFrame(yard, name, t) {", "\n}\n", "chat-and-panes.js");
  assert.match(born, /frame\.addEventListener\("focus", \(\) => \{\n\s+if \(pageMayHoldFocus\(name\) && frameIsUpFront\(name, frame\)\) return letTabSound\(t, frame\);\n\s+const back = pageThePersonWasIn\(frame\) \|\| personsFocus;\n\s+if \(back\?\.isConnected\) back\.focus\(\{ preventScroll: true \}\);/);
  assert.match(panes, /if \(!ev\.target\.closest\?\.\("#webyard"\)\) personsFocus = ev\.target;/, "the page's own focus is never what the person was on");
  assert.match(panes, /const pageMayHoldFocus = \(name\) => webYards\.get\(name\)\?\.classList\.contains\("onstage"\) && !seatHandsOnThePage\(name\);/, "only a page the person can see, and the seat is not clicking or typing on, keeps the focus");
});

test("a seat looking at the page never pulls the person out of the field they are typing in", () => {
  assert.match(panes, /const SEAT_HAND_OPS = new Set\(\["click", "hover", "type", "key", "step", "choose", "upload", "aim", "fill", "drag", "form"\]\);/, "a shot, an eval or a navigation is not the seat's hands on the page");
  const drive = cut(panes, "function driveBrowsers() {", "\n}\n", "chat-and-panes.js");
  assert.match(drive, /if \(SEAT_HAND_OPS\.has\(job\.op\)\) \{\n\s+handJobs\.add\(job\.id\);\n\s+markSeatHands\(s\.name, 1\);/);
  assert.match(panes, /if \(name && handJobs\.delete\(id\)\) markSeatHands\(name, -1\);/);
  assert.match(panes, /const pageThePersonWasIn = \(frame\) =>\n\s+lastFocus !== frame && lastFocus\?\.isConnected && lastFocus\.matches\?\.\("#webyard \.yard\.onstage webview:not\(\.off\):not\(\.behind\)"\) \? lastFocus : null;/, "focus stolen from a page the person was in goes back to that page, not to the chat");
});

test("typing replaces what the field had, and only presses Enter when asked", () => {
  const fn = cut(ops, "async function runBrowserType(name, id, job) {", "\n}\n", "browser-ops.js");
  assert.match(fn, /if \(job\.submit\)/);
  const write = cut(ops, "async function writeInField(name, frame, ref, text) {", "\n}\n", "browser-ops.js");
  assert.match(write, /inThePage\(frame, selectField, ref\)/);
  assert.match(write, /typeAsAHand\(name, found\.wcId, text, saying\)/);
  assert.match(cut(map, "export function selectField(ref) {", "\n}\n", "page-map.mjs"), /ownerDocument \|\| document\)\.execCommand\("selectAll"\)/, "a field inside a frame is selected in the frame's own document");
  const hand = cut(panes, "async function typeAsAHand(name, wcId, text, saying) {", "\n}\n", "chat-and-panes.js");
  assert.match(hand, /typingPieces\(text\) : \[\{ text, pause: 0 \}\]/, "nobody watching means the whole text at once");
  assert.match(hand, /input\(wcId, \{ kind: "text", text: piece\.text \}\)/, "the letters still go through a real keyboard");
});

test("typing waits for the click to land the focus before the first letter", () => {
  const fn = cut(ops, "async function writeInField(name, frame, ref, text) {", "\n}\n", "browser-ops.js");
  const click = fn.indexOf("clickOnField(");
  const settle = fn.indexOf("pause(FOCUS_SETTLE)");
  const typed = fn.indexOf("typeAsAHand(");
  assert.ok(click > 0 && settle > click && typed > settle, "the first letter of Natália went nowhere");
});

test("a point off the screenshot is clicked where the screenshot shows it, at the page's own scale", () => {
  assert.match(panes, /shotWidthOf\.set\(name, img\.getSize\(\)\.width\);/, "every screenshot remembers how wide it was");
  const point = cut(panes, "async function pointOnThePage(frame, name, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(point, /const scale = shot && wide \? wide \/ shot : 1;/);
  const click = cut(panes, "async function runBrowserClick(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(click, /reachOrPoint\(name, frame, job\)/);
  const hover = cut(panes, "async function runBrowserHover(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(hover, /kind: "hover", x: found\.at\.x, y: found\.at\.y/);
  const drive = cut(panes, "function driveBrowsers() {", "\n}\n", "chat-and-panes.js");
  assert.match(drive, /else if \(job\.op === "hover"\) runBrowserHover\(s\.name, job\.id, job\);/);
});

test("click and hover take a ref or a point, and turn away anything else", async () => {
  const routes = new Map();
  registerBrowserRoutes((method, path, handler) => routes.set(path, handler), {
    isSeatName: () => true,
    bodyOf: async (req) => req.body,
    fleet: new Map(),
    saveFiles: async () => ({ files: [] }),
    onTheServer: async () => {},
    cloudReach: {},
    typeText: async () => {}
  });
  const url = new URL("http://hive/api/browser/click");
  const turnedAway = [];
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = () => 1;
  try {
    routes.get("/api/browser/click")({ body: { name: "point-seat", x: 1155.4, y: 404 } }, {}, url, () => {});
    routes.get("/api/browser/hover")({ body: { name: "point-seat", ref: "e12" } }, {}, url, () => {});
    await routes.get("/api/browser/hover")({ body: { name: "point-seat", x: -3, y: 10 } }, {}, url, (out, code) => turnedAway.push({ out, code }));
    await new Promise((settle) => setImmediate(settle));
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  const ops = browserState("point-seat").ops.map(({ id, ...op }) => op);
  assert.deepEqual(ops, [{ op: "click", x: 1155, y: 404 }, { op: "hover", ref: "e12" }]);
  assert.equal(turnedAway[0].code, 400);
  assert.match(turnedAway[0].out.error, /a ref looks like e12 .* or give x and y from browser_screenshot/);
});

test("the routes check the ref before it reaches the page, and hold the job like the others", () => {
  const click = cut(browserRoutes, '"/api/browser/click"', '"/api/browser/type"', "routes/browser.mjs");
  assert.match(click, /REF_SHAPE\.test\(ref\)/);
  assert.match(click, /return \{ op: "click", ref, \.\.\.how \}/);
  const type = cut(browserRoutes, '"/api/browser/type"', '"/api/browser/key"', "routes/browser.mjs");
  assert.match(type, /text\.length > TEXT_CEILING/, "a field is not a file upload");
  const wait = cut(browserRoutes, '"/api/browser/wait"', '"/api/browser/choose"', "routes/browser.mjs");
  assert.match(wait, /Math\.min\(60, Math\.max\(1, Number\(asked\.seconds\) \|\| 10\)\)/);
  assert.match(wait, /\(seconds \+ 5\) \* 1000/, "the wait outlives what it is waiting for");
  const held = cut(browserRoutes, "const held = (op, timeout", "const seatSide", "routes/browser.mjs");
  assert.match(held, /holdBrowserOp\(asked\.name, built/, "every held route waits on the same job queue");
});

test("browser operations keep their short and long timeout groups", async () => {
  const routes = new Map();
  registerBrowserRoutes((method, path, handler) => routes.set(path, handler), {
    isSeatName: () => true,
    bodyOf: async (req) => req.body,
    fleet: new Map(),
    saveFiles: async () => ({ files: [] }),
    onTheServer: async () => {},
    cloudReach: {},
    typeText: async () => {}
  });
  const waits = [];
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, wait) => {
    waits.push(wait);
    queueMicrotask(fn);
    return 1;
  };
  try {
    const json = () => {};
    await routes.get("/api/browser/shoot")({ body: { name: "seat" } }, {}, new URL("http://hive/api/browser/shoot"), json);
    await routes.get("/api/browser/map")({ body: { name: "seat" } }, {}, new URL("http://hive/api/browser/map"), json);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  assert.deepEqual(waits, [12000, 20000]);
});

test("the wait polls the page and gives up out loud", () => {
  const fn = cut(panes, "async function runBrowserWait(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(fn, /lookFor, job\.text, job\.gone === true/);
  assert.match(fn, /did not show up in \$\{job\.seconds\}s/);
  assert.match(fn, /was still there after \$\{job\.seconds\}s/);
});

test("the map reaches where a screenshot cannot: shadow roots, same-origin frames, text", () => {
  const read = cut(map, "export function readPage(", "\nexport function sayPage", "page-map.mjs");
  assert.match(read, /if \(el\.shadowRoot\)/, "a component that hides its insides is still a screen");
  assert.match(read, /el\.tagName === "IFRAME"/);
  assert.match(read, /this frame is from another origin and cannot be read/, "what cannot be read is said, not skipped in silence");
  assert.match(read, /keep\(\{ role: "text", depth, text: said \}\)/, "loose text is part of the screen");
  assert.match(read, /cursor === "pointer"/, "a div that acts like a button is one");
  assert.match(read, /aria-hidden"\) === "true"/, "what the page hides from a reader is hidden from the seat too");
});

test("a ref inside a frame is clicked where the frame really is", () => {
  const reach = cut(map, "export function reachRef(ref) {", "\n}\n", "page-map.mjs");
  assert.match(reach, /const frame = host \? host\.getBoundingClientRect\(\) : \{ left: 0, top: 0 \};/);
  assert.match(reach, /x: frame\.left \+ box\.left/, "without the frame offset the click lands somewhere else on the page");
});

test("a page too big to read says which way out it has", () => {
  const said = sayPage({ url: "u", title: "t", cut: true, rows: [] });
  assert.match(said, new RegExp(`cut at ${MAP_CEILING} elements`));
  assert.match(said, /browser_snapshot again with within/);
});

test("the seat opens its own tabs, and the cap answers with what to do", () => {
  const fn = cut(panes, "function runBrowserTabs(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(fn, /already has \$\{WEB_TAB_CAP\} pages open/);
  assert.match(fn, /if \(job\.act === "open"\)/);
  assert.match(fn, /drivenTab\.set\(name, tab\.id\)/, "select must move the seat's tab, not the person's");
  assert.doesNotMatch(fn, /web\.active = /, "the seat must never write the tab the person is looking at");
  assert.match(fn, /closeWebTab\(name, tab\.id\)/);
  const route = cut(browserRoutes, '"/api/browser/tabs"', '"/api/browser/step"', "routes/browser.mjs");
  assert.match(route, /\["list", "open", "select", "close"\]\.includes\(act\)/);
});

test("back, forward and reload wait for the page to land before answering", () => {
  const fn = cut(panes, "async function runBrowserStep(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(fn, /!frame\.canGoBack\(\)/);
  assert.match(fn, /!frame\.canGoForward\(\)/);
  assert.match(fn, /did-stop-loading/);
  const route = cut(browserRoutes, '"/api/browser/step"', '"/api/browser/upload"', "routes/browser.mjs");
  assert.match(route, /\["back", "forward", "reload"\]\.includes\(way\)/);
});

test("a dropdown is chosen by what it reads on screen, and a wrong option lists the right ones", () => {
  const fn = cut(map, "export function chooseOption(ref, wanted) {", "\n}\n", "page-map.mjs");
  assert.match(fn, /is not one of the options/);
  assert.match(fn, /new Event\("change", \{ bubbles: true \}\)/, "a framework listens to change, not to the assignment");
  assert.match(fn, /is a \$\{el\.tagName\.toLowerCase\(\)\}, not a dropdown/);
});

test("a file only reaches a page if it is a real file and not a secret", () => {
  const guard = cut(browserRoutes, "const refuseFile = (path) => {", "\n};", "routes/browser.mjs");
  assert.match(guard, /is not a full path/);
  assert.match(guard, /looks like a secret, and a page is never where one goes/);
  assert.match(guard, /bigger than \$\{Math\.round\(UPLOAD_CEILING/);
  for (const secret of ["SECRET_PATHS", "SECRET_KINDS"]) assert.ok(browserRoutes.includes(secret), `${secret} is missing`);
  const kept = cut(browserRoutes, "const SECRET_PATHS =", "\n", "routes/browser.mjs");
  for (const dir of ["ssh", "aws", "gnupg", "hive", "claude", "codex", "kimi", "kiro", "cursor", "opencode", "env", "credentials"]) {
    assert.ok(kept.includes(dir), `${dir} is not on the refused list — every agent's home holds a token`);
  }
  const route = cut(browserRoutes, '"/api/browser/upload"', '"/api/browser/drag"', "routes/browser.mjs");
  assert.match(route, /files\.length > UPLOAD_MOST/);
  assert.match(route, /const no = refuseFile\(file\)/);
});

test("a file field the page hides is still on the map — that is how uploads are built", () => {
  const read = cut(map, "export function readPage(", "\nexport function sayPage", "page-map.mjs");
  assert.match(read, /const fileField = \(el\) => el\.tagName === "INPUT"/);
  assert.match(read, /if \(fileField\(el\)\) return false;/, "display:none on the real input is the normal way to style an upload");
});

test("the file field is held only while the upload lasts, whatever root it lives in", () => {
  const mark = cut(map, "export function markUpload(ref, many = false) {", "\n}\n", "page-map.mjs");
  assert.match(mark, /one\.shadowRoot && within\(one\.shadowRoot\)/, "a field inside an open shadow root is still a field");
  assert.doesNotMatch(mark, /found\.host/, "a field inside a frame of the same page takes files too");
  const fn = cut(panes, "async function runBrowserUpload(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(fn, /const files = \[\.\.\.job\.files\]\.map\(String\)/, "the list of the job is a live proxy, and a proxy cannot be cloned on its way to the shell");
  assert.match(fn, /inThePage\(frame, forgetUpload\)/, "the mark never outlives the upload");
  assert.match(hands, /DOM\.setFileInputFiles/);
});

test("the calls a page makes are kept per tab, and start over on each new page", () => {
  const watch = cut(main, "const watchNetwork = (guest) => {", "\n  };", "main.js");
  assert.match(watch, /Network\.requestWillBeSent/);
  assert.match(watch, /Network\.responseReceived/);
  assert.match(watch, /Network\.loadingFailed/);
  assert.match(watch, /params\.type === "Document"[^\n]*kept\.length = 0/, "a new page starts a new list");
  assert.match(watch, /kept\.splice\(0, kept\.length - NET_KEEP\)/, "the list never grows without end");
  assert.match(main, /guest\.once\("destroyed", \(\) => seatNet\.delete\(guest\.id\)\)/);
  assert.match(watch, /Network\.enable[^\n]*\.catch\(\(\) => \{\}\)/, "a window that closes at once leaves no unhandled rejection behind");
  const fn = cut(panes, "async function runBrowserNetwork(name, id, job) {", "\n}\n", "chat-and-panes.js");
  assert.match(fn, /c\.failed \|\| c\.status >= 400/);
  assert.match(fn, /no call on this page failed/);
});
