import { render } from "./arrange.js";
import { backgroundWorkAct, backgroundWorkLine, paintBackgroundWork } from "./background-work.js";
import { openLink, paintMentions, wireLinks } from "./chat-and-panes.js";
import { giveImageChipItsPicture, paintSaidChips, wireChips } from "./context-chips.js";
import { liveStart, liveStep, phrase, renderMarkdownBlocks, solidMounts, st } from "./core.js";
import { enrichMarkdown } from "./markdown-rich.js";
import { focusSeat, goTo } from "./focus-navigation.js";
import { openShotFrom, wireMdShots } from "./picture-preview.js";
import { keepPrintOnPage } from "./keep-print.js";
import { openMemoryAt, openTeamMemoryAt } from "./memories.js";
import { memoryTurnDrop, memoryTurnScope, memoryTurnSend, memoryTurnUndo } from "./memory-turn.js";
import { editLanded, editOf } from "./edit-diff.js";
import { leaveEdit, saveEdit } from "./edit-message.js";
import { resultText, shotOfInput, shotsOfSaid, shotsOfTool, withoutImageNotes } from "./session-images.js";
import { fillSaid, markedSaid } from "/assets/said-lists.mjs";
import { renderMarkdown } from "/assets/markdown.mjs";
import { subagentRun } from "./subagent-runs.js";
import { paintSaidCommand, splitLeadingQuotes, structPool, svQuoteCard, workSummary } from "./structured-seats.js";
import { marksStatusAct, marksStatusLines } from "./seat-marks.js";
import { fillWithPastes, hasPasted } from "./pasted-text.js";
import { AGENT_TOOL, ASYNC_LAUNCH, DIFF_HUNK, IMAGE_NOTE_ONLY, SUB_LOG_MAX, SUB_STALE, diffLines, openArtifact, paintSubs, svArtLanded, svSubAsync, svSubPin, svSubUnpin, tookLabel } from "./subagents-dock.js";
import { SKILL_TOOL, artifactLink, oneLine, toolArg, toolFace, toolTitle, trimBody, unwrapHiveCall } from "./tool-face.js";
import { commandResult, deriveTimelineRows, lastTurnAt, legacyRows, workedFor } from "./timeline-rows.js";
import { jumpToQuote, needleOf, quotedBlock, quoteLines } from "./quote-jump.js";
import { pillBareLinks } from "./link-pills.js";
import { chatsOpenedIn, hiveCallOf } from "./orchestration-summary.js";
import { faviconOf, isBrowserTool, pageOfInput, prettyJson, toolArgs, webResults } from "./tool-inspector.js";
import { screenReaderHeard } from "./screen-reader.js";
import { cellOn } from "./cell-on.js";
import { onUnread, unreadBelow, unreadPainted, unreadSays, withUnread } from "./cell-unread.js";
import { STEP_MS, freshInk, inked, wordsDue } from "./cell-letters.js";
import { followsEnd, glide, knowHeights, widen } from "./cell-scroll.js";
import { arrives, keepPlaces } from "./cell-slide.js";
import { netSays } from "./net-state.js";
import { calmly } from "./pure-helpers.js";
import { fadeWhatChanged, keepItsRoom, letItSettle } from "./cell-swap.js";
import { givePlaceBack, messageBefore, openingOf, sealMessages, takePlace } from "./message-changes.js";
import { personChatOf, sayRefusal } from "./bond-words.js";
import { seatPart } from "./seat-pool.js";
import { markFileDrags } from "./file-drag.js";
import { prToolSummary } from "./pr-tool-summary.js";
import { liftImage, liftMedia, wireMedia } from "./media-card.js";

let convSolid = null;
const TOOK_SHOWN_FROM_MS = 10;

function svConvSeed() {
  return { blocks: [], subs: [], seq: 0, shownFrom: null, thinking: null, retrying: null, stopped: null, steers: new Set(), unreadSteers: new Set(), autoSteers: new Map(), steerStep: false };
}

const svConvHasBar = (blocks) => blocks[0]?.kind === "node" && String(blocks[0].key).endsWith(":earlier");

function svConvTurnStarts(blocks) {
  const starts = [];
  blocks.forEach((one, at) => { if (one.kind === "bubble") starts.push(one.peer && blocks[at - 1]?.kind === "peer" ? at - 1 : at); });
  return starts;
}

function svConvCutKey(blocks, keep, budget = Infinity) {
  const starts = svConvTurnStarts(blocks);
  if (!starts.length) return null;
  const sizeOf = (turn) => (starts[turn + 1] ?? blocks.length) - starts[turn];
  let first = starts.length - 1;
  let held = sizeOf(first);
  while (first > 0 && starts.length - first < keep && held + sizeOf(first - 1) <= budget) {
    first--;
    held += sizeOf(first);
  }
  return first > 0 ? blocks[starts[first]].key : null;
}

function svConvShownAt(conv) {
  if (!conv.shownFrom) return 0;
  const at = conv.blocks.findIndex((one) => one.key === conv.shownFrom);
  return at < 0 ? 0 : at;
}

const QUIET_TRIES = 3;

const passes = (one) => one.kind === "retry" && (one.state === "recovered" || (one.state === "retrying" && one.attempt <= QUIET_TRIES));

const leavesNoLine = (one) => !!one.takenBack || (cellOn() ? one.kind === "aside" || !!one.app || !!one.echoed || passes(one) : one.kind === "stopped");

const onlyLines = (blocks) => (blocks.some(leavesNoLine) ? blocks.filter((one) => !leavesNoLine(one)) : blocks);

function svConvShown(conv) {
  const at = svConvShownAt(conv);
  if (!at) return onlyLines(conv.blocks);
  return onlyLines(svConvHasBar(conv.blocks) ? [conv.blocks[0], ...conv.blocks.slice(at)] : conv.blocks.slice(at));
}

function svConvTurnsBehind(conv) {
  const at = svConvShownAt(conv);
  return svConvTurnStarts(conv.blocks).filter((start) => start < at).length;
}

function svConvKey(e) {
  return `${e.tag}:${++e.conv.seq}`;
}

function svConvSay(one) {
  const said = one.kind === "aside" ? { ...one, kind: "said", aside: true } : { ...one };
  if (one.parts) said.parts = one.parts.slice();
  if (one.was) said.was = one.was.slice();
  if (one.thumbs) said.thumbs = one.thumbs.map((t) => ({ ...t }));
  if (one.shots) said.shots = one.shots.map((t) => ({ ...t }));
  if (one.diff) said.diff = one.diff.map((t) => ({ ...t }));
  if (one.edit) said.edit = { file: one.edit.file, path: one.edit.path, added: one.edit.added, removed: one.edit.removed };
  if (one.items) said.items = one.items.map(svConvSay);
  return said;
}

const svConvDue = new Set();

const FOLLOW_SLACK = 40;
const OUT_CAP = 200000;

let timelineHook = null;

const convWatchers = [];

const svConvWatch = (watch) => convWatchers.push(watch);

let timelineBase = null;

function svConvTimeline(hook) {
  timelineHook = hook || null;
}

function svConvTimelineBase(hook) {
  timelineBase = hook || null;
}

const svConvTimelineOn = (e) => !!e?.convView;

function svConvUi(e) {
  return (e.tl ||= { unfolded: new Set(), expanded: new Set(), users: new Set() });
}

