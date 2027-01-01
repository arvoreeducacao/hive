import { render } from "./arrange.js";
import { activeItems, detachSeat, giveSeatBack, saveBlocks, soloSeat } from "./blocks.js";
import { keyLabel } from "./brand-face.js";
import { $, esc, phrase, raycastOn, saveSidesShut, saveUnfolded, sidesShut, st, unfolded } from "./core.js";
import { askNewChat, hiveMark } from "./draft-seat.js";
import { closeTile, hideClosingSeats, pull, releaseClosingSeats, releaseKeyboard } from "./focus-navigation.js";
import { disarmLeader, keyCaps, keyHint, keyParts, tiles } from "./leader-key.js";
import { closeTrade, reviveArchived } from "./mirror.js";
import { openPal } from "./palette.js";
import { ago, ask } from "./pod.js";
import { run } from "./themes.js";
import { appendLeftovers, leftoversOf, worktreesThatStayed, worktreesToDrop } from "./seat-leftovers.js";
import { confirmBefore } from "./confirmations.js";
import { holdsTheWindow } from "./cell-hold.js";
import { cellOn } from "./cell-on.js";
import { dropOpening } from "./cell-opening.js";
import { rememberedWall } from "./wall-memory.js";

st.dragSeat = null;

st.dragTook = false;

st.dragOutside = false;

const canDetach = () => !soloSeat && !st.mirrorDev && !!window.hiveSeatWindow;

function detachToWindow(name) {
  if (!canDetach()) return false;
  if (!st.data.sessions.some((x) => x.name === name)) return false;
  window.hiveSeatWindow.detach(name);
  if (st.open === name) closeTile();
  detachSeat(name);
  return true;
}

window.addEventListener("dragover", () => { if (st.dragSeat) st.dragOutside = false; }, true);

window.addEventListener("dragleave", (ev) => { if (st.dragSeat && !ev.relatedTarget) st.dragOutside = true; }, true);

function carrySeatOut(name) {
  return giveSeatBack(name) || detachToWindow(name);
}

function swapSeats(a, b, animate = true) {
  const from = st.blocks.find((x) => x.keys.includes(a));
  const to = st.blocks.find((x) => x.keys.includes(b));
  if (!from || !to) return;
  const held = activeItems()[st.focus]?.key;
  const i = from.keys.indexOf(a);
  const j = to.keys.indexOf(b);
  from.keys[i] = b;
  to.keys[j] = a;
  const back = activeItems().findIndex((it) => it.key === held);
  if (back >= 0) st.focus = back;
  saveBlocks();
  render({ animate });
}

function seatDrag(el, name) {
  const head = el.querySelector(".t-head");
  const holdByTheHead = () => { head.draggable = !st.planeOn; };
  holdByTheHead();
  head.addEventListener("pointerdown", (ev) => { head.draggable = !st.planeOn && !holdsTheWindow(ev.target) && (cellOn() || !ev.target.closest(".t-name")); });
  head.addEventListener("pointerup", holdByTheHead);
  head.addEventListener("pointerleave", holdByTheHead);
  head.addEventListener("click", (ev) => { if (st.dragSeat) ev.stopPropagation(); });
  head.addEventListener("dragstart", (ev) => {
    releaseKeyboard(false);
    disarmLeader();
    st.dragSeat = name;
    st.dragTook = false;
    st.dragOutside = false;
    document.body.classList.add("seat-dragging");
    el.classList.add("lifting");
    ev.dataTransfer.effectAllowed = "move";
    ev.dataTransfer.setData("text/plain", name);
  });
  head.addEventListener("dragend", () => {
    const left = !st.dragTook && st.dragOutside;
    st.dragSeat = null;
    st.dragOutside = false;
    document.body.classList.remove("seat-dragging");
    for (const t of tiles.values()) t.classList.remove("lifting", "landing");
    $("blocks").querySelectorAll("button").forEach((b) => b.classList.remove("drop"));
    closeTrade();
    if (left) carrySeatOut(name);
  });
  el.addEventListener("dragover", (ev) => {
    if (!st.dragSeat || st.dragSeat === name) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.dataTransfer.dropEffect = "move";
    el.classList.add("landing");
  });
  el.addEventListener("dragleave", (ev) => { if (!el.contains(ev.relatedTarget)) el.classList.remove("landing"); });
  el.addEventListener("drop", (ev) => {
    if (!st.dragSeat || st.dragSeat === name) return;
    ev.preventDefault();
    ev.stopPropagation();
    el.classList.remove("landing");
    st.dragTook = true;
    swapSeats(st.dragSeat, name);
  });
}

