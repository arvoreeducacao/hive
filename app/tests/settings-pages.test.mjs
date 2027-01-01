import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const told = [];
let answers = {};
globalThis.fetch = async (path, options) => {
  const method = options?.method || "GET";
  const body = options?.body ? JSON.parse(options.body) : null;
  if (method === "POST") told.push([String(path), body]);
  const key = Object.keys(answers).find((one) => String(path).startsWith(one));
  const said = key ? answers[key] : {};
  const ok = said.status === undefined || said.status < 400;
  return { ok, status: said.status || 200, json: async () => said, text: async () => JSON.stringify(said) };
};
const { $ } = await app("core");
const { closePortaria, openPortaria } = await app("pod");
const { closeWorktrees, openWorktrees } = await app("worktrees");
const { closeExtensions, openExtensions, stepBackInExtensions } = await app("extensions");
await app("cell");

const NOW = Date.now();
const HOUR = 3600000;
const settle = () => new Promise((done) => setTimeout(done, 0));
const textOf = (el) => [...el.querySelectorAll("b")].map((one) => one.textContent);
const press = (el) => el.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true }));

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

async function inTheNewLook(open, close, check) {
  told.length = 0;
  document.body.classList.add("experience-raycast");
  wear("cell");
  open();
  await settle();
  try { await check(); } finally {
    close();
    wear("classic");
    document.body.classList.remove("experience-raycast");
    answers = {};
  }
}

const door = (extra = {}) => ({
  door: "cloud", peers: [], invites: [], used: [], pairing: null, phone: { enrolled: true, host: "https://hive.example/sync" },
  devices: [
    { fingerprint: "SHA256:phone", name: "Ana's phone", kind: "phone", pairedAt: NOW, lastSeen: NOW - 240000, online: false },
    { fingerprint: "SHA256:mac", name: "Ana's laptop", kind: "mac", here: true, pairedAt: NOW, lastSeen: NOW }
  ],
  ...extra
});

const devices = (check, extra) => {
  answers = { "/api/portaria": door(extra) };
  st.portaria = null;
  return inTheNewLook(openPortaria, closePortaria, () => check($("portaria")));
};

test("this computer comes first and cannot be removed, and every other device can", () => devices((page) => {
  const rows = [...page.querySelectorAll(".kp-item")];
  assert.deepEqual(textOf(page), ["This computer", "Ana's phone"]);
  assert.equal(rows[0].querySelector("button"), null);
  assert.equal(rows[1].querySelector('[data-pt="revoke"]').getAttribute("aria-label"), "Remove Ana's phone");
  assert.match(page.textContent, /Nobody else sees your chats/);
}));