function svConvLook(e) {
  if (!svConvTimelineOn(e)) return null;
  const tl = svConvUi(e);
  const extra = timelineHook?.look?.(e) || {};
  return {
    say: phrase, keepsSaid: cellOn(), busy: !!e.turnOpen, waiting: (e.asked?.size || 0) > 0, since: extra.since || svConvTurnSince(e), thinking: e.conv.thinking?.text || "", writing: !!e.writing, net: netSays(e), tools: st.toolCalls || "all",
    steers: e.conv.steers, unreadSteers: e.conv.unreadSteers, autoSteers: e.conv.autoSteers, unfolded: tl.unfolded, expanded: tl.expanded, users: tl.users,
    turnFiles: extra.turnFiles || timelineBase?.turnFiles?.(e) || null, status: [...svConvBackground(e), ...(extra.status || marksStatusLines(e.name))]
  };
}

function svConvTurnSince(e) {
  const seat = (st.data?.sessions || []).find((one) => one.name === e.name && (!e.where || one.where === e.where));
  return Date.parse(seat?.turnSince || "") || 0;
}

function svConvBackground(e) {
  const line = backgroundWorkLine(e);
  return line ? [line] : [];
}

function svConvLegacy(row) {
  if (row.kind !== "work") return row;
  return { ...row, ...svConvTally(row.items), items: row.items };
}

function svConvLookSaid(e, look) {
  if (!look) return "";
  return JSON.stringify([e.conv.blocks.length, e.conv.shownFrom, look.busy, look.waiting, look.since, look.thinking.length, look.writing, look.net, look.tools,
    look.steers.size, look.unreadSteers.size, look.autoSteers?.size || 0, look.unfolded.size, look.expanded.size, look.users.size, look.status]);
}

function svConvTurnsSaid(look) {
  return JSON.stringify([look.tools, look.keepsSaid, [...look.steers], [...look.unreadSteers], [...(look.autoSteers?.keys() || [])], [...look.unfolded], [...look.expanded], [...look.users]]);
}

function svConvSettledRows(e, shown, look) {
  const held = e.convHeld;
  if (e.convWhole || !held || held.first !== shown[0] || held.at >= shown.length || shown[held.at] !== held.ask) return null;
  if (lastTurnAt(shown, look) !== held.at || svConvTurnsSaid(look) !== held.said) return null;
  return held;
}

function svConvTimelineRows(e, shown, look) {
  const held = svConvSettledRows(e, shown, look);
  if (!held) return { rows: deriveTimelineRows(shown.map(svConvSay), look), whole: true };
  const from = held.ask.peer && shown[held.at - 1]?.kind === "peer" ? held.at - 1 : held.at;
  return { rows: held.rows.concat(deriveTimelineRows(shown.slice(from).map(svConvSay), look)), whole: false };
}

function svConvHold(e, shown, look, rows) {
  const at = lastTurnAt(shown, look);
  const ask = shown[at];
  const split = ask ? rows.findLastIndex((row) => row.key === ask.key) : -1;
  if (split < 0) {
    e.convHeld = null;
    return;
  }
  const stored = e.convView.rows?.() || rows;
  e.convHeld = { ask, at, first: shown[0], said: svConvTurnsSaid(look), rows: stored.slice(0, split) };
}

function svConvPaint(e) {
  e.convFrame = 0;
  svConvDue.delete(e);
  if (!e.convView) return;
  const look = svConvLook(e);
  const shown = svConvShown(e.conv);
  const painted = look ? svConvTimelineRows(e, shown, look) : { rows: legacyRows(shown.map(svConvSay), true).map(svConvLegacy), whole: true };
  const rows = cellOn() ? withUnread(e, painted.rows.filter((row) => row.kind !== "status" || row.id !== "bg")) : painted.rows;
  e.convWhole = false;
  e.convRows = rows;
  e.convLookSaid = svConvLookSaid(e, look);
  const settle = keepPlaces(e);
  e.convView.show({ key: e.name, rows });
  if (!look) e.convHeld = null;
  else if (painted.whole) svConvHold(e, shown, look, rows);
  svConvWatchTail(e);
  settle(() => svConvPainted(e, look));
}

function svConvPaintRow(e, block) {
  if (e.convFrame || !e.convView?.showRow) return false;
  const rows = e.convRows || [];
  const at = rows.findLastIndex((row) => row.key === block.key);
  if (at < 0 || rows[at].kind !== "block" || rows[at].block?.key !== block.key) return false;
  const look = svConvLook(e);
  if (svConvLookSaid(e, look) !== e.convLookSaid) return false;
  rows[at] = { ...rows[at], block: svConvSay(block) };
  const el = e.scroll?.children?.[at];
  const was = el?.offsetWidth || 0;
  e.convView.showRow(at, rows[at]);
  if (was) widen(e, el, was);
  else arrives(e, el);
  svConvPainted(e, look);
  return true;
}

const SV_CONV_WATCHED = 48;

function svConvWatchTail(e) {
  if (typeof ResizeObserver !== "function" || !e.scroll) return;
  e.tailWatch ||= new ResizeObserver(() => { if (e.atBottom) svConvStick(e); });
  const tail = new Set([...e.scroll.children].filter((kid) => !kid.hidden).slice(-SV_CONV_WATCHED));
  for (const kid of e.tailWatched || []) if (!tail.has(kid)) e.tailWatch.unobserve(kid);
  for (const kid of tail) if (!e.tailWatched?.has(kid)) e.tailWatch.observe(kid);
  e.tailWatched = tail;
}

function svConvPainted(e, look) {
  if (e.holdOnce) {
    e.holdOnce = false;
    const s = e.scroll;
    if (s.scrollHeight - s.scrollTop - s.clientHeight > FOLLOW_SLACK) e.atBottom = false;
  } else svConvStick(e);
  followsEnd(e);
  svConvEndPill(e, look);
  unreadPainted(e);
  if (look) timelineHook?.painted?.(e);
  screenReaderHeard(e);
  knowHeights(e);
  for (const watch of convWatchers) watch(e);
}

function svConvRowEls(e) {
  const els = new Map();
  const kids = e.scroll?.children || [];
  (e.convRows || []).forEach((row, at) => { if (kids[at]) els.set(row.key, kids[at]); });
  return els;
}

function svConvElements(e) {
  svConvFlush(e);
  return svConvRowEls(e);
}

function svConvStick(e) {
  if (e.scroll && e.atBottom && !glide(e)) e.scroll.scrollTop = e.scroll.scrollHeight;
}

function svConvLetGo(e) {
  if (!svConvTimelineOn(e) || !(e.scroll?.scrollTop > 0)) return;
  e.atBottom = false;
  followsEnd(e);
}

function svConvScrolled(e) {
  const s = e.scroll;
  const distance = s.scrollHeight - s.scrollTop - s.clientHeight;
  const last = e.lastScrollY || 0;
  if (e.dragging && s.scrollTop < last - 1) svConvLetGo(e);
  if (distance <= FOLLOW_SLACK && s.scrollTop >= last) e.atBottom = true;
  followsEnd(e);
  svConvRemember(e);
}

function svConvRemember(e) {
  if (e.rememberFrame) return;
  e.rememberFrame = requestAnimationFrame(() => {
    e.rememberFrame = 0;
    const view = e.scroll.getBoundingClientRect();
    if (!view.height) return;
    const rows = e.convRows || [];
    const kids = e.scroll.children;
    for (let at = 0; at < rows.length; at++) {
      const box = kids[at]?.getBoundingClientRect();
      if (!box || box.bottom <= view.top) continue;
      e.tlPos = { key: rows[at].key, offset: view.top - box.top };
      return;
    }
  });
}