async function forgetFailedJob(job) {
  await fetch("/api/spawning/forget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: job.id }) }).catch(() => null);
  if (st.open === job.name) closeTile();
  pull();
}

const failedJobOf = (name) => ((st.data?.sessions || []).some((one) => one.name === name) ? null
  : (st.data?.spawning || []).find((job) => job.name === name && job.step === "failed") || null);

async function closeSeat(s, at) {
  const failed = failedJobOf(s.name);
  if (failed) return forgetFailedJob(failed);
  const pending = leftoversOf(s);
  const asks = s.anon || confirmBefore(s.kind === "shell" ? "closeTerminal" : "closeChat");
  const settle = asks ? appendLeftovers(pending) : () => {};
  const ok = !asks ? true : s.anon
    ? await ask(
      phrase("Close and erase this chat?"),
      phrase("The conversation and the files it made are deleted now. No copy is kept anywhere and it can't be brought back."),
      phrase("close and erase"),
      { who: phrase("anonymous"), at }
    )
    : await ask(
      raycastOn() ? phrase("Close “{name}”?", { name: s.title || s.name }) : phrase("Close this seat?"),
      `${phrase("The window closes and whatever runs in it stops.")} ` +
      `${phrase("A chat keeps its transcript:")} ${raycastOn() ? keyCaps(keyLabel(st.keys.history)) : `<b>${keyLabel(st.keys.history)}</b>`} ${phrase("brings it back with its whole context.")}`,
      phrase("close the seat"),
      { who: s.title || s.name, at }
    );
  settle();
  if (!ok) return;
  dropOpening(s.name);
  hideClosingSeats([s.name]);
  const dropWorktrees = worktreesToDrop(await pending, asks ? undefined : document.createElement("div"));
  unfolded.delete(s.name);
  saveUnfolded();
  sidesShut.delete(s.name);
  saveSidesShut();
  const answer = await fetch("/api/kill", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: s.name, where: s.where, ...(dropWorktrees.length ? { dropWorktrees } : {}) })
  }).catch(() => null);
  const said = answer ? await answer.json().catch(() => null) : null;
  const closed = !!answer && !said?.error;
  releaseClosingSeats([s.name], { closed });
  if (!closed) {
    ask(
      phrase("The seat did not close"),
      esc(said?.error || phrase("the app could not reach its own server — try again")),
      phrase("understood"),
      { who: s.title || s.name, at }
    );
    pull();
    return;
  }
  const stayed = worktreesThatStayed(said);
  if (stayed) ask(phrase("The seat closed, but a worktree stayed"), stayed, phrase("understood"), { who: s.title || s.name, at });
  pull();
}

const WALL_ARCHIVED = 2;

function emptyWallModel() {
  const linear = (st.extensions || []).some((one) => one.name === "linear" && one.on);
  const parked = [...(st.data.archived || [])].sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0)).slice(0, WALL_ARCHIVED);
  const cell = cellOn();
  if (cell && !st.seatsKnown) return { rows: [], shape: rememberedWall(), head: phrase("Loading your chats") };
  const none = !st.data.sessions.length;
  return {
    mark: hiveMark(),
    head: none ? (cell ? phrase("No chat open") : phrase("No seat open")) : phrase("Nothing in this block"),
    lead: cell ? (none ? "" : phrase("Pick a chat on the side, or open one here.")) : phrase("Open a chat and it sits here. {n} fit in a block; the rest of the team stays on the rail.", { n: st.LIMIT }),
    server: cell ? "" : st.data.pod.up ? phrase("server {name} up", { name: st.data.pod.name }) : phrase("server asleep"),
    rows: [
      { key: "new", act: "new", icon: "i-bolt", name: phrase("New chat"), say: cell ? "" : phrase("pick the agent and the model, the first message opens it"), keys: keyParts(keyLabel(st.keys.new)) },
      { key: "term", act: "term", icon: "i-term", name: phrase("New terminal"), say: cell ? "" : phrase("a shell in the seat"), keys: keyParts(keyHint("term")) },
      ...(linear ? [{ key: "linear", act: "linear", icon: "i-list", name: phrase("From a Linear issue"), say: phrase("PED-661 and the mission"), keys: [] }] : []),
      { key: "find", act: "find", icon: "i-mag", name: phrase("Search everything"), say: cell ? "" : phrase("seats, PRs, files"), keys: keyParts(keyLabel(st.keys.palette)) }
    ],
    parkedHead: parked.length ? phrase("Recently archived") : "",
    parkedKeys: keyParts(keyHint("history")),
    parked: parked.map((a) => ({
      key: `arch:${a.where}:${a.name}`, act: "revive", name: a.name, where: a.where,
      title: a.title || a.name,
      say: [a.archivedAt ? phrase("{when} ago", { when: ago(new Date(a.archivedAt).toISOString()) }) : "", a.model || ""].filter(Boolean).join(" · "),
      note: phrase("revive")
    }))
  };
}

function wallAct(hit, ev) {
  if (hit.dataset.act === "new") return askNewChat({ here: !!ev?.shiftKey });
  if (hit.dataset.act === "term") return run("term");
  if (hit.dataset.act === "linear") return openPal("linear");
  if (hit.dataset.act === "find") return openPal();
  if (hit.dataset.act === "revive") return reviveArchived(hit.dataset.name, hit.dataset.where);
}

$("canvas").addEventListener("click", (ev) => {
  const hit = raycastOn() && ev.target.closest(".blank [data-act]");
  if (hit) wallAct(hit, ev);
});

export { canDetach, carrySeatOut, closeSeat, detachToWindow, emptyWallModel, seatDrag, swapSeats };
