import { bondsOpen, bondsWanted, endBond, openConnect, paintWanted, sendTo, takeBonds, wantedHtml, wireWanted } from "./bonds.js";
import { inviteIsOver, personFaceHtml, personLabel } from "./bond-words.js";
import { setPeoplePlace, whenBondsMove } from "./bond-moves.js";
import { cellOn } from "./cell-on.js";
import { $, apiGet, esc, every, phrase, st, stopBeat } from "./core.js";
import { goTo, releaseKeyboard } from "./focus-navigation.js";
import { inviteMessage, inviteSceneHtml, readInvite, signedInvite } from "./invite-scene.js";
import { lucide } from "./lucide.js";
import { ask, ptAgo, ptIn } from "./pod.js";
import { sentence } from "./sentence.js";
import { openHelp } from "./themes.js";
import { waitHtml } from "./waiting.js";

const READ_EVERY_MS = 15000;

let page = { ready: false, trouble: "", people: [], invites: [] };

let link = "";

let invite = null;

let said = "";

let bad = "";

const peopleOnScreen = () => !$("people").hidden;

const seatTitleOf = (name) => { const s = (st.data?.sessions || []).find((one) => one.name === name); return s?.title || name; };

const quiet = (act, say, more = "") => `<button type="button" class="cell-bt txt" data-pp="${act}"${more}>${esc(say)}</button>`;

const strong = (act, say, more = "") => `<button type="button" class="cell-bt" data-pp="${act}"${more}>${esc(say)}</button>`;

const rowHtml = (face, name, small, acts) => `<li class="kp-item">${face}<div class="kp-set-text"><b title="${esc(name)}">${esc(name)}</b>${small ? `<p>${esc(sentence(small))}</p>` : ""}</div><div class="ps-acts">${acts}</div></li>`;

function connectionHtml(bond) {
  const open = bond.state === "open";
  const chat = seatTitleOf(bond.mine);
  const line = open ? phrase("with your chat {chat}", { chat }) : phrase("asked from your chat {chat}", { chat });
  const when = open ? (bond.count ? phrase("last message {when}", { when: ptAgo(bond.lastAt) }) : phrase("connected {when}", { when: ptAgo(bond.at) })) : phrase("asked {when}", { when: ptAgo(bond.at) });
  const name = open ? `${personLabel(bond.dev)} · ${bond.title}` : phrase("Waiting for {who}", { who: personLabel(bond.dev) });
  return rowHtml(personFaceHtml(bond.dev), name, `${line} · ${when}`, quiet("end", open ? phrase("End") : phrase("Take back"), ` data-id="${esc(bond.id)}"`) + strong("goto", phrase("See the chat"), ` data-seat="${esc(bond.mine)}"`));
}

function personHtml(one) {
  const facts = [one.up ? phrase("Hive open now") : "", one.knownAt ? phrase("connected to you {when}", { when: ptAgo(one.knownAt) }) : "", one.takes ? "" : phrase("not taking requests")].filter(Boolean);
  const dev = ` data-dev="${esc(one.dev)}"`;
  return rowHtml(personFaceHtml(one.dev), personLabel(one.dev), facts.join(" · "), quiet("remove", phrase("Remove"), dev) + (one.takes ? strong("connect", phrase("Connect a chat"), dev) : ""));
}

function inviteHtml(one) {
  const at = ` data-link="${esc(one.link)}"`;
  return rowHtml(`<span class="kp-i">${lucide("users")}</span>`, phrase("Open invite"), phrase("Works once, closes {when}", { when: ptIn(one.expiresAt) }), quiet("cancel", phrase("Cancel"), at) + strong("copy", phrase("Copy the invite"), at));
}

const zone = (title, rows) => (rows.length ? `<section class="kp-part"><h2>${esc(title)}</h2><ul class="kp-items">${rows.join("")}</ul></section>` : "");

const emptyHtml = (title, said, act) => `<div class="kp-empty"><b>${esc(title)}</b><p>${esc(said)}</p>${act}</div>`;

const toldHtml = (role, words) => `<div class="mm-told"><div role="${role}">${words}</div><button type="button" class="cell-ib" data-pp="hush" aria-label="${esc(phrase("Close"))}">${lucide("x")}</button></div>`;

