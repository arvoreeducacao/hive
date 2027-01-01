import { render } from "./arrange.js";
import { activeItems } from "./blocks.js";
import { bondsMoved, goToPeople } from "./bond-moves.js";
import { holdBonds, personFaceHtml, personLabel, sayRefusal } from "./bond-words.js";
import { cellOn } from "./cell-on.js";
import { openContextMenu } from "./chat-context-menu.js";
import { earcon, showNotice } from "./chimes-and-notices.js";
import { $, apiGet, esc, paintHooks, phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { paintWithTiles } from "./tile-extras.js";

st.bonds = [];

async function sendTo(path, body) {
  try {
    const answer = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const done = await answer.json().catch(() => ({}));
    if (answer.ok && !done.error) return done;
    return { error: sayRefusal(done.error || phrase("The Hive did not take it. Try again.")), raw: done.error || "" };
  } catch {
    return { error: phrase("The Hive did not take it. Try again.") };
  }
}

const wantedSeen = new Set();

const laterSeen = new Set();

let shape = "[]";

let picked = "";

const bondOf = (id) => st.bonds.find((one) => one.id === id) || null;

const bondsOfChat = (name) => st.bonds.filter((one) => one.mine === name && one.state !== "wanted");

const bondsWanted = () => st.bonds.filter((one) => one.state === "wanted");

const bondsOpen = () => st.bonds.filter((one) => one.state === "open");

function seatsToOffer() {
  const byName = new Map();
  for (const one of st.data?.sessions || []) {
    if (!one.name || one.kind === "shell" || one.anon) continue;
    if (!byName.has(one.name) || one.where !== "cloud") byName.set(one.name, one);
  }
  return [...byName.values()];
}

function takeBonds(rows) {
  const next = Array.isArray(rows) ? rows : [];
  const now = JSON.stringify(next);
  if (now === shape) return;
  shape = now;
  st.bonds = next;
  holdBonds(next);
  const fresh = bondsWanted().filter((one) => !wantedSeen.has(one.id));
  for (const one of fresh) wantedSeen.add(one.id);
  if (fresh.length) {
    earcon("asked");
    if (document.hidden) showNotice(phrase("{who} wants to connect a chat", { who: personLabel(fresh[0].dev) }), fresh[0].title, "", () => paintWanted());
  }
  paintWanted();
  render();
  bondsMoved();
}

async function answerBond(id, ok, seat = "") {
  const done = await sendTo("/api/bonds/answer", { id, ok, seat });
  if (done?.error) return done;
  shape = "";
  takeBonds(st.bonds.filter((one) => one.id !== id));
  pullBonds();
  return done;
}

async function endBond(id) {
  const done = await sendTo("/api/bonds/end", { id, by: "person" });
  if (done?.error) return done;
  shape = "";
  takeBonds(st.bonds.filter((one) => one.id !== id));
  return done;
}

async function pullBonds() {
  const said = await apiGet("/api/bonds?people=0").catch(() => null);
  if (said?.bonds) takeBonds(said.bonds);
}

const seatTitle = (one) => one.title || one.name;

function wantedHtml(bond, { close = false } = {}) {
  const mine = seatsToOffer();
  const at = mine.some((one) => one.name === picked) ? picked : mine.find((one) => one.name === (st.open || activeItems()[st.focus]?.name))?.name || mine[0]?.name || "";
  const options = mine.map((one) => `<option value="${esc(one.name)}"${one.name === at ? " selected" : ""}>${esc(seatTitle(one))}</option>`).join("");
  return `<div class="bond-card" data-bond="${esc(bond.id)}">
    <header>${personFaceHtml(bond.dev)}<span><b>${esc(phrase("{who} wants to connect a chat", { who: personLabel(bond.dev) }))}</b><small>${esc(bond.title)}</small></span>${close ? `<button type="button" class="bond-x" data-bond-do="later" aria-label="${esc(phrase("Decide later"))}" title="${esc(phrase("Decide later"))}">${lucide("x")}</button>` : ""}</header>
    <p class="bond-why">${esc(bond.why)}</p>
    ${mine.length ? `<label><span>${esc(phrase("Which chat of yours joins?"))}</span><select data-bond-seat>${options}</select></label>` : `<p class="bond-note">${esc(phrase("Open a chat first, so there is one to join."))}</p>`}
    <p class="bond-note">${esc(phrase("Only messages cross. The rest of your chat stays with you."))}</p>
    <p class="bond-bad" role="alert" hidden></p>
    <footer><button type="button" class="bond-go" data-bond-do="yes"${mine.length ? "" : " disabled"}>${esc(phrase("Connect"))}</button><button type="button" class="bond-quiet" data-bond-do="no">${esc(phrase("Not now"))}</button></footer>
  </div>`;
}

async function onWanted(event) {
  const hit = event.target.closest("[data-bond-do]");
  const card = hit?.closest("[data-bond]");
  if (!card) return;
  event.stopPropagation();
  const id = card.dataset.bond;
  if (hit.dataset.bondDo === "later") { laterSeen.add(id); return paintWanted(); }
  const ok = hit.dataset.bondDo === "yes";
  const buttons = [...card.querySelectorAll("button")];
  for (const one of buttons) one.disabled = true;
  const done = await answerBond(id, ok, card.querySelector("[data-bond-seat]")?.value || "");
  if (!done?.error) return;
  for (const one of buttons) one.disabled = false;
  const bad = card.querySelector(".bond-bad");
  bad.textContent = done.error;
  bad.hidden = false;
}

function wireWanted(host) {
  host.addEventListener("click", onWanted);
  host.addEventListener("change", (event) => { if (event.target.matches("[data-bond-seat]")) picked = event.target.value; });
}

let pop = null;

function paintWanted() {
  const bond = document.body.dataset.place === "people" ? null : bondsWanted().find((one) => !laterSeen.has(one.id));
  if (!bond) {
    if (pop) pop.hidden = true;
    return;
  }
  if (!pop) {
    pop = document.createElement("div");
    pop.id = "bond-pop";
    pop.setAttribute("role", "region");
    pop.setAttribute("aria-live", "polite");
    pop.setAttribute("aria-label", phrase("Someone wants to connect a chat"));
    wireWanted(pop);
    document.body.append(pop);
  }
  const mark = `${bond.id}|${seatsToOffer().map((one) => `${one.name}:${seatTitle(one)}`).join(",")}`;
  if (pop.dataset.mark !== mark) {
    pop.innerHTML = wantedHtml(bond, { close: true });
    pop.dataset.mark = mark;
  }
  pop.hidden = false;
}

const bondSays = (bond) => (bond.state === "asked" ? phrase("Waiting for {who}", { who: personLabel(bond.dev) }) : personLabel(bond.dev));

const bondHint = (bond) => (bond.state === "asked"
  ? bond.seen ? phrase("{who} has the request and has not answered yet", { who: personLabel(bond.dev) }) : phrase("The request waits for {who} to open the Hive", { who: personLabel(bond.dev) })
  : phrase("Connected to {who}: {chat}", { who: personLabel(bond.dev), chat: bond.title }));

function paintChips(el, s) {
  const head = el.querySelector(":scope > .side > .t-head");
  if (!head) return;
  const rows = bondsOfChat(s.name);
  let host = head.querySelector(":scope > .bond-chips");
  if (!rows.length) return void host?.remove();
  if (!host) {
    host = document.createElement("span");
    host.className = "bond-chips";
    head.insertBefore(host, head.querySelector(":scope > .cell-acts"));
  }
  const html = rows.map((bond) => `<button type="button" class="bond-chip ${bond.state}" data-bond-chip="${esc(bond.id)}" title="${esc(bondHint(bond))}" aria-label="${esc(bondHint(bond))}">${personFaceHtml(bond.dev)}<span>${esc(bondSays(bond))}</span></button>`).join("");
  if (host.dataset.h !== html) {
    host.innerHTML = html;
    host.dataset.h = html;
  }
}

paintWithTiles(paintChips);

paintHooks.push(() => { if (bondsWanted().length || pop) paintWanted(); });

document.addEventListener("click", (event) => {
  const chip = event.target.closest?.("[data-bond-chip]");
  if (!chip) return;
  event.preventDefault();
  event.stopPropagation();
  const bond = bondOf(chip.dataset.bondChip);
  if (!bond) return;
  const box = chip.getBoundingClientRect();
  openContextMenu([
    { label: bondHint(bond), disabled: true, run: () => {} },
    { separator: true },
    { label: bond.state === "asked" ? phrase("Take the request back") : phrase("End the connection"), run: () => endBond(bond.id) }
  ], { x: box.left, y: box.bottom + 6, owner: chip, label: phrase("Connection") });
}, true);

const WHY_MAX = 1200;

function personPickHtml(one, on) {
  return `<label class="bond-person"><input type="radio" name="bond-person" value="${esc(one.dev)}"${on ? " checked" : ""}${one.takes ? "" : " disabled"} />${personFaceHtml(one.dev)}<b>${esc(personLabel(one.dev))}</b><small>${esc(one.takes ? one.up ? phrase("Hive open now") : "" : phrase("not taking requests"))}</small></label>`;
}

async function openConnect({ seat = "", dev = "", invite = null } = {}) {
  const box = document.createElement("dialog");
  box.className = "bond-dialog";
  box.setAttribute("aria-labelledby", "bond-dialog-title");
  const known = (await apiGet("/api/bonds").catch(() => null))?.people || [];
  const mine = seatsToOffer();
  const at = mine.find((one) => one.name === seat);
  const first = known.find((one) => one.dev === dev && one.takes) || known.find((one) => one.takes);
  const title = at ? phrase("Connect “{chat}” to someone else's chat", { chat: seatTitle(at) }) : phrase("Connect a chat to {who}", { who: personLabel(dev) });
  const inside = known.length
    ? `<div class="bond-people" role="radiogroup" aria-label="${esc(phrase("Who"))}"${dev ? " hidden" : ""}>${known.map((one) => personPickHtml(one, one === first)).join("")}</div>
      ${at ? "" : `<label class="bond-field"><span>${esc(phrase("Which chat of yours joins?"))}</span><select data-bond-seat>${mine.map((one) => `<option value="${esc(one.name)}">${esc(seatTitle(one))}</option>`).join("")}</select></label>`}
      <label class="bond-field"><span>${esc(phrase("What does this chat need from theirs?"))}</span><textarea data-bond-why rows="4" maxlength="${WHY_MAX}" placeholder="${esc(phrase("Say what the work is and what is missing. It becomes the first message."))}"></textarea></label>
      <p class="bond-note">${esc(phrase("They read this, choose which chat joins and can refuse. Only messages cross."))}</p>
      <p class="bond-bad" role="alert" hidden></p>
      <footer><button type="button" class="bond-quiet" data-bond-shut>${esc(phrase("Cancel"))}</button><button type="submit" class="bond-go">${esc(phrase("Ask to connect"))}</button></footer>`
    : `<p class="bond-lead">${esc(phrase("Nobody is on your Hive yet. Invite someone once, and from then on your chats can talk to theirs."))}</p>
      <footer><button type="button" class="bond-quiet" data-bond-shut>${esc(phrase("Cancel"))}</button><button type="button" class="bond-go" data-bond-invite>${esc(phrase("Invite someone"))}</button></footer>`;
  box.innerHTML = `<form method="dialog"><h2 id="bond-dialog-title">${esc(known.length ? title : phrase("Connect to someone else's chat"))}</h2>${inside}</form>`;
  const shut = () => { box.close(); };
  box.addEventListener("close", () => box.remove());
  box.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); box.querySelector("form").requestSubmit(); }
  });
  box.addEventListener("click", (event) => {
    if (event.target === box || event.target.closest("[data-bond-shut]")) return shut();
    if (event.target.closest("[data-bond-invite]")) { shut(); (invite || openPeoplePlace)(); }
  });
  box.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const why = box.querySelector("[data-bond-why]");
    const bad = box.querySelector(".bond-bad");
    const person = box.querySelector("[name=bond-person]:checked")?.value || "";
    const fail = (said) => { bad.textContent = said; bad.hidden = false; };
    if (!person) return fail(phrase("Choose who."));
    if (!why.value.trim()) { why.focus(); return fail(phrase("Say what this chat needs.")); }
    const go = box.querySelector(".bond-go");
    go.disabled = true;
    const done = await sendTo("/api/bonds/ask", { name: at?.name || box.querySelector("[data-bond-seat]")?.value || "", person, why: why.value, by: "person" });
    go.disabled = false;
    if (done?.error) return fail(done.error);
    if (done?.already) return fail(done.already === "open" ? phrase("This chat is already connected to {who}.", { who: personLabel(person) }) : phrase("{who} has not answered the last request yet.", { who: personLabel(person) }));
    shut();
    pullBonds();
  });
  document.body.append(box);
  box.showModal();
  const start = box.querySelector("[data-bond-why]") || box.querySelector(".bond-go");
  start?.focus();
  setTimeout(() => { if (box.open && !box.contains(document.activeElement)) start?.focus(); }, 120);
}

function openPeoplePlace() {
  if (cellOn() && goToPeople()) return;
  $("btn-portaria")?.click();
}

function connectRow(s, { icon = "i-user" } = {}) {
  return s.anon ? [] : [{ id: "connect", ...(icon ? { icon } : {}), label: phrase("Connect to someone else's chat…"), go: () => openConnect({ seat: s.name }) }];
}

export { bondsOpen, bondsWanted, connectRow, endBond, openConnect, paintWanted, sendTo, takeBonds, wantedHtml, wireWanted };