function svConvRestore(e) {
  if (!e.scroll?.isConnected) return;
  if (e.atBottom || !e.tlPos) return svConvStick(e);
  const el = svConvRowEls(e).get(e.tlPos.key);
  if (!el?.getBoundingClientRect) return;
  const s = e.scroll;
  s.scrollTop = el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop + e.tlPos.offset;
  e.lastScrollY = s.scrollTop;
}

function svConvToggle(e, set, key) {
  const held = svConvUi(e)[set];
  if (!held || !key) return;
  if (held.has(key)) held.delete(key);
  else held.add(key);
  e.holdOnce = true;
  svConvShowNow(e);
}

const escHtml = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function svConvEndPill(e, look) {
  const jump = seatPart(e, ".sv-jump");
  if (!jump) return;
  let html = "";
  if (look) {
    const queued = e.queuedEls?.length || 0;
    const subs = e.subs?.size || 0;
    const fresh = unreadBelow(e);
    const summary = [queued ? phrase("{n} queued", { n: queued }) : "", subs ? (subs === 1 ? phrase("Subagent running") : phrase("{n} subagents running", { n: subs })) : ""].filter(Boolean).join(" · ");
    html = `<svg class="tl-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg><span>${escHtml(fresh ? unreadSays(fresh) : phrase("Scroll to end"))}</span>${summary ? `<span class="tl-jsum"><span aria-hidden="true">· </span>${escHtml(summary)}</span>` : ""}`;
  }
  if ((jump.dataset.tl || "") === html) return;
  if (html) {
    jump.dataset.tl = html;
    jump.innerHTML = html;
  } else {
    delete jump.dataset.tl;
    jump.textContent = phrase("↓ latest");
  }
}

document.addEventListener("hive:marks", () => {
  for (const e of structPool.values()) if (e.convView) svConvShow(e);
});

function svConvShow(e) {
  e.convWhole = true;
  svConvShowTail(e);
}

onUnread(svConvShow);

function svConvShowTail(e) {
  if (!e.convView || e.convFrame) return;
  svConvDue.add(e);
  e.convFrame = requestAnimationFrame(() => svConvPaint(e));
}

function svConvInTail(e, block) {
  const ask = e.convHeld?.ask;
  const blocks = e.conv.blocks;
  if (!ask || !block) return false;
  for (let at = blocks.length - 1; at >= 0; at--) {
    if (blocks[at] === block) return true;
    if (blocks[at] === ask) return false;
  }
  return false;
}

function svConvShowAt(e, block) {
  if (svConvInTail(e, block)) svConvShowTail(e);
  else svConvShow(e);
}

function svConvRepaint(e) {
  if (e.convFrame) cancelAnimationFrame(e.convFrame);
  svConvPaint(e);
}

function svConvShowNow(e) {
  e.convWhole = true;
  svConvRepaint(e);
}

function svConvFlush(e) {
  if (e.convFrame) svConvRepaint(e);
}

function svConvFlushAll() {
  for (const e of [...svConvDue]) svConvFlush(e);
}

function svConvShowSubs(e) {
  svConvShow(e);
  paintBackgroundWork(e);
}

const SV_CONV_QUIET = ["think", "work", "tool", "retry", "aside"];

const svConvSayKind = (one) => (one.kind === "bubble" ? "bubble" : "said");

function svConvAppend(e, el) {
  return svConvPush(e, { key: svConvKey(e), kind: "node", el });
}

function svConvAppendAfter(e, anchor, el, more = {}) {
  const at = anchor ? e.conv.blocks.indexOf(anchor) : -1;
  const block = { key: svConvKey(e), kind: "node", el, ...more };
  if (at < 0) return svConvPush(e, block);
  e.conv.blocks.splice(at + 1, 0, block);
  svConvShow(e);
  return block;
}

function svConvPrepend(e, block) {
  e.conv.blocks.unshift(block);
  svConvShow(e);
  return block;
}

const LEAVES_THE_STOP = new Set(["meta", "node", "memturn"]);

function svConvPastStop(e, block) {
  const held = e.conv.stopped;
  if (!held || LEAVES_THE_STOP.has(block.kind)) return;
  e.conv.stopped = null;
  held.past = true;
  svConvShow(e);
}

function svConvPush(e, block) {
  const blocks = e.conv.blocks;
  svConvPastStop(e, block);
  const held = blocks.length;
  if (block.kind === "bubble") for (let at = blocks.length - 1; at >= 0; at--) if (blocks[at].kind === "memturn") blocks.splice(at, 1);
  if (blocks.length !== held) e.convWhole = true;
  blocks.push(block);
  if (block.kind === "bubble" || (block.kind === "said" && !block.streaming)) svConvStamp(e, block);
  svConvShowTail(e);
  return block;
}

const svConvAsCard = (one) => ({ dataset: { kind: one.face }, querySelector: () => ({ textContent: one.arg }) });

function svConvTally(items) {
  const cards = items.filter((one) => one.kind === "tool");
  const failed = cards.filter((one) => one.stat === "bad").length;
  const spent = cards.reduce((sum, one) => sum + Number(one.ms || 0), 0);
  return {
    name: workSummary(cards.map(svConvAsCard)),
    bad: !!failed,
    badly: failed ? phrase("{n} failed", { n: failed }) : "",
    ms: spent ? tookLabel(spent) : ""
  };
}

function svConvNear(e, block, back) {
  const list = e.conv.blocks;
  let at = list.indexOf(block) + (back ? -1 : 1);
  while (at >= 0 && at < list.length) {
    const one = list[at];
    if (one.kind === "said" || one.kind === "bubble") return one;
    if (!SV_CONV_QUIET.includes(one.kind)) return null;
    at += back ? -1 : 1;
  }
  return null;
}

function svConvNow(e) {
  if (e.heardAt && Date.now() - e.heardAt > 1000) return Date.now();
  return e.at || Date.now();
}

function svConvStamp(e, block) {
  const at = String(svConvNow(e));
  const prev = svConvNear(e, block, true);
  const goes = !!prev && svConvSayKind(prev) === svConvSayKind(block) && prev.stamped;
  block.stamped = true;
  block.at = at;
  block.said = goes ? prev.said || prev.at : at;
  if (goes) prev.stamped = false;
}

function svConvStopped(e) {
  sealMessages(e.conv.blocks);
  const ask = e.conv.blocks.findLast((one) => one.kind === "bubble" && one.at);
  const took = ask ? workedFor((e.at || Date.now()) - Number(ask.at)) : "";
  const text = took ? phrase("You stopped after {d}", { d: took }) : phrase("You stopped this response");
  return svConvPush(e, { key: svConvKey(e), kind: "meta", cls: "sv-meta sv-stopped", text });
}

function svConvLine(e, cls, text) {
  if (!/(^|\s)sv-user(\s|$)/.test(cls)) return svConvPush(e, { key: svConvKey(e), kind: "meta", cls, text });
  return svConvPush(e, { key: svConvKey(e), kind: "bubble", body: svConvBubbleBody(text, e), text: String(text ?? ""), thumbs: [], dataset: {}, peer: /(^|\s)peer(\s|$)/.test(cls), stamped: false, at: "", said: "", editing: null });
}

function fillMarked(el, words) {
  const box = el.ownerDocument.createElement("div");
  box.className = "sv-said-md md";
  box.innerHTML = renderMarkdown(words);
  el.textContent = "";
  el.append(box);
  return el;
}

const fillWords = (el, words) => (markedSaid(words) ? fillMarked(el, words) : fillSaid(el, words, paintSaidCommand));