function troubleHtml() {
  if (page.trouble === "no-server") return emptyHtml(phrase("No Hive server yet"), phrase("People meet through a server. Turn one on for this computer to invite someone."), `<button type="button" class="cell-bt main" data-pp="server">${esc(phrase("Open in Settings"))}</button>`);
  return `<div class="kp-set" role="alert"><div class="kp-set-text"><b class="kp-tone worry">${esc(phrase("Your server did not answer"))}</b><p>${esc(phrase("Nobody can be reached until it does."))}</p></div><button type="button" class="cell-bt" data-pp="again">${esc(phrase("Try again"))}</button></div>`;
}

function sceneHtml() {
  const met = invite.step === "in" && page.people.find((one) => one.key === invite.key && one.takes);
  return inviteSceneHtml(invite, { me: st.team?.me || "", sharing: !!st.team?.sharing, noServer: page.trouble === "no-server", canConnect: met ? met.dev : "" });
}

function sheetHtml(wanted, nobody) {
  if (invite) return sceneHtml();
  const open = [...bondsOpen(), ...st.bonds.filter((one) => one.state === "asked")];
  return `${said ? toldHtml("status", `<p>${esc(said)}</p>`) : ""}
    ${bad ? toldHtml("alert", `<p class="kp-tone worry">${esc(bad)}</p>`) : ""}
    ${page.ready ? "" : waitHtml("people", phrase("Loading who you can reach"))}
    ${page.ready && page.trouble ? troubleHtml() : ""}
    ${wanted.length ? `<section class="kp-part ps-wanted"><h2>${esc(phrase("Waiting for you"))}</h2>${wanted.map((one) => wantedHtml(one)).join("")}</section>` : ""}
    ${zone(phrase("Connected chats"), open.map(connectionHtml))}
    ${nobody ? emptyHtml(phrase("Bring someone in"), phrase("Send an invite once. After that, your chats and theirs can talk whenever you both agree."), `<button type="button" class="cell-bt main" data-pp="invite">${esc(phrase("Invite someone"))}</button>`) : ""}
    ${zone(phrase("On your list"), page.people.map(personHtml))}
    ${zone(phrase("Invites"), page.invites.map(inviteHtml))}`;
}

function pasteHtml() {
  return `<form class="kp-field"><label for="pp-link">${esc(phrase("Got an invite?"))}</label><input id="pp-link" spellcheck="false" autocomplete="off" placeholder="${esc(phrase("Paste the invite here"))}" value="${esc(link)}" /><button type="submit" class="cell-bt">${esc(phrase("Open the invite"))}</button></form>`;
}

function sideHtml(nobody) {
  const more = page.trouble || invite ? "" : `<div class="ps-in">${nobody ? "" : `<button type="button" class="cell-bt main" data-pp="invite">${esc(phrase("Invite someone"))}</button>`}${pasteHtml()}</div>`;
  return `<h2>${esc(phrase("People"))}</h2>${more}`;
}

const FRAME = `<aside class="mm-side"></aside><div class="mm-sheet"><div class="mm-read ps-sheet"></div></div>`;

const painted = { side: "", sheet: "" };

function forgetPaint() {
  painted.side = "";
  painted.sheet = "";
}

function paintPart(name, host, html) {
  if (html === painted[name]) return;
  painted[name] = html;
  host.innerHTML = html;
}

function paintPeople() {
  if (!peopleOnScreen()) return;
  const active = document.activeElement;
  const typing = active?.id === "pp-link" || active?.matches?.("#people select");
  if (typing && painted.sheet) return;
  if (!$("people").querySelector(".ps-sheet")) $("people").innerHTML = FRAME;
  const nobody = page.ready && !page.trouble && !page.people.length;
  paintPart("side", $("people").querySelector(".mm-side"), sideHtml(nobody));
  paintPart("sheet", $("people").querySelector(".ps-sheet"), sheetHtml(bondsWanted(), nobody));
}

function setInvite(next) {
  invite = next;
  if (document.activeElement?.closest?.("#people")) document.activeElement.blur();
  paintPeople();
  if (invite) $("people").querySelector(".iv .main")?.focus({ preventScroll: true });
}

function openInvite(found) {
  link = "";
  said = "";
  bad = "";
  setInvite({ ...found, step: "asked", bad: "", over: false, key: "" });
}

async function enterInvite() {
  if (!invite || invite.step !== "asked") return;
  const asked = invite;
  setInvite({ ...asked, step: "going", bad: "" });
  const done = await sendTo("/api/portaria/action", { op: "join", link: asked.link });
  if (done.joined) await pullPeople({ paint: false });
  if (invite?.link !== asked.link) return;
  setInvite(done.joined
    ? { ...invite, step: "in", from: done.peer?.name || asked.from, key: done.peer?.fingerprint || "" }
    : { ...invite, step: "asked", bad: done.error || phrase("The Hive did not take it. Try again."), over: inviteIsOver(done.raw) });
}

