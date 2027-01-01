import { render } from "./arrange.js";
import { BOARD, boardOf, keepBoard, onBoard } from "./board-store.js";
import { KINDS, colsIn, combOf, countsOf, kindOf, layOut, marksOf, nameOf, placeOf, proofOf, shownItems, sizeOf, subOf } from "./board-model.js";
import { cellOn } from "./cell-on.js";
import { firstWordsOf } from "./cell-opening.js";
import { showWorkOf } from "./cell-beside.js";
import { openLink } from "./chat-and-panes.js";
import { svCmd } from "./chat-stretches.js";
import { svConvShow, svConvWatch } from "./conversation-model.js";
import { esc, phrase, solidMounts, st } from "./core.js";
import { lucide } from "./lucide.js";
import { openShot } from "./picture-preview.js";
import { openSurface, registerSurface } from "./side-panel.js";
import { structPool } from "./structured-seats.js";
import { clockOf } from "./timeline-rows.js";

const VIEW_KEY = "hive.board.view";
const LIFT_FROM = 6;
const REACH = 118;
const TOAST_MS = 7000;
const LEAVE_MS = 420;
const FLIGHT_MS = 760;
const FLIGHT_WAIT_MS = 90;

const HEX = "M53.9 7Q66 0 78.1 7L119.9 31.1Q132 38.1 132 52.1L132 100.3Q132 114.3 119.9 121.3L78.1 145.4Q66 152.4 53.9 145.4L12.1 121.3Q0 114.3 0 100.3L0 52.1Q0 38.1 12.1 31.1Z";
const MARK = '<svg viewBox="0 0 20 23" aria-hidden="true"><path class="f" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z"/><path class="a" pathLength="100" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z"/><path class="k" pathLength="100" d="M6.2 11.8 9 14.4 14 8.8"/></svg>';
const CELL = `<svg viewBox="0 0 132 152" aria-hidden="true"><path class="ring" d="${HEX}"/><path class="f" d="${HEX}"/><path class="a" pathLength="100" d="${HEX}"/></svg><span class="bd-t"></span>`;

const markHtml = (kind) => `<i class="bd-mark" data-kind="${kind}">${MARK}</i>`;

const seatNamed = (name) => (st.data?.sessions || []).find((one) => one.name === name) || null;

const titleOf = (s) => firstWordsOf(s) || s?.title || s?.name || "";

const chatSays = (chat) => (chat ? titleOf(seatNamed(chat)) || chat : phrase("This chat"));

const GROUP_SAYS = { hot: "Waiting for you", run: "Being done", queue: "In line", done: "Finished requests" };

const legendSays = {
  hot: (n) => (n === 1 ? phrase("waits for you") : phrase("wait for you")),
  run: () => phrase("being done"),
  queue: () => phrase("in line"),
  done: (n) => (n === 1 ? phrase("is ready") : phrase("are ready")),
};

const MARK_SAYS = {
  hot: "{title}: it waits for you",
  run: "{title}: being done",
  queue: "{title}: in line",
  done: "{title}: ready",
};

const LOG_SAYS = {
  came: () => phrase("It came onto the board."),
  queued: (one) => (one.note ? phrase("In line: {why}", { why: one.note }) : phrase("In line.")),
  doing: () => phrase("It was started."),
  waiting: (one) => phrase("It asked you: {what}", { what: one.note }),
  answered: (one) => phrase("You wrote: {what}", { what: one.note }),
  done: () => phrase("It is done."),
  refused: (one) => phrase("The AI will not do it: {why}", { why: one.note }),
  drop: () => phrase("You took it off."),
  back: () => phrase("You brought it back."),
  move: (one) => phrase("You passed it to: {chat}", { chat: chatSays(one.note) }),
};

const readView = () => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "comb"; } catch { return "comb"; } };

let view = readView();

let asked = null;

const frames = new WeakMap();

const painted = new WeakMap();

const SPOT = ["bd", "id", "to", "at"];

function put(node, html) {
  if (painted.get(node) === html) return;
  const held = node.contains(document.activeElement) ? document.activeElement.dataset : null;
  const spot = held?.bd ? SPOT.filter((key) => held[key] !== undefined).map((key) => `[data-${key}="${CSS.escape(held[key])}"]`).join("") : "";
  node.innerHTML = html;
  painted.set(node, html);
  if (spot) node.querySelector(spot)?.focus({ preventScroll: true });
}

