import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
let answer = {};
let refuse = "";
const sent = [];
const KEY = `SHA256:${"a".repeat(43)}`;
const inviteLink = (more = {}) => `hive://join?${new URLSearchParams({ at: "https://hive-rita.hive.example", key: KEY, token: "t1", ...more })}`;
let copied = "";
Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { copied = text; } } });
const reply = (said, status = 200) => ({ ok: status === 200, status, json: async () => said, text: async () => JSON.stringify(said) });
globalThis.fetch = async (path, init) => {
  const at = String(path);
  if (init?.method === "POST") sent.push([at, JSON.parse(init.body)]);
  if (at.startsWith("/api/portaria/action")) {
    const { op } = JSON.parse(init.body);
    const said = refuse ? { error: refuse } : op === "invite" ? { link: inviteLink() } : op === "join" ? { joined: true, peer: { name: "rita-moura", fingerprint: "k1" } } : { ok: true };
    return reply(said, refuse ? 400 : 200);
  }
  if (at.startsWith("/api/bonds")) {
    if (answer === "never") return new Promise(() => {});
    if (answer === "down") throw new Error("down");
    return reply(answer);
  }
  return reply({});
};
const { closePeople, openPeople, takeInviteLink } = await app("people-place");
const { readInvite } = await app("invite-scene");
await app("cell");

const el = (sel) => document.querySelector(`#people ${sel}`);
const all = (sel) => [...document.querySelectorAll(`#people ${sel}`)];
const settle = () => new Promise((done) => setTimeout(done, 20));
const press = async (one) => { one.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true })); await settle(); };
const partOf = (title) => all(".kp-part").find((one) => one.querySelector("h2").textContent === title);

const DAY = 86400000;
const people = [
  { dev: "rita-moura", key: "k1", knownAt: Date.now() - 9 * DAY, up: true, takes: true },
  { dev: "tadeu", key: "k2", knownAt: Date.now() - 2 * DAY, up: false, takes: false }
];
const bonds = [
  { id: "b1", state: "wanted", dev: "rita-moura", title: "Orders <b>", why: "Which fields?", mine: "", at: Date.now() },
  { id: "b2", state: "open", dev: "rita-moura", title: "Payments", mine: "crm", count: 2, lastAt: Date.now(), at: Date.now() },
  { id: "b3", state: "asked", dev: "tadeu", title: "", mine: "crm", at: Date.now() }
];
const full = { reached: true, people, bonds, invites: [{ link: "hive://invite/abc", expiresAt: Date.now() + DAY }] };

async function open(said, check, { hasServer = true } = {}) {
  answer = said;
  refuse = "";
  sent.length = 0;
  st.team = { ...(st.team || {}), me: "bento", sharing: true };
  st.data = { ...(st.data || {}), hasServer, sessions: [{ name: "crm", title: "The CRM", where: "local", state: "idle" }] };
  document.body.classList.add("look-cell");
  openPeople();
  await settle();
  try { await check(); } finally {
    closePeople();
    await settle();
  }
}

test("each kind of thing has its own list, and a row says who, what and since when", () => open(full, () => {
  assert.deepEqual(all(".kp-part h2").map((one) => one.textContent), ["Waiting for you", "Connected chats", "On your list", "Invites"]);
  assert.equal(partOf("Waiting for you").querySelector(".bond-card small").textContent, "Orders <b>");
  assert.deepEqual([...partOf("Connected chats").querySelectorAll(".kp-set-text b")].map((one) => one.textContent), ["Rita Moura · Payments", "Waiting for Tadeu"]);
  assert.match(partOf("Connected chats").querySelector("p").textContent, /^With your chat The CRM · last message /);
  const [rita, tadeu] = partOf("On your list").querySelectorAll(".kp-item");
  assert.match(rita.querySelector("p").textContent, /^Hive open now · /);
  assert.ok(rita.querySelector("[data-pp=connect]"));
  assert.equal(tadeu.querySelector("[data-pp=connect]"), null);
  assert.ok(partOf("Invites").querySelector(".kp-i svg"));
}));

test("with nobody yet the page has one way in, and it is on the sheet", () => open({ reached: true, people: [], bonds: [], invites: [] }, () => {
  assert.equal(all("[data-pp=invite]").length, 1);
  assert.ok(el(".mm-sheet .kp-empty [data-pp=invite]"));
  assert.ok(el(".mm-side #pp-link"));
}));

test("a Hive without a server points at Settings instead of blaming the server", () => open({ reached: false }, () => {
  assert.equal(el("[role=alert]"), null);
  assert.ok(el(".kp-empty [data-pp=server]"));
  assert.equal(el("#pp-link"), null);
}, { hasServer: false }));

test("a server that does not answer says so, and trying again reads the list", () => open("down", async () => {
  assert.equal(el("[role=alert] b").textContent, "Your server did not answer");
  answer = "never";
  await press(el("[data-pp=again]"));
  assert.ok(el(".kp-wait"));
  assert.equal(el("[role=alert]"), null);
}));

test("removing a person asks first, in the window's own dialog", () => open(full, async () => {
  const remove = () => press(el("[data-pp=remove]"));
  await remove();
  assert.ok(document.getElementById("confirm").classList.contains("on"));
  assert.equal(document.getElementById("c-title").textContent, "Remove Rita Moura?");
  document.getElementById("c-no").click();
  await settle();
  assert.deepEqual(sent, []);
  await remove();
  document.getElementById("c-yes").click();
  await settle();
  assert.deepEqual(sent, [["/api/portaria/action", { op: "forget", fingerprint: "k1" }]]);
}));