async function pullPeople({ paint = true } = {}) {
  const said = await apiGet("/api/bonds?force=1&invites=1").catch(() => null);
  if (said?.bonds) takeBonds(said.bonds);
  page = {
    ready: true,
    trouble: said?.reached ? "" : !st.data || st.data.hasServer ? "down" : "no-server",
    people: said?.people || [],
    invites: said?.invites || []
  };
  if (paint) paintPeople();
}

function openPeople() {
  releaseKeyboard();
  $("people").hidden = false;
  document.body.dataset.place = "people";
  if (page.trouble) page = { ...page, ready: false, trouble: "" };
  forgetPaint();
  paintPeople();
  paintWanted();
  pullPeople();
  every("people", READ_EVERY_MS, pullPeople);
}

function closePeople() {
  $("people").hidden = true;
  said = "";
  bad = "";
  if (invite?.step === "in") invite = null;
  stopBeat("people");
  setTimeout(paintWanted, 0);
}

async function act(op, extra = {}) {
  bad = "";
  said = "";
  const done = await sendTo("/api/portaria/action", { op, ...extra });
  if (done?.error) bad = done.error;
  return done;
}

async function copyInvite(at) {
  try {
    await navigator.clipboard.writeText(inviteMessage(signedInvite(at, st.team?.me)));
    said = phrase("Invite copied. Send it in a direct message: whoever opens it comes in.");
  } catch {
    said = phrase("The invite is in the list. Copy it there and send it in a direct message.");
  }
}

$("people").addEventListener("input", (event) => {
  if (event.target.id !== "pp-link") return;
  link = event.target.value;
  const found = readInvite(link);
  if (found) openInvite(found);
});

$("people").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!link.trim()) return;
  said = "";
  bad = phrase("This is not a whole invite link. Copy it again and paste it here.");
  document.activeElement?.blur?.();
  paintPeople();
});

document.addEventListener("paste", (event) => {
  const elsewhere = event.target.id !== "pp-link" && event.target.closest?.("input, textarea, [contenteditable]");
  if (!peopleOnScreen() || invite?.step === "going" || elsewhere) return;
  const found = readInvite(event.clipboardData?.getData("text/plain"));
  if (!found) return;
  event.preventDefault();
  openInvite(found);
});

$("people").addEventListener("click", async (event) => {
  const hit = event.target.closest("[data-pp]");
  if (!hit) return;
  event.stopPropagation();
  const what = hit.dataset.pp;
  if (what === "enter") return enterInvite();
  if (what === "leave") return setInvite(null);
  if (what === "connect") {
    if (invite) setInvite(null);
    return openConnect({ dev: hit.dataset.dev });
  }
  if (what === "goto") { closePeople(); return goTo(hit.dataset.seat); }
  if (what === "server") { closePeople(); return openHelp("machines"); }
  if (what === "hush") {
    said = "";
    bad = "";
    return paintPeople();
  }
  if (what === "again") {
    page = { ...page, ready: false, trouble: "" };
    paintPeople();
    return pullPeople();
  }
  hit.disabled = true;
  if (what === "invite") {
    const done = await act("invite");
    if (done.link) await copyInvite(done.link);
  }
  if (what === "copy") await copyInvite(hit.dataset.link);
  if (what === "cancel") await act("cancel", { link: hit.dataset.link });
  if (what === "end") {
    const done = await endBond(hit.dataset.id);
    bad = done?.error || "";
  }
  if (what === "remove") {
    const who = personLabel(hit.dataset.dev);
    const key = page.people.find((one) => one.dev === hit.dataset.dev)?.key;
    if (key && await ask(phrase("Remove {who}?", { who }), esc(phrase("Connected chats end now, and coming back takes a new invite.")), phrase("Remove"), { at: hit.getBoundingClientRect() })) await act("forget", { fingerprint: key });
  }
  hit.disabled = false;
  await pullPeople({ paint: false });
  forgetPaint();
  paintPeople();
});

wireWanted($("people"));

whenBondsMove(paintPeople);

setPeoplePlace(() => { if (cellOn() && !peopleOnScreen()) openPeople(); });

function takeInviteLink(at, from) {
  if (!peopleOnScreen()) openPeople();
  openInvite(readInvite(at) || { link: at, host: String(from || ""), from: "" });
}

export { closePeople, openPeople, peopleOnScreen, takeInviteLink };