const quoteLetters = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const SV_CONV_UNCOPIED = "button, svg, .md-codehead, .md-tablebar, .sv-stamp, .mshots, .uatts";

function svConvCopyText(block) {
  const hold = document.createElement("template");
  hold.innerHTML = block.kind === "bubble" ? block.body || "" : (block.parts || []).join("");
  for (const kept of hold.content.querySelectorAll("[data-md-copy]")) kept.replaceWith(kept.dataset.mdCopy);
  for (const hidden of hold.content.querySelectorAll(SV_CONV_UNCOPIED)) hidden.remove();
  return hold.content.textContent;
}

function svConvRunAround(blocks, block) {
  const at = blocks.indexOf(block);
  const run = [block];
  for (const step of [-1, 1]) {
    for (let i = at + step; i >= 0 && i < blocks.length; i += step) {
      const one = blocks[i];
      if (SV_CONV_QUIET.includes(one.kind)) continue;
      if ((one.kind !== "said" && one.kind !== "bubble") || svConvSayKind(one) !== svConvSayKind(block)) break;
      if (step < 0) run.unshift(one);
      else run.push(one);
    }
  }
  return run;
}

function svConvQuotesPart(e, said) {
  const blocks = e?.conv?.blocks || [];
  const source = quotedBlock(blocks, blocks.length, needleOf(quoteLines(said)));
  if (!source) return false;
  const quoted = quoteLetters(said);
  return !!quoted && quoted !== quoteLetters(svConvRunAround(blocks, source).map(svConvCopyText).join(" "));
}

function svConvQuoteCards(e, text, split) {
  const cards = document.createElement("div");
  cards.className = "sv-said-quotes";
  cards.dataset.mdCopy = text.slice(0, text.length - split.rest.length).replace(/\n$/, "");
  for (const quoted of split.quotes) cards.appendChild(svQuoteCard(quoted, svConvQuotesPart(e, quoted)));
  return cards;
}

function svConvBubbleBody(text, e) {
  const hold = document.createElement("div");
  const split = splitLeadingQuotes(text);
  const said = (el, words) => (hasPasted(words) ? fillWithPastes(el, words, (part, piece) => paintSaidChips(fillWords(part, piece))) : paintSaidChips(fillWords(el, words)));
  if (!split) {
    said(hold, text);
  } else {
    hold.appendChild(svConvQuoteCards(e, String(text), split));
    if (split.rest) {
      const body = document.createElement("div");
      body.className = "sv-said-body";
      said(body, split.rest);
      hold.appendChild(body);
    }
  }
  return liftMedia(hold, e).innerHTML;
}

const svConvBubbleAt = (e, uuid) => (uuid ? e.conv.blocks.findIndex((one) => one.kind === "bubble" && one.dataset?.uuid === uuid) : -1);

function svConvBubbleOf(e, uuid) {
  return e.conv.blocks[svConvBubbleAt(e, uuid)] || null;
}

function svConvBeforeCompact(e, uuid) {
  const at = svConvBubbleAt(e, uuid);
  return at >= 0 && e.conv.blocks.slice(at + 1).some((one) => one.kind === "meta" && /(^|\s)sv-compacted(\s|$)/.test(one.cls || ""));
}

function svConvEdit(e, uuid, words) {
  const block = svConvBubbleOf(e, uuid);
  if (!block) return null;
  for (const one of e.conv.blocks) if (one.editing && one !== block) one.editing = null;
  block.editing = { text: block.text || "", busy: false, error: "", ...words };
  svConvShow(e);
  return block;
}

function svConvEditing(e, block, change = null) {
  if (!block) return;
  block.editing = change && block.editing ? { ...block.editing, ...change } : null;
  svConvShow(e);
}

function svConvRewind(e, uuid) {
  const at = svConvBubbleAt(e, uuid);
  if (at < 0) return false;
  e.conv.thinking = null;
  e.conv.retrying = null;
  e.conv.stopped = null;
  e.conv.blocks.splice(at);
  svConvShow(e);
  return true;
}

function svConvSaidAs(e, was, uuid) {
  const block = svConvBubbleOf(e, was);
  if (!block) return;
  block.dataset.uuid = uuid;
  svConvShow(e);
}

function svConvMentions(block) {
  const hold = document.createElement("div");
  hold.innerHTML = block.body;
  paintMentions(hold);
  block.body = hold.innerHTML;
  return block;
}

function svConvThumb(e, block, path) {
  const short = path.split("/").pop();
  const src = `/api/image?path=${encodeURIComponent(path)}&where=${e.where}&name=${encodeURIComponent(e.name)}`;
  const inline = liftImage(block.body, block.thumbs.length + 1, path, e) || giveImageChipItsPicture(block.body, block.thumbs.length + 1, { src, name: short, path });
  if (inline) block.body = inline;
  block.thumbs.push({
    key: `${block.key}:${block.thumbs.length}`,
    inline: !!inline,
    path,
    mark: `#${block.thumbs.length + 1}`,
    src,
    alt: short,
    name: short,
    title: phrase("{short} — click to see it big", { short })
  });
  svConvShow(e);
}

const KEEP_WORDS = () => ({
  keep: phrase("keep on the page"),
  keepTitle: phrase("keep this print on the mission's page, with a caption"),
  caption: phrase("what this print shows, in one line"),
  after: phrase("after #"),
  afterTitle: phrase("which print this one follows: empty continues the last one, 0 starts a flow of its own"),
  keeping: phrase("keeping…"),
  kept: `${phrase("on the page")} ✓`
});

const SAYS_ERROR = /^\s*API Error\b/;

function svConvTakesPlace(e, block, edits) {
  if (!cellOn() || e.keepsEveryLine || SAYS_ERROR.test(block.raw)) return null;
  const { blocks } = e.conv;
  const heldTo = e.convHeld ? blocks.indexOf(e.convHeld.ask) : -1;
  if (!takePlace(blocks, block, edits)) return null;
  if (block.took.some(({ at }) => at < heldTo)) e.convWhole = true;
  return svConvRowEls(e).get(block.key) || null;
}

const saidBlock = (e, text, more = {}) => ({ key: svConvKey(e), kind: "said", raw: String(text || ""), parts: renderMarkdownBlocks(text), streaming: false, stamped: false, at: "", said: "", shots: [], words: KEEP_WORDS(), ...more });

function svConvAside(e, text) {
  return svConvPush(e, saidBlock(e, text, { kind: "aside", at: String(svConvNow(e)) }));
}

function svConvWriting(e, now) {
  if (!!e.writing === now) return;
  e.writing = now;
  svConvShowTail(e);
}

function noteOfTheSameWords(blocks, text) {
  for (let at = blocks.length - 1; at >= 0; at -= 1) {
    if (blocks[at].kind === "bubble") return -1;
    if (blocks[at].kind === "aside") return blocks[at].raw.trim() === text.trim() ? at : -1;
  }
  return -1;
}

function svConvReword(e, block, text) {
  const room = keepItsRoom(cellOn() ? svConvRowEls(e).get(block.key) || null : null);
  const was = [...(block.was || []), { key: `${block.key}:${(block.was || []).length}`, at: block.at, parts: block.parts }];
  Object.assign(block, { raw: text, parts: renderMarkdownBlocks(text), shots: [], was, at: String(svConvNow(e)), takenBack: false });
  svConvShowAt(e, block);
  svConvShots(e, block, shotsOfSaid(text));
  if (room) {
    svConvFlush(e);
    fadeWhatChanged(room);
    letItSettle(room);
  }
  return block;
}