const calm = () => document.body.classList.contains("no-motion");

function frameOf(pane) {
  const held = frames.get(pane);
  if (held) return held;
  pane.innerHTML = '<div class="bd"><header class="bd-top"><div class="bd-legend"></div><div class="bd-seg" role="group"></div></header><div class="bd-body"><div class="bd-comb"><div class="bd-wax" aria-hidden="true"></div></div><div class="bd-list"></div></div><div class="bd-toast" role="status" hidden></div></div>';
  pane.classList.add("bd-host");
  const root = pane.firstElementChild;
  const made = {
    pane, root, name: "", open: 0, menu: false, drag: null, settled: false, toast: 0, nodes: new Map(), at: new Map(), width: 0,
    legend: root.querySelector(".bd-legend"), seg: root.querySelector(".bd-seg"), body: root.querySelector(".bd-body"),
    comb: root.querySelector(".bd-comb"), wax: root.querySelector(".bd-wax"), list: root.querySelector(".bd-list"), note: root.querySelector(".bd-toast"),
  };
  root.addEventListener("click", (event) => act(made, event));
  root.addEventListener("pointerdown", (event) => grab(made, event));
  if (typeof ResizeObserver === "function") new ResizeObserver(() => {
    const width = made.body.clientWidth;
    if (!width || width === made.width || made.drag) return;
    made.width = width;
    if (view === "comb") paintComb(made);
  }).observe(made.body);
  frames.set(pane, made).set(root, made);
  return made;
}

const itemsOf = (frame) => shownItems(boardOf(frame.name));

const itemOf = (frame, id) => itemsOf(frame).find((one) => one.id === Number(id)) || null;

const othersOf = (frame) => (st.data?.sessions || []).filter((one) => one.by === frame.name);

function paintTop(frame, items) {
  const counts = countsOf(items);
  put(frame.legend, KINDS.map((kind) => `<span data-kind="${kind}"${counts[kind] ? "" : ' class="zero"'}>${markHtml(kind)}<b>${counts[kind]}</b> ${esc(legendSays[kind](counts[kind]))}</span>`).join(""));
  frame.seg.setAttribute("aria-label", phrase("How to see the board"));
  put(frame.seg, [["comb", "Comb"], ["list", "List"]].map(([key, says]) => `<button type="button" data-bd="view" data-to="${key}" aria-pressed="${view === key}">${esc(phrase(says))}</button>`).join(""));
}

function proofHtml(item) {
  const proof = proofOf(item);
  if (!proof.text) return "";
  if (proof.kind === "words") return `<p class="bd-proof">${esc(proof.text)}</p>`;
  return `<button type="button" class="cell-bt" data-bd="proof" data-id="${item.id}">${esc(phrase("See the proof"))}</button>`;
}

function answersHtml(item) {
  if (item.state === "refused") return `<button type="button" class="cell-bt" data-bd="drop" data-id="${item.id}">${esc(phrase("Fine by me"))}</button><button type="button" class="cell-bt" data-bd="insist" data-id="${item.id}">${esc(phrase("I still want it"))}</button>`;
  if (item.alone) return `<button type="button" class="cell-bt" data-bd="again" data-id="${item.id}">${esc(phrase("Ask again"))}</button>`;
  if (item.state !== "waiting") return "";
  const options = item.options || [];
  if (!options.length) return `<button type="button" class="cell-bt" data-bd="reply" data-id="${item.id}">${esc(phrase("Answer in the chat"))}</button>`;
  return options.map((one, at) => `<button type="button" class="cell-bt" data-bd="answer" data-id="${item.id}" data-at="${at}">${esc(one)}</button>`).join("");
}