test("a new device waits at the top with its code, and one press lets it in", () => devices(async (page) => {
  const [first] = page.querySelectorAll(".kp-item");
  assert.match(first.textContent, /Ana's tablet/);
  assert.match(first.textContent, /Waiting for you to allow it · The code on it must be ABCD\sEFGH\sJKLM/);
  const press1 = first.querySelector('[data-pt="allow"]');
  assert.equal(press1.getAttribute("aria-label"), "Allow Ana's tablet");
  assert.ok(first.querySelector('[data-pt="revoke"]'));
  press(press1);
  await settle();
  assert.deepEqual(told, [["/api/portaria/action", { op: "allow", fingerprint: "SHA256:tablet", link: "", check: "ABCD EFGH JKLM" }]]);
}, { devices: [
  { fingerprint: "SHA256:mac", name: "Ana's laptop", kind: "mac", here: true, check: "MMMM NNNN PPPP", pairedAt: NOW, lastSeen: NOW },
  { fingerprint: "SHA256:tablet", name: "Ana's tablet", kind: "phone", waiting: true, check: "ABCD EFGH JKLM", pairedAt: NOW, lastSeen: NOW, online: true }
] }));

test("a device that reads through the server says so", () => devices((page) => {
  assert.match(page.textContent, /The T3 Code app · Your server reads the chats it shows/);
}, { devices: [{ fingerprint: "SHA256:t3", name: "T3 Code", kind: "phone", hosted: true, pairedAt: NOW, lastSeen: NOW }] }));

test("removing a device asks inside the Hive, and says no when the person says no", () => devices(async (page) => {
  press(page.querySelector('[data-pt="revoke"]'));
  await settle();
  assert.ok($("confirm").classList.contains("on"), "the question is the Hive's own window");
  assert.match($("confirm").textContent, /Remove this device\?/);
  assert.deepEqual(told, []);
  (await app("pod")).closeConfirm(false);
  await settle();
  assert.deepEqual(told, []);
}));

test("a code for the phone comes with its picture, and one for a service comes with the address only", async () => {
  await devices((page) => {
    assert.ok(page.querySelector("svg.pt-qr"));
    assert.equal(page.querySelector(".kp-code output").textContent, "482 915");
  }, { pairing: { code: "482 915", kind: "phone", expiresAt: NOW + HOUR } });
  await devices((page) => {
    assert.equal(page.querySelector("svg.pt-qr"), null);
    assert.match(page.querySelector(".kp-code").textContent, /https:\/\/hive\.example\/sync/);
  }, { pairing: { code: "482 915", kind: "service", expiresAt: NOW + HOUR } });
});

test("the devices page waits with rows, and one that failed offers to try again", async () => {
  answers = { "/api/portaria": { error: "no server answered" } };
  st.portaria = null;
  await inTheNewLook(openPortaria, closePortaria, async () => {
    const page = $("portaria");
    assert.match(page.querySelector('[role="alert"]').textContent, /No server answered/);
    answers = { "/api/portaria": door() };
    press(page.querySelector("[data-page-again]"));
    assert.ok(page.querySelector(".kp-wait"), "while it reads again the page shows the shape of the rows");
    await settle();
    await settle();
    assert.equal(page.querySelector('[role="alert"]'), null);
    assert.deepEqual(textOf(page), ["This computer", "Ana's phone"]);
  });
});

const tree = (branch, extra = {}) => ({ repo: "web", branch, head: "4f2a91c", path: `/work/web/.worktrees/${branch}`, seat: "", loose: 0, ahead: 0, locked: false, keep: "", gone: false, idle: true, bytes: 1024 ** 3, touched: NOW - 9 * HOUR, ...extra });

const worktrees = (trees, check, extra = {}) => {
  answers = { "/api/worktrees": { hub: "/work", hours: 1, measuring: false, at: new Date(NOW).toISOString(), idle: 1, sweep: 1, stale: 0, staleBytes: 0, idleBytes: 1024 ** 3, bytes: 2 * 1024 ** 3, sized: true, trees, ...extra } };
  st.wt = null;
  st.wtQuery = "";
  return inTheNewLook(openWorktrees, closeWorktrees, () => check($("worktrees")));
};

test("the worktrees page is one list without the side by side window, and each row says what holds it", () => worktrees([tree("cart", { seat: "cart-seat", keep: "seat", idle: false }), tree("offers", { loose: 3, ahead: 1, keep: "loose" })], (page) => {
  assert.equal(page.classList.contains("pw"), false);
  assert.equal(page.querySelector(".pw-list"), null);
  const said = [...page.querySelectorAll(".kp-item p")].map((one) => one.textContent);
  assert.match(said[0], /in use by cart-seat$/);
  assert.match(said[1], /3 files nobody committed · 1 commit nobody pushed$/);
}));

test("the search of the worktrees keeps the offer to delete, and says when nothing has that name", () => worktrees([tree("cart"), tree("offers")], (page) => {
  const field = page.querySelector(".kp-search");
  field.value = "off";
  field.dispatchEvent(new dom.Event("input", { bubbles: true }));
  assert.deepEqual(textOf(page).slice(1), ["offers"]);
  field.value = "nothing like this";
  field.dispatchEvent(new dom.Event("input", { bubbles: true }));
  assert.match(page.textContent, /No branch, repo or path by that name/);
  assert.ok(page.querySelector('[data-wt-offer="sweep"]'));
}));

test("deleting the idle worktrees asks first with the same words of the button", () => worktrees([tree("cart")], async (page) => {
  press(page.querySelector('[data-wt-offer="sweep"]'));
  await settle();
  assert.match($("confirm").textContent, /Delete the idle worktrees\?/);
  assert.deepEqual(told, []);
  (await app("pod")).closeConfirm(false);
}));

test("worktrees the server could not read never look like an empty computer", () => worktrees([], (page) => {
  assert.match(page.querySelector('[role="alert"]').textContent, /The worktrees did not load/);
  assert.doesNotMatch(page.textContent, /No worktree here/);
}, { status: 500 }));

const extension = (name, extra = {}) => ({ name, title: name, origin: "hub", dir: `/x/${name}`, version: "1.0.0", description: `the ${name} one`, hooks: ["seat.title"], settings: {}, values: {}, enabled: true, loaded: true, on: true, skipped: [], problems: [], missing: [], ...extra });

const extensions = (list, check, extra = {}) => {
  answers = { "/api/extensions/catalog": { extensions: [] }, "/api/extensions": { extensions: list, ...extra } };
  st.extensions = [];
  st.extensionOpen = "";
  st.extensionsRead = false;
  st.extensionsView = "installed";
  return inTheNewLook(() => openExtensions(), closeExtensions, () => check($("extensions")));
};

test("an extension opens on its own page and Escape comes back to the list", () => extensions([extension("todoist", { settings: { token: { type: "password", label: "token", required: true } }, missing: ["token"], on: false }), extension("titles", { origin: "built-in" })], (page) => {
  assert.deepEqual([...page.querySelectorAll("h2")].map((one) => one.textContent), ["Came with the Hive", "From your team"], "a group with nothing in it is not on the page");
  assert.equal(page.querySelector(".xp-head"), null);
  assert.equal(stepBackInExtensions(), false);
  press(page.querySelector('[data-ex-item="hub/todoist"]'));
  assert.equal(page.querySelector(".xp-head h1").textContent, "todoist");
  assert.match(page.querySelector(".xp-head p").textContent, /Needs token before it runs/);
  assert.equal(page.querySelector('[data-ex-setting="token"]').type, "password");
  assert.equal(stepBackInExtensions(), true);
  assert.equal(page.querySelector(".xp-head"), null);
}));

test("the switch of a row turns the extension off without opening it", () => extensions([extension("titles")], async (page) => {
  press(page.querySelector('.kp-item [role="switch"]'));
  assert.deepEqual(told, [["/api/extensions/toggle", { name: "titles", enabled: false }]]);
  assert.equal(page.querySelector(".xp-head"), null);
}));

test("no extension yet points to where the team's ones are", () => extensions([], (page) => {
  press(page.querySelector(".kp-empty button"));
  assert.equal(page.querySelector('[data-ex-view="explore"]').getAttribute("aria-selected"), "true");
}));

test("the classic look keeps its own three pages", async () => {
  answers = { "/api/portaria": door() };
  st.portaria = null;
  openPortaria();
  await settle();
  assert.ok($("portaria").querySelector(".pt-zone"));
  assert.equal($("portaria").querySelector(".kp-col"), null);
  closePortaria();
});