const paste = async (text) => {
  const field = el("#pp-link");
  const event = new dom.Event("paste", { bubbles: true, cancelable: true });
  event.clipboardData = { getData: () => text };
  field.dispatchEvent(event);
  if (!event.defaultPrevented) {
    field.value = text;
    field.dispatchEvent(new dom.Event("input", { bubbles: true }));
  }
  await settle();
};

test("the whole message pasted opens the invite, and says who sent it, from where and what they will see", () => open(full, async () => {
  await paste(`Here is an invite.\n\n${inviteLink({ from: "rita-moura" })}.\nSee you there`);
  assert.equal(el(".iv h1").textContent, "Rita Moura invited you");
  assert.match(el(".iv").textContent, /never the conversation/);
  assert.match(el(".iv-from").textContent, /nothing proves it yet.*hive-rita\.hive\.example/);
  assert.equal(el(".kp-part"), null);
  assert.equal(el("#pp-link"), null);
  assert.equal(el("[data-pp=invite]"), null);
  assert.deepEqual(sent, [], "nothing leaves before the person comes in");
  await press(el("[data-pp=leave]"));
  assert.equal(el(".iv"), null);
  assert.equal(el("#pp-link").value, "");
}));

test("coming in sends the link once, shows the two people connected and offers the first chat", () => open(full, async () => {
  await paste(inviteLink({ from: "rita-moura" }));
  await press(el("[data-pp=enter]"));
  assert.equal(sent.filter(([at, body]) => at === "/api/portaria/action" && body.op === "join").length, 1);
  assert.equal(el(".iv").dataset.step, "in");
  assert.equal(el(".iv h1").textContent, "You and Rita Moura are connected");
  assert.equal(el("[data-pp=connect]").dataset.dev, "rita-moura");
  await press(el("[data-pp=leave]"));
  assert.ok(partOf("On your list"));
}));

test("an invite that is over says why and stops offering the door; any other trouble can be tried again", () => open(full, async () => {
  refuse = "that invite was already used";
  await paste(inviteLink());
  assert.equal(el(".iv h1").textContent, "You got an invite");
  await press(el("[data-pp=enter]"));
  assert.equal(el(".iv [role=alert]").textContent, "This invite was already used. Ask for a new one.");
  assert.equal(el("[data-pp=enter]"), null);
  await press(el("[data-pp=leave]"));
  refuse = "could not reach https://hive-rita.hive.example: down";
  await paste(inviteLink());
  await press(el("[data-pp=enter]"));
  assert.equal(el("[data-pp=enter]").textContent, "Try again");
  await press(el("[data-pp=leave]"));
}));

test("a text that is not an invite says so until the person closes it", () => open(full, async () => {
  await paste("hive://join?at=nowhere");
  assert.equal(el(".iv"), null);
  el("form").dispatchEvent(new dom.Event("submit", { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(el(".mm-told [role=alert]").textContent, "This is not a whole invite link. Copy it again and paste it here.");
  assert.deepEqual(sent, []);
  await press(el("[data-pp=hush]"));
  assert.equal(el(".mm-told"), null);
  await paste("");
}));

test("what the inviter copies is a message with their name in the link, and the server link stays whole", () => open(full, async () => {
  await press(el("[data-pp=invite]"));
  const read = readInvite(copied);
  assert.equal(read.from, "bento");
  assert.equal(read.host, "hive-rita.hive.example");
  assert.equal(new URL(read.link).searchParams.get("key"), KEY);
  assert.equal(new URL(read.link).searchParams.get("token"), "t1");
  assert.match(copied, /^Here is an invite/);
}));

test("an invite pasted with no field in focus opens too, and any other text is left alone", () => open(full, async () => {
  const drop = async (text) => {
    const event = new dom.Event("paste", { bubbles: true, cancelable: true });
    event.clipboardData = { getData: () => text };
    document.body.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  };
  assert.equal(await drop("just a note"), false);
  assert.equal(el(".iv"), null);
  assert.equal(await drop(inviteLink({ from: "tadeu" })), true);
  assert.equal(el(".iv h1").textContent, "Tadeu invited you");
  await press(el("[data-pp=leave]"));
}));

test("a name in the link that is not a Hive name is left out", () => {
  assert.equal(readInvite(inviteLink({ from: "<b>Your bank</b>" })).from, "");
  assert.equal(readInvite("https://hive-rita.hive.example/join?key=k&token=t").host, "hive-rita.hive.example");
  assert.equal(readInvite("https://example.com/other?key=k&token=t"), null);
  assert.equal(readInvite(inviteLink({ at: "file:///etc/passwd" })), null);
});

test("an invite link that opens the Hive shows the invite while the list is still being read", async () => {
  await open("never", async () => {
    closePeople();
    takeInviteLink(inviteLink({ from: "tadeu" }), "https://hive-tadeu.hive.example");
    assert.equal(el(".iv h1").textContent, "Tadeu invited you");
    assert.equal(el(".kp-wait"), null);
    await press(el("[data-pp=leave]"));
  });
});

test("a link that opens the Hive before it knows its server does not say one is missing", () => open({ reached: false }, async () => {
  st.data = null;
  closePeople();
  takeInviteLink(inviteLink({ from: "tadeu" }), "");
  await settle();
  assert.ok(el("[data-pp=enter]"));
  await press(el("[data-pp=leave]"));
  st.data = { sessions: [] };
}));

test("without a server the invite points at Settings and is not lost", () => open({ reached: false }, async () => {
  takeInviteLink(inviteLink({ from: "tadeu" }), "");
  assert.equal(el("[data-pp=enter]"), null);
  assert.ok(el(".iv [data-pp=server]"));
  await press(el("[data-pp=leave]"));
}, { hasServer: false }));