function detailHtml(frame, item) {
  const kind = kindOf(item);
  const chats = [...(item.chat ? [{ name: "" }] : []), ...othersOf(frame).filter((one) => one.name !== item.chat)];
  const log = (item.log || []).filter((one) => LOG_SAYS[one.what]);
  const acts = [
    answersHtml(item),
    kind === "done" && proofOf(item).kind !== "words" ? proofHtml(item) : "",
    kind === "done" ? `<button type="button" class="cell-bt" data-bd="again" data-id="${item.id}">${esc(phrase("Ask again"))}</button>` : "",
    kind !== "done" && chats.length ? `<button type="button" class="cell-bt txt" data-bd="menu" data-id="${item.id}" aria-expanded="${frame.menu}">${esc(phrase("Pass to another chat"))}</button>` : "",
    kind !== "done" && item.state !== "refused" ? `<button type="button" class="cell-bt txt" data-bd="drop" data-id="${item.id}">${esc(phrase("Not needed any more"))}</button>` : "",
  ].join("");
  const menu = frame.menu && kind !== "done" ? `<div class="bd-menu">${chats.map((one) => `<button type="button" data-bd="move" data-id="${item.id}" data-to="${esc(one.name)}">${esc(chatSays(one.name))}</button>`).join("")}</div>` : "";
  return `<blockquote class="bd-quote">${esc(item.words || nameOf(item))}<small>${esc(phrase("You, {when}", { when: clockOf(item.at, phrase) }))}<button type="button" data-bd="where" data-id="${item.id}">${esc(phrase("See it in the chat"))}</button></small></blockquote>`
    + (kind === "done" && proofOf(item).kind === "words" ? proofHtml(item) : "")
    + `<ol class="bd-log">${log.map((one) => `<li><time>${esc(clockOf(one.at, phrase))}</time><span>${esc(LOG_SAYS[one.what](one))}</span></li>`).join("")}</ol>`
    + `<div class="bd-acts">${acts}</div>${menu}`;
}

function paintList(frame, items) {
  const groups = KINDS.map((kind) => [kind, items.filter((item) => kindOf(item) === kind)]).filter(([, own]) => own.length);
  const row = (item, kind) => {
    const open = frame.open === item.id;
    const who = item.chat && seatNamed(item.chat) ? chatSays(item.chat) : "";
    const side = open ? "" : `<span class="bd-side">${answersHtml(item)}${kind === "done" && proofOf(item).kind !== "words" ? proofHtml(item) : ""}</span>`;
    const sub = [who, kind === "done" && proofOf(item).kind === "words" ? proofOf(item).text : subOf(item, phrase)].filter(Boolean).join(" · ");
    return `<article class="bd-it${open ? " open" : ""}" data-kind="${kind}"><button type="button" class="bd-row" data-bd="open" data-id="${item.id}" aria-expanded="${open}">${markHtml(kind)}<span><b>${esc(nameOf(item))}</b><small>${esc(sub)}</small></span></button>${side}${open ? `<div class="bd-detail">${detailHtml(frame, item)}</div>` : ""}</article>`;
  };
  put(frame.list, groups.length ? groups.map(([kind, own]) => `<section data-group="${kind}"><h5>${esc(phrase(GROUP_SAYS[kind]))}<em>${own.length}</em></h5>${(kind === "done" ? [...own].reverse() : own).map((item) => row(item, kind)).join("")}</section>`).join("") : emptyHtml());
}

const emptyHtml = () => `<div class="bd-none"><h2>${esc(phrase("Nothing asked yet"))}</h2><p>${esc(phrase("What you ask in this chat shows up here, with who is doing it. It stays when the conversation is summarized."))}</p></div>`;

function wordsOf(cell, group) {
  if (cell.joined) return { title: phrase("{n} done", { n: cell.joined }), sub: phrase("see the proofs"), kind: "done" };
  if (cell.more) return { title: phrase("{n} more", { n: cell.more }), sub: phrase("see the list"), kind: "queue" };
  if (group) return { title: chatSays(group.chat), sub: group.count === 0 ? phrase("no requests") : group.count === 1 ? phrase("1 request") : phrase("{n} requests", { n: group.count }), kind: "chat" };
  return { title: nameOf(cell.item), sub: subOf(cell.item, phrase), kind: kindOf(cell.item) };
}

function cellNode(frame, key) {
  const had = frame.nodes.get(key);
  if (had) return had;
  const node = document.createElement(key === "chat:" ? "div" : "button");
  if (node.tagName === "BUTTON") node.type = "button";
  node.className = "bd-cell";
  node.innerHTML = CELL;
  node.dataset.key = key;
  frame.nodes.set(key, node);
  frame.comb.append(node);
  return node;
}

