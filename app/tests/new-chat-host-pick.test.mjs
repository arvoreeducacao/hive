import { test, after } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

Object.defineProperty(navigator, "userAgent", { value: `${navigator.userAgent} Electron/30.0.0`, configurable: true });
window.hiveLink = window.hiveLink || { open: () => ({ send() {}, close() {} }) };
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

const st = await state();
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
const { askNewChat, drafts } = await app("draft-seat");
const { closePlaceMenu } = await app("draft-place");

const HOSTS = [
  { id: "rex:studio", label: "studio", rex: true, kept: false, phase: "up", error: "", seats: 0, seed: false, folder: "", home: "/home/rita", hub: false },
  { id: "rita@devbox", label: "devbox", rex: false, kept: true, phase: "idle", error: "", seats: 0, seed: false, folder: "", home: "", hub: false }
];
const asked = [];
const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = (where, options = {}) => {
  const path = String(where);
  if (path === "/api/hosts" && options.method === "POST") {
    const target = JSON.parse(options.body).target;
    asked.push(target);
    return Promise.resolve(answered({ ok: true, id: target, hosts: HOSTS }));
  }
  if (path === "/api/projects") return Promise.resolve(answered({ hub: "hub", projects: [] }));
  return Promise.resolve(answered({}));
};
after(() => { globalThis.fetch = realFetch; });

bootSolid();

const settle = async () => { for (let n = 0; n < 6; n++) await new Promise((done) => setTimeout(done, 5)); };

function hive() {
  closePlaceMenu();
  st.LIMIT = 6;
  st.data = { sessions: [], spawning: [], archived: [], pod: { up: true, name: "ws-rita-0" }, hasServer: true, hosts: HOSTS.map((one) => ({ ...one })) };
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [];
  st.block = 0;
  st.focus = 0;
  st.open = null;
  st.seatsKnown = true;
  for (const one of [...drafts.values()]) { one.e.host.remove(); drafts.delete(one.id); }
  localStorage.setItem("hive.draft", JSON.stringify({ agent: "claude", model: "", where: "cloud", kind: "structured", project: "" }));
  render();
}

const onlyDraft = () => { const all = [...drafts.values()]; assert.equal(all.length, 1, "one draft on screen"); return all[0]; };
const pickOf = (d) => d.e.host.querySelector(".sv-host-pick");
const menuOf = (d) => d.e.host.querySelector(".sv-place-menu");
const rowsOf = (d) => [...menuOf(d).querySelectorAll(".list > *")].map((row) => (row.classList.contains("sep") ? "—" : [row.querySelector(".l").textContent, row.querySelector(".sv-host-via")?.textContent || "", row.classList.contains("on") ? "on" : ""].filter(Boolean).join(" ")));

test("the machine of a remote chat is one box like the others, and it opens the same searchable list", async () => {
  hive();
  askNewChat();
  await settle();
  const d = onlyDraft();
  assert.equal(d.e.host.querySelectorAll(".sv-hosts").length, 0, "the row of host buttons is gone");
  const pick = pickOf(d);
  assert.ok(pick.classList.contains("sv-place-pick"), "the host box does not share the look of the project box");
  assert.equal(pick.querySelector(".v").textContent, "ws-rita-0");
  assert.equal(pick.getAttribute("aria-haspopup"), "listbox");
  pick.click();
  await settle();
  const menu = menuOf(d);
  assert.ok(menu, "a click did not open the list of machines");
  assert.equal(menu.dataset.kind, "host");
  assert.equal(menu.querySelector("input").placeholder, "search a machine");
  assert.deepEqual(rowsOf(d), ["ws-rita-0 on", "studio Rex", "devbox", "—", "add an ssh host"]);
  assert.equal(pick.getAttribute("aria-expanded"), "true");
  const input = menu.querySelector("input");
  input.value = "rex";
  input.dispatchEvent(new Event("input"));
  assert.deepEqual(rowsOf(d), ["studio Rex"], "searching for Rex does not find the hosts from Rex");
});

test("picking a host from the list shows it in the box, and a host that is not up is dialled", async () => {
  hive();
  askNewChat();
  await settle();
  const d = onlyDraft();
  pickOf(d).click();
  await settle();
  [...menuOf(d).querySelectorAll("button[data-at]")].find((row) => row.textContent.includes("studio")).click();
  await settle();
  assert.equal(menuOf(d), null, "the list stayed open after a pick");
  assert.equal(d.host, "rex:studio");
  assert.equal(pickOf(d).querySelector(".v").textContent, "studio");
  assert.equal(pickOf(d).querySelector(".sv-host-via").hidden, false);
  assert.equal(pickOf(d).querySelector(".sv-host-dot").dataset.phase, "up");
  assert.deepEqual(asked, [], "a host that is up was dialled again");
  pickOf(d).click();
  await settle();
  [...menuOf(d).querySelectorAll("button[data-at]")].find((row) => row.textContent.includes("devbox")).click();
  await settle();
  assert.equal(d.host, "rita@devbox");
  assert.equal(pickOf(d).querySelector(".sv-host-via").hidden, true);
  assert.deepEqual(asked, ["rita@devbox"]);
});

test("the last row of the list opens the ssh address, and the box says so", async () => {
  hive();
  askNewChat();
  await settle();
  const d = onlyDraft();
  pickOf(d).click();
  await settle();
  [...menuOf(d).querySelectorAll("button[data-at]")].find((row) => row.textContent.includes("add an ssh host")).click();
  await settle();
  assert.equal(d.addingHost, true);
  assert.equal(d.e.host.querySelector(".sv-host-new").hidden, false);
  assert.equal(pickOf(d).querySelector(".v").textContent, "ssh host");
  assert.ok(document.activeElement === d.e.host.querySelector(".sv-host-target"), "the keyboard is not in the ssh address");
});