function svConvTold(e, ev) {
  const { id, gone } = ev.told;
  const { blocks } = e.conv;
  const text = (ev.message?.content || []).filter((one) => one.type === "text").map((one) => one.text).join("\n");
  const standing = id ? blocks.findLast((one) => one.told === id) : null;
  svConvWriting(e, false);
  if (gone) {
    if (!standing) return null;
    standing.takenBack = true;
    svConvShow(e);
    return standing;
  }
  if (standing) return svConvReword(e, standing, text);
  const same = noteOfTheSameWords(blocks, text);
  if (same >= 0) blocks.splice(same, 1);
  const block = saidBlock(e, text, { told: id, sealed: true, seq: Number(ev.seq) || 0 });
  svConvPush(e, block);
  svConvShots(e, block, shotsOfSaid(text));
  return block;
}

function svConvSaid(e, text, edits = false) {
  const block = saidBlock(e, text);
  const room = keepItsRoom(svConvTakesPlace(e, block, edits));
  delete block.took;
  svConvPush(e, block);
  svConvShots(e, block, shotsOfSaid(text));
  if (room) {
    svConvFlush(e);
    fadeWhatChanged(room);
    letItSettle(room);
  }
  return block;
}

function svConvTakenBack(e) {
  const block = messageBefore(e.conv.blocks, e.draft?.block);
  if (!block || !cellOn()) return null;
  block.takenBack = true;
  block.sealed = true;
  svConvShow(e);
  return block;
}

function svConvSettle(e, text) {
  const block = e.draft?.block;
  if (!block || e.draft.raw.trim() !== String(text).trim() || !e.conv.blocks.includes(block)) return null;
  block.streaming = false;
  delete block.took;
  block.raw = String(text || "");
  block.parts = renderMarkdownBlocks(text);
  svConvStamp(e, block);
  svConvShots(e, block, shotsOfSaid(text));
  svConvShowAt(e, block);
  if (block.ink && cellOn() && !calmly()) {
    svConvFlush(e);
    svConvInk(e, block);
  }
  if (e.draft.room) {
    svConvFlush(e);
    letItSettle(e.draft.room);
  }
  return block;
}

function svConvThink(e, body, dur) {
  e.conv.thinking = null;
  return svConvPush(e, { key: svConvKey(e), kind: "think", thinking: phrase("thinking"), thought: phrase("thought"), dur, body });
}

function svConvThinking(e, text, fresh = false) {
  if (fresh || !e.conv.thinking) e.conv.thinking = { text: "" };
  e.conv.thinking.text += String(text || "");
  svConvShowTail(e);
}

const RETRY_WHYS = [
  [/^(529|overloaded)/i, "the model has too many requests now"],
  [/^(429|rate_limit)/i, "too many requests at the same time"],
  [/^(401|403|authentication|permission)/i, "the login was not accepted"],
  [/^(5\d\d|api_error|server_error)/i, "the model service failed"],
  [/econn|enotfound|etimedout|epipe|socket|network|fetch failed|connection/i, "the connection dropped"]
];

const retryWhy = (code) => {
  const known = RETRY_WHYS.find(([like]) => like.test(code));
  return known ? phrase(known[1]) : code;
};

function svConvRetryLabel(block) {
  const n = block.attempt;
  if (block.state === "recovered") return n === 1 ? phrase("Recovered after 1 retry") : phrase("Recovered after {n} retries", { n });
  if (block.state === "failed") return n === 1 ? phrase("Gave up after 1 retry") : phrase("Gave up after {n} retries", { n });
  if (!block.delay) return block.max ? phrase("Trying again · {n} of {max}", { n, max: block.max }) : phrase("Trying again");
  const d = tookLabel(block.delay);
  return block.max ? phrase("Trying again in {d} · {n} of {max}", { n, max: block.max, d }) : phrase("Trying again in {d}", { d });
}

function svConvRetry(e, ev) {
  let block = e.conv.retrying;
  if (!block) block = e.conv.retrying = svConvPush(e, { key: svConvKey(e), kind: "retry", state: "retrying", attempt: 0, max: 0, delay: 0, why: "", label: "" });
  block.attempt = Number(ev.attempt) || block.attempt + 1;
  block.max = Number(ev.max_retries) || 0;
  block.delay = Math.max(0, Number(ev.retry_delay_ms) || 0);
  block.code = ev.error_status ? String(ev.error_status) : ev.error && ev.error !== "unknown" ? String(ev.error) : "";
  block.why = retryWhy(block.code);
  block.label = svConvRetryLabel(block);
  svConvShowAt(e, block);
  return block;
}

function svConvRecovered(e, failed = false) {
  const block = e.conv.retrying;
  if (!block) return;
  e.conv.retrying = null;
  block.state = failed ? "failed" : "recovered";
  block.label = svConvRetryLabel(block);
  svConvShowAt(e, block);
}

const ERROR_CODE = /(?:api error|status(?: code)?|http)\D{0,3}(\d{3})\b/i;

const ERROR_NAME = /overloaded|rate_limit|authentication|permission|api_error|server_error/i;

const TOO_LONG = /prompt is too long|context (?:length|window)/i;