function moveTo(node, { x, y }) {
  node.style.translate = `${x}px ${y}px`;
}

function dressCell(frame, node, cell, group) {
  const { title, sub, kind } = wordsOf(cell, group);
  node.dataset.kind = kind;
  if (cell.item) node.dataset.id = cell.item.id;
  if (group) node.dataset.chat = group.chat;
  const act = cell.item ? "open" : group ? (group.chat ? "chat" : "") : "list";
  if (act) node.dataset.bd = act;
  if (act === "list") node.dataset.to = cell.joined ? "done" : "";
  if (cell.item) node.setAttribute("aria-expanded", String(frame.open === cell.item.id));
  node.classList.toggle("pick", !!cell.item && frame.open === cell.item.id);
  node.title = cell.item ? `${title}. ${sub}` : "";
  put(node.querySelector(".bd-t"), `${kind === "done" ? lucide("check") : ""}<b>${esc(title)}</b><small>${esc(sub)}</small>`);
}

function arrive(frame, node, item) {
  if (calm()) return;
  node.classList.add("born");
  setTimeout(() => {
    const mark = item ? frame.pane.closest(".tile")?.querySelector(`.sv-scroll .bd-marks [data-id="${item.id}"]`) : null;
    const from = mark?.getBoundingClientRect();
    if (!from?.width || !node.isConnected || typeof node.animate !== "function") return node.classList.remove("born");
    const to = node.getBoundingClientRect();
    const size = from.width / (node.offsetWidth || 1);
    const ghost = node.cloneNode(true);
    ghost.classList.remove("born");
    ghost.classList.add("bd-ghost");
    ghost.inert = true;
    Object.assign(ghost.style, { left: `${to.left + to.width / 2 - node.offsetWidth / 2}px`, top: `${to.top + to.height / 2 - node.offsetHeight / 2}px`, translate: "none" });
    document.body.append(ghost);
    const dx = from.left + from.width / 2 - to.left - to.width / 2;
    const dy = from.top + from.height / 2 - to.top - to.height / 2;
    const flight = ghost.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${size})` },
      { transform: `translate(${dx * 0.42}px, ${dy * 0.42 - 46}px) scale(${(size + 1) / 2})`, offset: 0.5 },
      { transform: "none" },
    ], { duration: FLIGHT_MS, easing: "cubic-bezier(.3, 0, .15, 1)" });
    const land = () => { ghost.remove(); node.classList.remove("born"); };
    flight.finished.then(land, land);
  }, FLIGHT_WAIT_MS);
}

function pinNode(frame, key, a, b, wanted) {
  const node = frame.nodes.get(key) || Object.assign(document.createElement("i"), { className: "bd-pin" });
  if (!frame.nodes.has(key)) {
    frame.nodes.set(key, node);
    frame.comb.append(node);
    if (frame.settled) requestAnimationFrame(() => node.classList.add("on"));
    else node.classList.add("on");
  }
  wanted.add(key);
  moveTo(node, { x: (a.x + b.x) / 2 + 57, y: (a.y + b.y) / 2 + 67 });
}

function paintWax(frame, cols, rows, taken) {
  let html = "";
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!taken.has(`${c},${r}`)) { const { x, y } = placeOf([c, r]); html += `<path transform="translate(${x} ${y})" d="${HEX}"/>`; }
  const { width, height } = sizeOf(cols, rows);
  put(frame.wax, `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${html}</svg>`);
  frame.comb.style.width = `${width}px`;
  frame.comb.style.height = `${height}px`;
}

function leave(frame, wanted) {
  for (const [key, node] of frame.nodes) {
    if (wanted.has(key)) continue;
    frame.nodes.delete(key);
    node.classList.remove("on");
    node.classList.add("gone");
    node.inert = true;
    setTimeout(() => node.remove(), LEAVE_MS);
  }
}

function paintComb(frame) {
  if (frame.drag) return;
  const width = frame.body.clientWidth || frame.width || 620;
  frame.width = width;
  const cols = colsIn(width - 48);
  const comb = combOf(itemsOf(frame), (chat) => !!seatNamed(chat));
  const { at, rows, taken } = layOut(comb, cols, frame.at);
  frame.at = at;
  frame.chats = [];
  const wanted = new Set();
  const place = (cell, group) => {
    const spot = at.get(cell.key);
    if (!spot) return null;
    const born = !frame.nodes.has(cell.key);
    const node = cellNode(frame, cell.key);
    wanted.add(cell.key);
    dressCell(frame, node, cell, group);
    moveTo(node, placeOf(spot));
    if (born && frame.settled) arrive(frame, node, cell.item);
    return placeOf(spot);
  };
  for (const group of comb.chats) {
    const centre = place({ key: group.key }, group);
    if (!centre) continue;
    frame.chats.push({ chat: group.chat, ...centre, node: frame.nodes.get(group.key) });
    for (const cell of group.cells) {
      const spot = place(cell);
      if (spot) pinNode(frame, `pin:${cell.key}`, centre, spot, wanted);
    }
  }
  for (const cell of comb.loose) place(cell);
  leave(frame, wanted);
  paintWax(frame, cols, rows, taken);
  paintPop(frame);
  frame.settled = true;
}

function paintPop(frame) {
  const item = frame.open ? itemOf(frame, frame.open) : null;
  const spot = item ? frame.at.get(`r${item.id}`) : null;
  frame.comb.classList.toggle("dim", !!spot);
  let pop = frame.body.querySelector(":scope > .bd-pop");
  if (!spot) { pop?.remove(); return; }
  if (!pop) {
    pop = document.createElement("div");
    pop.className = "bd-pop";
    pop.setAttribute("role", "dialog");
    frame.body.append(pop);
  }
  pop.setAttribute("aria-label", nameOf(item));
  put(pop, `<header><h3>${esc(nameOf(item))}</h3><button type="button" class="cell-ib" data-bd="close" aria-label="${esc(phrase("Close"))}">${lucide("x")}</button><p>${esc(subOf(item, phrase))}</p></header>${detailHtml(frame, item)}`);
  const { y } = placeOf(spot);
  const below = frame.comb.offsetTop + y + 164;
  const tall = pop.offsetHeight || 320;
  const room = Math.max(frame.body.scrollHeight, frame.body.clientHeight);
  pop.style.top = `${below + tall + 16 <= room || y < tall ? below : frame.comb.offsetTop + y - tall - 12}px`;
}

function paint(frame) {
  const items = itemsOf(frame);
  if (frame.open && !itemOf(frame, frame.open)) frame.open = 0;
  frame.root.dataset.view = items.length ? view : "list";
  paintTop(frame, items);
  if (view === "list" || !items.length) {
    frame.body.querySelector(":scope > .bd-pop")?.remove();
    paintList(frame, items);
  } else paintComb(frame);
}

function paintBoard(pane, s) {
  const frame = frameOf(pane);
  if (frame.name !== s.name) {
    for (const node of frame.nodes.values()) node.remove();
    Object.assign(frame, { name: s.name, open: 0, menu: false, settled: false, at: new Map(), nodes: new Map() });
    hush(frame);
  }
  const sent = asked?.name === s.name;
  if (sent) {
    frame.open = asked.id;
    frame.menu = false;
    asked = null;
  }
  paint(frame);
  if (sent) requestAnimationFrame(() => goInto(frame));
}

function goInto(frame) {
  if (!frame.open) return;
  const comb = view === "comb";
  const at = comb ? frame.body.querySelector(":scope > .bd-pop") : frame.list.querySelector(`.bd-row[data-id="${frame.open}"]`);
  at?.scrollIntoView?.({ block: "nearest" });
  (comb ? at?.querySelector('[data-bd="close"]') : at)?.focus({ preventScroll: true });
}

function show(frame, id) {
  frame.open = frame.open === id ? 0 : id;
  frame.menu = false;
  paint(frame);
  goInto(frame);
}

function shut(frame) {
  const was = frame.open;
  frame.open = 0;
  frame.menu = false;
  paint(frame);
  frame.nodes.get(`r${was}`)?.focus?.({ preventScroll: true });
}

function hush(frame) {
  clearTimeout(frame.toast);
  frame.note.hidden = true;
}

function toast(frame, says, undo) {
  hush(frame);
  frame.note.innerHTML = `<span>${esc(says)}</span>${undo ? `<button type="button" data-bd="undo">${esc(phrase("Undo"))}</button>` : ""}`;
  frame.undo = undo || null;
  frame.note.hidden = false;
  frame.toast = setTimeout(() => hush(frame), TOAST_MS);
}

const entryOf = (frame) => structPool.get(frame.name) || null;

async function change(frame, cmd, done = "", undo = null) {
  const e = entryOf(frame);
  const said = e ? await svCmd(e, { type: "board", ...cmd }) : null;
  if (!said?.ok) {
    toast(frame, phrase("The board did not take it. Try again."));
    return false;
  }
  keepBoard(e, said.board);
  if (done) toast(frame, done, undo);
  return true;
}

function write(frame, item, text) {
  const e = entryOf(frame);
  frame.open = 0;
  frame.menu = false;
  e?.type?.(text, [], item.id);
  paint(frame);
}

async function pass(frame, item, chat) {
  const was = item.chat || "";
  frame.open = 0;
  frame.menu = false;
  item.chat = chat;
  paint(frame);
  const went = await change(frame, { act: "move", id: item.id, chat }, phrase("Passed to: {chat}", { chat: chatSays(chat) }), () => change(frame, { act: "move", id: item.id, chat: was }));
  if (went) return;
  item.chat = was;
  paint(frame);
}

function showInChat(frame, item) {
  const e = entryOf(frame);
  const tile = frame.pane.closest(".tile");
  const bubble = [item.cid && `[data-cid="${CSS.escape(item.cid)}"]`, item.uuid && `[data-uuid="${CSS.escape(item.uuid)}"]`].filter(Boolean).map((one) => tile?.querySelector(`.sv-scroll > .sv-user${one}`)).find(Boolean);
  if (!bubble) return toast(frame, phrase("That message is further up in the chat"));
  if (e) e.atBottom = false;
  bubble.scrollIntoView({ block: "center" });
  bubble.classList.remove("cell-found");
  requestAnimationFrame(() => bubble.classList.add("cell-found"));
}

function openProof(frame, item, event) {
  const proof = proofOf(item);
  if (proof.kind === "link") return openLink(frame.name, proof.text, event);
  if (proof.kind === "picture") return openShot(proof.text, seatNamed(frame.name)?.where || "local", frame.name);
  return show(frame, item.id);
}

const ACTS = {
  view(frame, hit) {
    view = hit.dataset.to;
    try { localStorage.setItem(VIEW_KEY, view); } catch {}
    frame.settled = false;
    paint(frame);
  },
  list(frame, hit) {
    ACTS.view(frame, { dataset: { to: "list" } });
    if (hit.dataset.to) frame.list.querySelector(`[data-group="${hit.dataset.to}"]`)?.scrollIntoView({ block: "start" });
  },
  undo(frame) { const back = frame.undo; hush(frame); void back?.(); },
  close: shut,
  chat: (frame, hit) => showWorkOf(frame.name, hit.dataset.chat),
};

const ITEM_ACTS = {
  open: (frame, item) => show(frame, item.id),
  menu(frame) {
    frame.menu = !frame.menu;
    paint(frame);
    frame.body.querySelector(".bd-menu")?.scrollIntoView?.({ block: "nearest" });
  },
  move: (frame, item, hit) => pass(frame, item, hit.dataset.to || ""),
  answer: (frame, item, hit) => write(frame, item, `${nameOf(item)}: ${item.options?.[Number(hit.dataset.at)] || ""}`),
  again: (frame, item) => write(frame, item, phrase("Please do this one now: {title}", { title: nameOf(item) })),
  insist: (frame, item) => write(frame, item, phrase("I still want this one: {title}", { title: nameOf(item) })),
  reply(frame, item) {
    frame.open = 0;
    paint(frame);
    entryOf(frame)?.host?.querySelector(".sv-composer textarea, .sv-composer [contenteditable]")?.focus();
  },
  drop: (frame, item) => change(frame, { act: "drop", id: item.id }, phrase("Taken off the board: {title}", { title: nameOf(item) }), () => change(frame, { act: "back", id: item.id })),
  proof: (frame, item, hit, event) => openProof(frame, item, event),
  where: (frame, item) => showInChat(frame, item),
};

function act(frame, event) {
  if (frame.dropped) { frame.dropped = false; return; }
  const hit = event.target.closest("[data-bd]");
  if (!hit) {
    if (frame.open && view === "comb" && !event.target.closest(".bd-pop")) shut(frame);
    return;
  }
  const name = hit.dataset.bd;
  if (ACTS[name]) return void ACTS[name](frame, hit);
  const item = itemOf(frame, hit.dataset.id);
  if (item) void ITEM_ACTS[name]?.(frame, item, hit, event);
}

function boardKeys(event) {
  const frame = frames.get(event.target?.closest?.(".bd"));
  if (event.key !== "Escape" || !frame?.open) return false;
  shut(frame);
  return true;
}

function grab(frame, event) {
  const node = event.target.closest?.(".bd-cell[data-id]");
  if (!node || event.button !== 0 || view !== "comb" || !othersOf(frame).length) return;
  const item = itemOf(frame, node.dataset.id);
  if (!item || kindOf(item) === "done") return;
  const from = { x: event.clientX, y: event.clientY };
  const spot = placeOf(frame.at.get(`r${item.id}`) || [0, 0]);
  const move = (ev) => {
    const dx = ev.clientX - from.x;
    const dy = ev.clientY - from.y;
    if (!frame.drag) {
      if (Math.hypot(dx, dy) < LIFT_FROM) return;
      frame.drag = { item, node, aim: null, stop };
      node.classList.add("held");
      frame.comb.classList.add("aiming");
    }
    ev.preventDefault();
    moveTo(node, { x: spot.x + dx, y: spot.y + dy });
    const near = frame.chats.map((one) => ({ one, far: Math.hypot(one.x - spot.x - dx, one.y - spot.y - dy) })).sort((a, b) => a.far - b.far)[0];
    const aim = near && near.far < REACH ? near.one : null;
    if (aim === frame.drag.aim) return;
    frame.drag.aim?.node.classList.remove("aim");
    aim?.node.classList.add("aim");
    frame.drag.aim = aim;
  };
  const up = () => { if (frame.drag) { frame.dropped = true; setTimeout(() => { frame.dropped = false; }, 0); letGo(frame, true); } else stop(); };
  const cancel = () => (frame.drag ? letGo(frame, false) : stop());
  const quit = (ev) => {
    if (ev.key !== "Escape" || !frame.drag) return;
    ev.preventDefault();
    ev.stopPropagation();
    letGo(frame, false);
  };
  function stop() {
    window.removeEventListener("keydown", quit, true);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
  }
  window.addEventListener("keydown", quit, true);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
}

function letGo(frame, lands) {
  const { item, node, aim, stop } = frame.drag;
  frame.drag = null;
  stop();
  node.classList.remove("held");
  aim?.node.classList.remove("aim");
  frame.comb.classList.remove("aiming");
  if (lands && aim && aim.chat !== (item.chat || "")) return void pass(frame, item, aim.chat);
  paint(frame);
}

function markBubbles(e) {
  const board = boardOf(e.name);
  if (!board || !e.conv || !cellOn()) return;
  const marks = marksOf(board);
  let changed = false;
  for (const block of e.conv.blocks) {
    if (block.kind !== "bubble" || block.peer) continue;
    const own = marks.get(block.dataset?.cid) || marks.get(block.dataset?.uuid) || [];
    const said = own.map((one) => `${one.id}:${one.kind}`).join(" ");
    if ((block.marksSaid || "") === said) continue;
    block.marksSaid = said;
    block.marks = own.map((one) => ({ ...one, says: phrase(MARK_SAYS[one.kind], { title: one.title }) }));
    changed = true;
  }
  if (changed) svConvShow(e);
}

onBoard((e) => {
  markBubbles(e);
  render();
});

document.addEventListener("click", (event) => {
  const mark = event.target.closest?.(".sv-scroll .bd-marks [data-id]");
  const name = mark?.closest(".tile")?.dataset.name;
  if (!name) return;
  event.stopPropagation();
  asked = { name, id: Number(mark.dataset.id) };
  openSurface(name, BOARD);
}, true);

solidMounts.push(() => svConvWatch(markBubbles));

registerSurface({ id: BOARD, label: "Board", icon: "hexagon", order: 0, launcher: false, pinned: cellOn, ready: (s) => !!s?.structured && !s.anon && !!boardOf(s.name)?.on, paint: paintBoard, keys: boardKeys });

export { BOARD, boardKeys, markBubbles, paintBoard };