const SAYS_LIMIT = /hit your [\w' -]{0,40}limit\b|usage limit/i;

function stoppedWhy(error) {
  if (TOO_LONG.test(error)) return phrase("the conversation got too long for this model");
  const code = ERROR_CODE.exec(error)?.[1] || ERROR_NAME.exec(error)?.[0] || error;
  const known = RETRY_WHYS.find(([like]) => like.test(code));
  return phrase(known ? known[1] : "something went wrong on the way");
}

function svConvBroke(e, error) {
  const raw = String(error || "").trim();
  if (!raw || SAYS_LIMIT.test(raw)) return null;
  const last = e.conv.blocks.findLast((one) => one.kind === "said" || one.kind === "bubble");
  if (last?.kind === "said" && last.raw.trim() === raw) last.echoed = true;
  const why = stoppedWhy(raw);
  const block = svConvPush(e, { key: svConvKey(e), kind: "stopped", why: `${why.charAt(0).toLocaleUpperCase()}${why.slice(1)}.`, raw, past: !!e.mirror });
  e.conv.stopped = block;
  svConvShow(e);
  return block;
}

function svConvMended(e) {
  const held = e.conv?.stopped;
  if (!held) return;
  e.conv.stopped = null;
  const at = e.conv.blocks.indexOf(held);
  if (at >= 0) e.conv.blocks.splice(at, 1);
  svConvShow(e);
}

function svConvTurnEnded(e, failed = false) {
  sealMessages(e.conv.blocks);
  e.conv.thinking = null;
  svConvRecovered(e, failed);
  svConvShowTail(e);
}

function svConvTurnStart(e) {
  const blocks = e.conv.blocks;
  const at = blocks.findLastIndex((one) => one.kind === "bubble" && !one.peer);
  if (at < 0 || blocks[at].turnStart || blocks.slice(at + 1).some((one) => ["said", "tool", "aside"].includes(one.kind))) return;
  blocks[at].turnStart = true;
  svConvShowAt(e, blocks[at]);
}

function svConvSteer(e, cid, meta = null) {
  if (!cid) return;
  e.conv.steers.add(cid);
  e.conv.unreadSteers.add(cid);
  if (meta) e.conv.autoSteers.set(cid, meta);
  e.conv.steerStep = false;
  svConvShow(e);
}

function svConvSteerSaw(e, ev) {
  const unread = e.conv?.unreadSteers;
  if (!unread?.size) return;
  const content = ev.message?.content;
  if (ev.type === "user" && Array.isArray(content) && content.some((one) => one?.type === "tool_result")) {
    e.conv.steerStep = true;
    return;
  }
  if (ev.type === "result" || (ev.type === "assistant" && e.conv.steerStep)) {
    unread.clear();
    e.conv.steerStep = false;
    svConvShow(e);
  }
}

function svConvResay(e, cid, text, images) {
  const block = cid && typeof text === "string" ? e.conv?.blocks.find((one) => one.kind === "bubble" && one.dataset?.cid === cid) : null;
  if (!block) return;
  block.body = svConvBubbleBody(text, e);
  block.text = text;
  block.thumbs = [];
  for (const path of Array.isArray(images) ? images : []) svConvThumb(e, block, path);
  svConvShow(e);
}

function svConvDispatched(e, cid) {
  if (!cid) return;
  const list = e.conv.blocks;
  const at = list.findLastIndex((one) => one.kind === "bubble" && one.dataset?.cid === cid);
  if (at < 0 || at === list.length - 1) return;
  const [bubble] = list.splice(at, 1);
  list.push(bubble);
  bubble.stamped = false;
  svConvStamp(e, bubble);
  svConvShow(e);
}

function svConvNote(e, label, body) {
  return svConvPush(e, { key: svConvKey(e), kind: "think", label, body });
}

const TO_PERSON = /^(?:mcp__hive__)?(message|ask|connect_person)$/;

function svConvToPerson(e, call) {
  if (!cellOn()) return null;
  const tool = TO_PERSON.exec(String(call?.name || ""))?.[1];
  const input = call?.input && typeof call.input === "object" ? call.input : {};
  if (!tool || input.end === true) return null;
  const asks = tool === "connect_person";
  const person = personChatOf(asks ? `${String(input.person || "").trim().toLowerCase()}/connection` : input.seat);
  const text = String((asks ? input.why : tool === "ask" ? input.question : input.text) || "").trim();
  if (!person || !text) return null;
  return svConvPush(e, { key: svConvKey(e), kind: "outside", tool: call.id, asks, dev: person.dev, name: person.name, chat: person.chat, seat: asks ? "" : String(input.seat), text, failed: "", dataset: {} });
}

function svConvPersonMissed(e, id, said) {
  const block = e.conv?.blocks.findLast((one) => one.kind === "outside" && one.tool === id);
  if (!block) return;
  if (/must not leave this machine/.test(String(said || ""))) block.text = phrase("(hidden here too)");
  block.failed = sayRefusal(said).split("\n")[0].slice(0, 240) || phrase("it did not leave");
  svConvShow(e);
}

function svConvPeer(e, from, consumed, seat = from, person = null) {
  return svConvPush(e, {
    key: svConvKey(e), kind: "peer", from: `${phrase("from")} `, name: from, seat, person,
    says: phrase(consumed ? "answering what this chat asked" : "another chat wrote to this one")
  });
}

const titleOf = (word) => (word ? word[0].toUpperCase() + word.slice(1) : "");

function switchSays(from, to, nameOf) {
  const model = nameOf(from.model) !== nameOf(to.model);
  const effort = (from.effort || "") !== (to.effort || "");
  if (!model && !effort) return null;
  const level = (one) => (one ? titleOf(one) : model ? "" : phrase("Default"));
  const side = (one) => [model ? nameOf(one.model) : "", effort ? level(one.effort) : ""].filter(Boolean).join(" ");
  return { from: side(from), to: side(to) };
}

function svConvSwitch(e, before, after, nameOf) {
  const last = e.conv.blocks.at(-1);
  const held = last?.kind === "switch" ? last : null;
  const from = held ? held.before : before;
  const said = switchSays(from, after, nameOf);
  if (!said) {
    if (held) {
      e.conv.blocks.pop();
      svConvShow(e);
    }
    return null;
  }
  if (held) {
    Object.assign(held, { after, ...said });
    svConvShow(e);
    return held;
  }
  return svConvPush(e, { key: svConvKey(e), kind: "switch", before: from, after, ...said });
}

function svConvStream(e, chunk) {
  if (!e.draft) {
    const opening = `${e.held || ""}${chunk}`;
    const read = openingOf(opening);
    e.held = read.waits ? opening : "";
    if (read.waits) return;
    chunk = read.text;
    const block = { key: svConvKey(e), kind: "said", parts: [], streaming: true, stamped: false, at: "", said: "", shots: [], words: KEEP_WORDS() };
    const room = keepItsRoom(svConvTakesPlace(e, block, read.edits));
    if (room) fadeWhatChanged(room);
    e.draft = { block: svConvPush(e, block), held: liveStart(), pending: "", raw: "", frame: 0, room };
  }
  e.draft.raw += chunk;
  e.draft.pending += chunk;
  if (!e.draft.frame) e.draft.frame = requestAnimationFrame(() => svConvDraftPaint(e));
}

function svConvDraftPaint(e) {
  const draft = e.draft;
  if (!draft) return;
  draft.frame = 0;
  if (!draft.pending) return;
  const softly = cellOn() && !calmly() && !document.hidden;
  const now = performance.now();
  const due = softly ? svConvTake(draft, now) : draft.pending.length;
  if (due) {
    draft.held = liveStep(draft.held, draft.pending.slice(0, due));
    draft.pending = draft.pending.slice(due);
    draft.shownAt = now;
    draft.block.parts = draft.held.blocks;
    if (!svConvPaintRow(e, draft.block)) svConvRepaint(e);
    if (softly) svConvInk(e, draft.block, now);
  }
  if (draft.pending) draft.frame = requestAnimationFrame(() => svConvDraftPaint(e));
}

function svConvTake(draft, now) {
  const waited = now - (draft.shownAt || 0);
  return waited < STEP_MS ? 0 : wordsDue(draft.pending, waited);
}

function svConvInk(e, block, now = performance.now()) {
  const el = svConvRowEls(e).get(block.key);
  if (!el) return;
  block.ink ||= freshInk();
  inked(block.ink, el, now);
}

function svConvCards(e) {
  return e.conv.blocks.filter((one) => one.kind === "tool");
}

function svConvDraftDrop(e) {
  const at = e.conv.blocks.indexOf(e.draft.block);
  if (at >= 0) e.conv.blocks.splice(at, 1);
  if (at >= 0 && givePlaceBack(e.conv.blocks, e.draft.block)) letItSettle(e.draft.room);
  svConvShow(e);
}

function svConvFavicon(e, block) {
  if (!isBrowserTool(block.name)) return "";
  const page = pageOfInput(block.input);
  if (page) e.browserPage = page;
  return faviconOf(page || e.browserPage || "");
}

function svConvTool(e, rawBlock, live) {
  const block = unwrapHiveCall(rawBlock);
  const face = toolFace(block.name);
  const card = {
    key: svConvKey(e), kind: "tool", running: true, keep: false,
    face: face.kind, tool: String(block.name || ""), glyph: face.glyph,
    name: face.label, server: face.server, arg: toolArg(block.name, block.input).slice(0, 300),
    title: toolTitle(block.name, block.input), t0: live ? String(Date.now()) : "", ms: "",
    cmd: /^bash$/i.test(String(block.name || "")) ? String(block.input?.command || "") : "", why: /^bash$/i.test(String(block.name || "")) ? oneLine(block.input?.description || "").slice(0, 200) : "", out: null, exit: null, cut: false,
    use: String(block.id || ""), whole: true, loading: false, loadError: "",
    at: String(svConvNow(e)), done: "",
    shot: shotOfInput(block.input) || "", link: null, took: "", stat: "", failed: "", body: "", diff: null, shots: [],
    edit: editOf(block.name, block.input),
    args: toolArgs(face.kind, block.input, face.server, face.label), json: "", web: null,
    hive: hiveCallOf(face.server, face.label, block.input),
    favicon: svConvFavicon(e, block)
  };
  card.diff = card.edit?.lines || null;
  if (AGENT_TOOL.test(card.tool)) {
    const input = block.input && typeof block.input === "object" ? block.input : {};
    card.keep = true;
    card.subagent = { id: card.use, title: oneLine(input.description || "") || String(input.subagent_type || "subagent"), state: "running", detail: "", t0: subagentRun(e, card.use)?.t0 || svConvNow(e), t1: 0 };
  }
  const pr = prToolSummary(block.name, block.input, { state: "running" }, phrase);
  if (pr) Object.assign(card, { glyph: "i-pr", name: pr.label, arg: pr.repository, prInput: block.input });
  e.skillCard = SKILL_TOOL.test(String(block.name || "")) ? card : null;
  e.tools.set(block.id, card);
  svConvPush(e, card);
  if (live && AGENT_TOOL.test(String(block.name || ""))) svSubPin(e, block);
  return card;
}

function svConvDiff(text) {
  const lines = diffLines(text);
  if (!lines) return null;
  return lines.map((line, at) => ({
    key: at,
    cls: /^(\+\+\+|---)/.test(line) || DIFF_HUNK.test(line) ? "ctx" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "ctx",
    text: line
  }));
}

function svConvToolLink(card, text) {
  if (String(card.tool || "").toLowerCase() !== "artifact") return null;
  const url = artifactLink(text);
  return url ? { url, label: phrase("open ↗") } : null;
}

function svConvToolLanded(e, block, live) {
  if (block.is_error) svConvPersonMissed(e, block.tool_use_id, resultText(block.content));
  const card = e.tools.get(block.tool_use_id);
  if (!card) return;
  if (card.kind !== "tool") return svArtLanded(e, card, block, live);
  card.running = false;
  card.done = String(svConvNow(e));
  card.stat = block.is_error ? "bad" : "ok";
  card.failed = block.is_error ? phrase("failed") : "";
  if (card.hive?.kind === "spawn" && !block.is_error) card.hive.made = chatsOpenedIn(resultText(block.content), card.hive.made);
  if (card.t0) {
    const spent = Date.now() - Number(card.t0);
    card.ms = String(spent);
    card.took = spent >= TOOK_SHOWN_FROM_MS ? tookLabel(spent) : "";
  }
  const text = resultText(block.content);
  const shown = trimBody(text);
  card.body = shown;
  const pr = prToolSummary(card.tool, card.prInput, { state: block.is_error ? "failed" : "done", output: text }, phrase);
  if (pr) Object.assign(card, { name: pr.label, arg: pr.repository || card.arg });
  if (card.cmd) {
    const ran = commandResult(text, !!block.is_error);
    card.cut = ran.out.length > OUT_CAP;
    card.out = card.cut ? ran.out.slice(-OUT_CAP) : ran.out;
    card.exit = ran.exit;
    card.whole = !/^\s*<persisted-output>/.test(ran.out);
  }
  if (e.subs?.has(block.tool_use_id)) {
    if (!block.is_error && ASYNC_LAUNCH.test(text.trim())) svSubAsync(e, block.tool_use_id);
    else svSubUnpin(e, block.tool_use_id);
  }
  card.edit = editLanded(card.edit, { failed: !!block.is_error, text });
  card.diff = svConvDiff(shown) || card.edit?.lines || null;
  card.link = svConvToolLink(card, text);
  card.web = /^websearch$/i.test(card.tool) && !block.is_error ? webResults(text) : null;
  card.json = card.web || card.cmd ? "" : prettyJson(text);
  if (!block.is_error) {
    const shots = shotsOfTool(card.shot || "", shown, block.content);
    card.body = withoutImageNotes(shown, shots, block.content);
    svConvShots(e, card, shots);
  }
  svConvShowAt(e, card);
}

async function svConvWholeOutput(e, key) {
  const card = e.conv.blocks.find((one) => one.key === key);
  if (!card?.use || card.whole || card.loading) return;
  card.loading = true;
  card.loadError = "";
  svConvShow(e);
  let said = null;
  try {
    said = await (await fetch(`/api/seat/tool-output?name=${encodeURIComponent(e.name)}&where=${e.where}&id=${encodeURIComponent(card.use)}`)).json();
  } catch (wrong) {
    said = { error: String(wrong?.message || wrong) };
  }
  card.loading = false;
  if (said?.ok && typeof said.output === "string") {
    card.out = said.output;
    card.cut = !!said.cut;
    card.whole = true;
  } else card.loadError = said?.error || phrase("the server did not answer for this seat");
  svConvShow(e);
}

function svConvShotOf(e, shown) {
  for (const block of e.conv.blocks) {
    const found = (block.shots || []).find((one) => one.key === shown.key);
    if (found) return found;
  }
  return null;
}

function svConvShots(e, card, paths) {
  card.shots = [];
  if (!paths.length) return;
  if (card.kind === "tool") card.keep = true;
  for (const path of paths) {
    const short = path.split("/").pop();
    card.shots.push({
      key: `${card.key}:${path}`,
      path,
      src: `/api/image?path=${encodeURIComponent(path)}&where=${e.where}&name=${encodeURIComponent(e.name)}`,
      alt: short,
      title: phrase("{short} — click to see it big", { short })
    });
  }
  svConvShowAt(e, card);
}

function svConvRunOff(e, card) {
  if (!card) return;
  if (!card.kind) {
    card.classList.remove("running");
    return svConvRunOff(e, card.step);
  }
  card.running = false;
  svConvShowAt(e, card);
}

function svConvBubbleOfCid(e, cid) {
  return cid ? e.conv.blocks.findLast((one) => one.kind === "bubble" && one.dataset?.cid === cid) || null : null;
}

function svConvSending(e, cid, sending, uuid = "") {
  const block = svConvBubbleOfCid(e, cid);
  if (!block) return null;
  if (sending) block.sending = sending;
  else delete block.sending;
  if (uuid) block.dataset = { ...block.dataset, uuid };
  svConvShowAt(e, block);
  return block;
}

function svConvUnsteer(e, cid) {
  const had = e.conv.steers.delete(cid);
  e.conv.autoSteers?.delete(cid);
  if (!had) return;
  e.conv.unreadSteers.delete(cid);
  svConvShow(e);
}

function svConvUnsay(e, cid) {
  const at = e.conv.blocks.findIndex((one) => one.kind === "bubble" && one.dataset?.cid === cid);
  if (at < 0) return;
  e.conv.blocks.splice(at, 1);
  svConvShow(e);
}

function svConvSubPin(e, block) {
  const t0 = e.at || Date.now();
  if (Date.now() - t0 > SUB_STALE) return null;
  const inp = block.input && typeof block.input === "object" ? block.input : {};
  const item = {
    key: `${e.tag}:sub:${block.id}`, dataset: { t0: String(t0), bg: "", task: "" },
    name: String(inp.subagent_type || "subagent"),
    arg: oneLine(inp.description || inp.prompt || "").slice(0, 300),
    body: trimBody(String(inp.prompt || "").trim()), steps: [], step: 0, stepAt: 0
  };
  e.subs.set(block.id, item);
  e.conv.subs.push(item);
  paintSubs(e);
  return item;
}

function svConvSubStep(e, id, kind, glyph, text, key) {
  const item = e.subs?.get(id);
  if (!item) return null;
  const step = {
    key: `${item.key}:${++item.step}`, face: kind, glyph, of: key ? String(key) : "",
    text: oneLine(text).slice(0, 300) || "…", now: true, open: false, bad: false, landed: false, hint: ""
  };
  item.steps.push(step);
  item.stepAt = e.at || Date.now();
  while (item.steps.length > SUB_LOG_MAX) item.steps.shift();
  for (const past of item.steps) past.now = past === step;
  svConvShowSubs(e);
  return step;
}

function svConvSubOpen(e, step, title) {
  step.open = true;
  step.hint = title;
  svConvShowSubs(e);
  return step;
}

function svConvSubLanded(e, id, toolUseId, bad) {
  const item = e.subs?.get(id);
  if (!item || !toolUseId) return;
  for (const step of item.steps) {
    if (step.of !== String(toolUseId)) continue;
    step.open = false;
    step.bad = !!bad;
    step.landed = true;
  }
  svConvShowSubs(e);
}

function svConvSubUnpin(e, id) {
  const item = e.subs?.get(id);
  if (!item) return;
  e.subs.delete(id);
  const at = e.conv.subs.indexOf(item);
  if (at >= 0) e.conv.subs.splice(at, 1);
  paintSubs(e);
}

function svConvSubs(e) {
  svConvShowSubs(e);
}

function svConvActions(e) {
  return {
    wire: (root) => {
      wireMdShots(e, root);
      pillBareLinks(root);
      wireLinks(e.name, root);
      wireChips(root);
      wireMedia(e, root);
      enrichMarkdown(root, { seat: e });
      markFileDrags(e, root);
    },
    shot: (path, from) => openShotFrom(from, path, e.where, e.name),
    subagent: (id, ev) => document.dispatchEvent(new CustomEvent("hive:open-subagent", { detail: { name: e.name, id, wide: !!(ev && (ev.metaKey || ev.ctrlKey)) } })),
    shotSeen: (img) => {
      const card = img.closest(".sv-tool");
      const body = card?.querySelector(".tbody");
      if (body && IMAGE_NOTE_ONLY.test(body.textContent)) body.textContent = "";
      if (card) card.open = true;
    },
    shotGone: (img) => {
      const strip = img.closest(".mshots, .tshots") || img.parentElement;
      const item = img.closest(".mshot") || img;
      item.remove();
      if (strip && !strip.querySelector("img")) strip.remove();
    },
    openKept: (shot) => {
      const link = /^hive:\/\/shelf\/([a-z0-9][a-z0-9-]{0,59})(?:\?tab=([a-z]+))?/i.exec(String(shot.kept || ""));
      if (link) window.hiveOpenPage?.({ slug: link[1], tab: link[2] || "prints", version: 0, at: "", from: e.name });
    },
    keepAsk: (shown) => {
      const shot = svConvShotOf(e, shown);
      if (!shot) return;
      shot.keeping = shot.keeping === "ask" ? "" : "ask";
      svConvShow(e);
    },
    keepPrint: async (shown, caption, after = "last") => {
      const shot = svConvShotOf(e, shown);
      if (!shot) return { error: "that picture is no longer in the chat" };
      shot.keeping = "busy";
      shot.keepError = "";
      svConvShow(e);
      const kept = await keepPrintOnPage(e, shot, caption, { after }).catch((err) => ({ error: String(err.message || err) }));
      shot.keeping = kept.error ? "ask" : "";
      shot.keepError = kept.error || "";
      if (!kept.error) shot.kept = kept.link || "";
      svConvShow(e);
      return kept;
    },
    art: (row) => openArtifact(e, row),
    memory: (id) => openMemoryAt(id),
    memoryScope: (shown, item, scope) => memoryTurnScope(e, shown, item, scope),
    memoryDrop: (shown, item) => memoryTurnDrop(e, shown, item),
    memoryUndo: (shown, item) => memoryTurnUndo(e, shown, item),
    memoryTeam: (file) => openTeamMemoryAt(file),
    memorySend: (shown, item) => memoryTurnSend(e, shown, item),
    memoryForce: (shown, item) => memoryTurnSend(e, shown, item, true),
    editCancel: (shown) => leaveEdit(e, e.conv.blocks.find((one) => one.key === shown.key)),
    editSave: (shown, text, revert) => saveEdit(e, e.conv.blocks.find((one) => one.key === shown.key), text, revert),
    seat: (name) => { if (focusSeat(name)) render(); },
    openSeat: (name) => goTo(name),
    openLink: (href, ev) => openLink(e.name, href, ev),
    toggle: (set, key) => svConvToggle(e, set, key),
    files: (hit) => (timelineHook?.files ? timelineHook.files(e, hit) : timelineBase?.files?.(e, hit)),
    output: (block) => svConvWholeOutput(e, block.key),
    status: (act) => (String(act).startsWith("bg-") ? backgroundWorkAct(e, act) : timelineHook?.status?.(e, act) ?? marksStatusAct(e.name, act)),
    quote: (card) => jumpToQuote(e, card),
    goOn: () => e.type?.(phrase("Go on from where you stopped"))
  };
}

function svConvMount(e) {
  if (e.convView || e.lastSeq) return;
  e.conv = svConvSeed();
  e.convView = convSolid.mountConversation(e.scroll, svConvActions(e));
  e.scroll.addEventListener("beforematch", (ev) => {
    const fold = ev.target.closest?.("[data-fold]")?.dataset.fold;
    if (!fold || svConvUi(e).unfolded.has(fold)) return;
    svConvUi(e).unfolded.add(fold);
    svConvShowNow(e);
  });
}

solidMounts.push((hive) => { convSolid = hive; });

export { switchSays, convSolid, FOLLOW_SLACK, SV_CONV_QUIET, svConvActions, svConvAppend, svConvAppendAfter, svConvAsCard, svConvAside, svConvTold, svConvWriting, svConvBeforeCompact, svConvBroke, svConvBubbleOf, svConvBubbleOfCid, svConvCards, svConvCutKey, svConvDiff, svConvDispatched, svConvDraftDrop, svConvDraftPaint, svConvEdit, svConvEditing, svConvElements, svConvEndPill, svConvFlush, svConvFlushAll, svConvHasBar, svConvKey, svConvLetGo, svConvLine, svConvLook, svConvMended, svConvMentions, svConvMount, svConvNear, svConvNote, svConvPeer, svConvToPerson, svConvPrepend, svConvPush, svConvRecovered, svConvRestore, svConvRetry, svConvRewind, svConvRowEls, svConvRunOff, svConvSaid, svConvSaidAs, svConvSay, svConvSayKind, svConvScrolled, svConvSeed, svConvSending, svConvSettle, svConvShots, svConvShow, svConvShowAt, svConvShown, svConvShownAt, svConvShowNow, svConvShowSubs, svConvShowTail, svConvStamp, svConvSteer, svConvStick, svConvStopped, svConvStream, svConvSubLanded, svConvSubOpen, svConvSubPin, svConvSubs, svConvSubStep, svConvSubUnpin, svConvSwitch, svConvTakenBack, svConvTally, svConvThink, svConvThinking, svConvThumb, svConvTimeline, svConvTimelineOn, svConvToggle, svConvTool, svConvToolLanded, svConvToolLink, svConvTurnEnded, svConvTurnsBehind, svConvTurnStart, svConvTurnStarts, svConvUi, svConvUnsay, svConvUnsteer, svConvWatch, workedFor, svConvTimelineBase, svConvResay, svConvSteerSaw };
