import { esc, phrase, renderMarkdown, st } from "./core.js";
import { ago } from "./pod.js";
import { applyPrView, commits, deleteBranch, diffs, hidePr, loadNewCommits, mergePr, mergeState, openPrs, prFilterSay, pullCommits, pullDiff, pullPrs, pullTalk, talks } from "./thread.js";
import { closePrViews, prViewsTriggerHtml, togglePrViews } from "./pr-views.js";
import { MERGE_ARMED_LONG, MERGE_BUSY, mergeTrouble, merging, prsOfChat } from "./seat-menu.js";
import { firstToRead, flipSeen, lastSeenOf, seenOf, seenTally, stepThrough, wasSeen } from "./seen-files.js";
import { toClipboard } from "./terminal-history.js";
import { forgetThreads, openThreads, openThreadsText, placed, pullThreads, pullViewed, reviews, threadHtml, threadsAct, threadsOf, threadsTyped } from "./pr-threads.js";
import { clearDrafts, draftsAct, draftsHtmlAt, draftsOf, draftsTyped, reviewComments } from "./pr-drafts.js";
import { sendToSeat } from "./seat-layout.js";
import { actionsAct, actionsTrouble, actionsTyped, addButton, closeHtml, editHtml, forgetActions, menuItemsHtml, pickerHtml, pullBehind } from "./pr-actions.js";
import { MOVED_BEFORE_MERGE, MOVED_BEFORE_REVIEW, STILL_ON, headMoved, headOf, holdHead, releaseHead, shortHead } from "./seen-head.js";

const TABS = [
  { id: "summary", label: "Summary" },
  { id: "timeline", label: "Timeline" },
  { id: "code", label: "Code" }
];

const STATE_SAID = { open: "Opened", draft: "Draft", merged: "Merged", closed: "Closed" };

const VERDICT_SAID = { approved: "approved", changes: "requested changes", commented: "reviewed" };

const side = {
  key: "", tab: "summary", fold: { description: true, checks: false, comments: true },
  newest: true, opened: new Map(), composing: false, draft: "", sending: false, trouble: "", menu: false, mergeMenu: false
};

const prOf = (key) => (st.prs || []).find((p) => p.key === key) || null;

const prSideKey = () => side.key;

function openPrSide(key, keepTab = false) {
  if (side.key !== key) forgetActions();
  if (side.key !== key) Object.assign(side, { key, tab: keepTab ? side.tab : "summary", composing: false, draft: "", trouble: "", menu: false, mergeMenu: false });
  return side;
}

function closePrSide() {
  closePrViews(false);
  releaseHead("side");
  side.key = "";
  side.menu = false;
  side.mergeMenu = false;
}

const sidePrViews = (repaint) => ({
  key: "side-pr",
  trigger: () => document.querySelector(".tp-main [data-pr-views]"),
  apply: (view) => {
    applyPrView(view);
    openPrs();
  },
  closed: repaint,
  suggest: () => prFilterSay()
});

function askForTab(p, repaint) {
  if (!p || p.error) return;
  if (!talks.has(p.key)) pullTalk(p.key).then(repaint);
  if (side.tab === "timeline" && !commits.has(p.key)) pullCommits(p.key).then(repaint);
  if (side.tab === "code" && !diffs.has(p.key)) pullDiff(p.key).then(repaint);
  if (side.tab === "code" && !threadsOf(p.key)) pullThreads(p.key, repaint);
  if (side.tab === "code") pullViewed(p.key, repaint);
}

/* PR text is rendered with html escaped, so the tags bots use become markdown instead of showing as text. */
const GITHUB_HTML = [
  [/<summary>([\s\S]*?)<\/summary>/gi, "\n**$1**\n"],
  [/<br\s*\/?>/gi, "\n"],
  [/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)"],
  [/<img\s[^>]*>/gi, ""],
  [/<\/?(details|sub|sup|p|div|span|picture|source|b|strong|em|i|code|kbd|blockquote|h\d)(\s[^>]*)?>/gi, ""]
];

const tamed = (text) => GITHUB_HTML.reduce((said, [tag, as]) => said.replace(tag, as), String(text || ""));

const markdown = (text) => renderMarkdown(tamed(text));

const avatar = (who) => (who ? `<img class="tp-av" src="https://github.com/${encodeURIComponent(who)}.png?size=40" alt="" loading="lazy">` : "");

const when = (iso) => (iso ? phrase("{when} ago", { when: ago(iso) }) : "");

function checksLine(p, icon) {
  const checks = p.checks || [];
  if (!checks.length) return `<span class="tp-ck">${icon("circleDashed")}<span>${esc(phrase("No checks reported"))}</span></span>`;
  const failed = checks.filter((c) => c.state === "failed").length;
  const running = checks.filter((c) => c.state === "running").length;
  if (failed) return `<span class="tp-ck bad">${icon("circleX")}<span>${esc(phrase("{n} of {total} checks failed", { n: failed, total: checks.length }))}</span></span>`;
  if (running) return `<span class="tp-ck run">${icon("working")}<span>${esc(phrase("{n} of {total} checks running", { n: running, total: checks.length }))}</span></span>`;
  return `<span class="tp-ck ok">${icon("done")}<span>${esc(phrase("All checks passed"))}</span></span>`;
}

function headHtml(p, icon) {
  const [owner, repo] = String(p.repo || "").split("/");
  const state = STATE_SAID[p.state] ? p.state : "open";
  const checkout = `gh pr checkout ${p.number}`;
  const files = Number(p.files) || 0;
  const menu = side.menu ? menuHtml(p) : "";
  return `<div class="tp-strip">
      <span class="tp-tab">${icon("pr")}<span>#${esc(p.number)}</span></span>
      <span class="tp-fill"></span>
      ${prViewsTriggerHtml("tp-views")}
      <button type="button" class="tp-ib" data-act="pr-close" title="${esc(phrase("Close"))}">${icon("x")}</button>
    </div>
    <div class="tp-head">
      <div class="tp-row">
        <a class="tp-repo" href="${esc(p.url)}" target="_blank" rel="noreferrer" title="${esc(phrase("open on GitHub"))}">${esc(owner)}/${esc(repo)} <span class="tp-num">#${esc(p.number)}</span>${icon("external")}</a>
        <span class="tp-fill"></span>
        <span class="tp-badge s-${state}">${icon(state === "merged" ? "merge" : "pr")}<span>${esc(phrase(STATE_SAID[state]))}</span></span>
        <span class="tp-more"><button type="button" class="tp-ib" data-act="pr-menu" title="${esc(phrase("More"))}">${icon("more")}</button>${menu}</span>
      </div>
      <h1 class="tp-title" title="${esc(p.title || "")}">${esc(p.title || p.key)}</h1>
      <div class="tp-meta">${avatar(p.author)}<span class="tp-who">${esc(p.author || "")}</span><span class="tp-dot">·</span><span>${esc(p.updatedAt ? phrase("updated {when}", { when: when(p.updatedAt) }) : "")}</span>
        <button type="button" class="tp-code" data-act="pr-copy" data-copy="${esc(checkout)}" title="${esc(phrase("Copy checkout command"))}">${esc(checkout)}</button></div>
      <div class="tp-branch"><span class="tp-refs"><code title="${esc(p.base || "")}">${esc(p.base || "")}</code>${icon("arrowLeft")}<code title="${esc(p.branch || "")}">${esc(p.branch || "")}</code></span>
        <span class="tp-stat">${icon("diff")}<span>${esc(phrase(files === 1 ? "1 file" : "{n} files", { n: files }))}</span><span class="add">+${Number(p.added) || 0}</span><span class="del">−${Number(p.removed) || 0}</span></span></div>
    </div>
    <nav class="tp-tabs"><span class="tp-seg">${TABS.map((t) => `<button type="button" class="${t.id === side.tab ? "on" : ""}" data-act="pr-tab" data-tab="${t.id}">${esc(phrase(t.label))}</button>`).join("")}</span>${checksLine(p, icon)}</nav>`;
}

function menuHtml(p) {
  const item = (act, label) => `<button type="button" data-act="${act}">${esc(phrase(label))}</button>`;
  const actions = menuItemsHtml(p, item);
  return `<div class="tp-menu">
      ${actions}${actions ? '<span class="tp-msep" role="separator"></span>' : ""}
      ${p.branchLeft ? item("pr-branch", "delete branch") : ""}
      ${item("pr-github", "open on GitHub")}
      ${item("pr-forget", "take off the list")}
    </div>`;
}

function reviewersOf(p) {
  const talk = talks.get(p.key) || [];
  const seen = new Map();
  for (const t of talk) if (t.kind === "review" && t.who !== p.author) seen.set(t.who, t.verdict || "");
  for (const who of p.reviewers || []) if (!seen.has(who)) seen.set(who, "");
  return [...seen];
}

function fieldRow(icon, glyph, label, value) {
  return `<div class="tp-field">${icon(glyph)}<span class="tp-fl">${esc(phrase(label))}</span><span class="tp-fv">${value}</span></div>`;
}

function foldHead(icon, id, label, extra = "") {
  return `<button type="button" class="tp-fold${side.fold[id] ? " open" : ""}" data-act="pr-fold" data-fold="${id}"><span>${label}</span>${icon(side.fold[id] ? "down" : "chevron")}</button>${extra}`;
}

function commentHtml(t, icon) {
  const verdict = t.kind === "review" ? `<span class="tp-verdict v-${esc(t.verdict || "")}">${esc(phrase(VERDICT_SAID[t.verdict] || t.verdict || "reviewed"))}</span>` : "";
  const at = t.kind === "inline" && t.path ? `<div class="tp-at">${icon("file")}<span>${esc(t.path)}${t.line ? `:${t.line}` : ""}</span></div>` : "";
  return `<article class="tp-cmt">
      <header>${avatar(t.who)}<b>${esc(t.who)}</b>${verdict}<span class="tp-when">${esc(when(t.when))}</span></header>
      ${at}${t.body ? `<div class="tp-md md">${markdown(t.body)}</div>` : ""}
    </article>`;
}

function summaryHtml(p, icon) {
  const reviewers = reviewersOf(p);
  const labels = p.labels || [];
  const none = `<span class="tp-none">${esc(phrase("None"))}</span>`;
  const people = reviewers.length
    ? reviewers.map(([who, verdict]) => `<span class="tp-person${verdict ? ` v-${esc(verdict)}` : ""}" title="${esc(verdict ? phrase(VERDICT_SAID[verdict] || verdict) : phrase("review requested"))}">${avatar(who)}${esc(who)}</span>`).join("")
    : none;
  const tags = labels.length
    ? labels.map((l) => `<span class="tp-label" style="--lc:#${esc(String(l.color || "888").replace(/[^0-9a-f]/gi, ""))}">${esc(l.name)}</span>`).join("")
    : none;
  const description = side.fold.description
    ? `<div class="tp-md md">${p.body ? markdown(p.body) : `<span class="tp-none">${esc(phrase("PR with no description"))}</span>`}</div>`
    : "";
  const checks = side.fold.checks
    ? `<ul class="tp-checks">${(p.checks || []).map((c) => `<li class="c-${esc(c.state)}">${icon(c.state === "passed" ? "done" : c.state === "failed" ? "circleX" : c.state === "running" ? "working" : "circleDashed")}<a href="${esc(c.url || p.url)}" target="_blank" rel="noreferrer">${esc(c.name)}</a>${c.workflow ? `<span class="tp-when">${esc(c.workflow)}</span>` : ""}</li>`).join("") || `<li class="tp-none">${esc(phrase("No checks reported"))}</li>`}</ul>`
    : "";
  const talk = talks.get(p.key);
  const said = (talk || []).filter((t) => t.kind !== "inline" && (t.body || t.kind === "review"));
  const order = side.newest ? said.slice().reverse() : said;
  const comments = !side.fold.comments ? ""
    : !talk ? `<p class="tp-none">${esc(phrase("reading the conversation…"))}</p>`
    : order.length ? order.map((t) => commentHtml(t, icon)).join("")
    : `<p class="tp-none">${esc(phrase("No comments yet."))}</p>`;
  const sort = `<button type="button" class="tp-sort" data-act="pr-sort">${icon("sort")}<span>${esc(phrase(side.newest ? "Newest first" : "Oldest first"))}</span></button>`;
  const open = p.state === "open" || p.state === "draft";
  const trouble = actionsTrouble();
  return `${editHtml(p)}${closeHtml(p)}${trouble ? `<p class="tp-trouble">${esc(trouble)}</p>` : ""}<div class="tp-fields">
      ${fieldRow(icon, "users", "Reviewers", `${people}${open ? addButton("reviewers", "Ask someone to review") : ""}${pickerHtml(p, "reviewers", new Set(p.reviewers || []))}`)}
      ${fieldRow(icon, "tag", "Labels", `${tags}${open ? addButton("labels", "Add or remove labels") : ""}${pickerHtml(p, "labels", new Set((p.labels || []).map((one) => one.name)))}`)}
    </div>
    <section class="tp-sec">${foldHead(icon, "description", esc(phrase("Description")))}${description}</section>
    <section class="tp-sec">${foldHead(icon, "checks", esc(phrase("Checks")))}${checks}</section>
    <section class="tp-sec">${foldHead(icon, "comments", esc(phrase("Comments ({n})", { n: talk ? said.length : 0 })), sort)}${comments}</section>`;
}

function timelineHtml(p, icon) {
  const talk = talks.get(p.key);
  const list = commits.get(p.key);
  if (!talk || !list) return `<p class="tp-none tp-pad">${esc(phrase("reading the timeline…"))}</p>`;
  const events = [
    ...list.map((c) => ({ when: c.when, html: `<div class="tp-ev">${icon("commit")}<div class="tp-evb"><span class="tp-evl"><b>${esc(c.who)}</b> ${esc(phrase("committed"))} <a class="tp-sha" href="${esc(`https://github.com/${p.repo}/commit/${c.sha}`)}" target="_blank" rel="noreferrer">${esc(c.sha)}</a><span class="tp-when">${esc(when(c.when))}</span></span><span class="tp-evt">${esc(c.title)}</span></div></div>` })),
    ...talk.map((t) => ({ when: t.when, html: `<div class="tp-ev">${icon(t.kind === "review" ? "eye" : "message")}<div class="tp-evb">${commentHtml(t, icon)}</div></div>` }))
  ].sort((a, b) => Date.parse(a.when || 0) - Date.parse(b.when || 0));
  if (!events.length) return `<p class="tp-none tp-pad">${esc(phrase("Nothing happened on this PR yet."))}</p>`;
  return `<div class="tp-timeline">${events.map((e) => e.html).join("")}</div>`;
}

function fileRows(f, p = null, icon = null) {
  if (f.binary) return `<div class="tp-gap">${esc(phrase(f.picture ? "image" : "binary file"))}</div>`;
  const spots = p && icon ? placed(p.key, f.path, f.lines) : null;
  const me = p ? reviews.get(p.key)?.me || "" : "";
  const talk = (list, extra = "") => (list.length || extra ? `<div class="tp-threads">${list.map((one) => threadHtml(one, icon, p.url)).join("")}${extra}</div>` : "");
  const tip = esc(phrase("Comment on this line in your review"));
  const number = (n, sideName) => (spots && n ? `<i class="tp-lnum" data-act="pr-draft-line" data-path="${esc(f.path)}" data-side="${sideName}" data-line="${n}" title="${tip}">${n}</i>` : `<i>${n ?? ""}</i>`);
  return (spots ? talk(spots.loose) : "") + (f.lines || []).map((l) => {
    if (l.t === "gap") return `<div class="tp-gap">${esc(l.n > 0 ? phrase(l.n > 1 ? "⋯ {n} lines unchanged" : "⋯ {n} line unchanged", { n: l.n }) : "⋯")}</div>`;
    if (l.t === "note") return `<div class="tp-gap">${esc(phrase("no newline at end of file"))}</div>`;
    const drafted = spots ? `${l.a ? draftsHtmlAt(p.key, f.path, "LEFT", l.a, me) : ""}${l.d ? draftsHtmlAt(p.key, f.path, "RIGHT", l.d, me) : ""}` : "";
    return `<div class="tp-ln ${esc(l.t)}">${number(l.a, "LEFT")}${number(l.d, "RIGHT")}<span>${l.h || "&nbsp;"}</span></div>${spots ? talk(spots.at(l), drafted) : ""}`;
  }).join("") + (f.truncated ? `<div class="tp-gap">${esc(phrase("⋯ {truncated} more lines in this file: open it on GitHub", { truncated: f.truncated }))}</div>` : "");
}

function openFileOf(p, files) {
  const kept = side.opened.get(p.key);
  if (kept && files.some((f) => f.path === kept)) return kept;
  const first = (firstToRead(p.key, files) || files[0]).path;
  side.opened.set(p.key, first);
  return first;
}

const baseName = (path) => String(path).split("/").pop();

function shortNames(files) {
  const count = new Map();
  for (const f of files) count.set(baseName(f.path), (count.get(baseName(f.path)) || 0) + 1);
  return new Map(files.map((f) => [f.path, count.get(baseName(f.path)) > 1 ? f.path.split("/").slice(-2).join("/") : baseName(f.path)]));
}

function weightHtml(f) {
  if (f.binary) return esc(phrase(f.picture ? "image" : "binary file"));
  const added = Number(f.added) || 0;
  const removed = Number(f.removed) || 0;
  return [added || !removed ? `<span class="add">+${added}</span>` : "", removed ? `<span class="del">−${removed}</span>` : ""].filter(Boolean).join(" ");
}

function queueRowHtml(p, f, here, name, icon) {
  const looked = wasSeen(p.key, f.path);
  const look = `${here ? " here" : ""}${looked ? " seen" : ""}${f.noise ? " noise" : ""}`;
  const talking = openThreads(p.key).filter((one) => one.path === f.path).length;
  const talk = talking ? `<span class="tp-qt" title="${esc(phrase(talking === 1 ? "1 open conversation" : "{n} open conversations", { n: talking }))}">${icon("message")}${talking}</span>` : "";
  return `<button type="button" class="tp-qi${look}" data-act="pr-pick" data-path="${esc(f.path)}" tabindex="${here ? 0 : -1}" aria-current="${here}" title="${esc(f.path)}"><span class="tp-mk">${looked ? icon("check") : ""}</span><span class="tp-qn">${esc(name)}</span>${talk}<span class="tp-qw">${weightHtml(f)}</span></button>`;
}

function openFileHtml(p, f, icon) {
  const looked = wasSeen(p.key, f.path);
  const cut = f.path.lastIndexOf("/");
  const path = `<span class="tp-ofdir">${esc(f.path.slice(0, cut + 1))}</span>${esc(f.path.slice(cut + 1))}`;
  const button = looked
    ? `<button type="button" class="tp-mb quiet tp-seen" data-act="pr-seen">${icon("undo")}${esc(phrase("Unmark"))}<kbd class="tp-kbd">V</kbd></button>`
    : `<button type="button" class="tp-mb go tp-seen" data-act="pr-seen">${icon("check")}${esc(phrase("Seen, next"))}<kbd class="tp-kbd">V</kbd></button>`;
  return `<div class="tp-of">
      <div class="tp-ofhead"><span class="tp-ofpath" title="${esc(f.path)}">${path}</span><span class="tp-qw">${weightHtml(f)}</span>${button}</div>
      <div class="tp-diff" data-keep-scroll="${esc(`file ${p.key} ${f.path}`)}"><div class="tp-rows">${fileRows(f, p, icon)}</div></div>
    </div>`;
}

function sendThreadsHtml(p, icon) {
  const open = openThreads(p.key).length;
  if (!open) return "";
  const said = side.threadsSent === p.key ? phrase("Sent to the chat") : phrase(open === 1 ? "Send 1 open conversation to the chat" : "Send {n} open conversations to the chat", { n: open });
  return `<button type="button" class="tp-mb quiet tp-sendthreads" data-act="pr-send-threads"${side.chat ? "" : " disabled"}>${icon("message")}<span>${esc(said)}</span></button>`;
}

function sendThreads(p) {
  const seat = (st.data?.sessions || []).find((one) => one.name === side.chat);
  if (!seat || !openThreads(p.key).length) return;
  const text = openThreadsText(p);
  if (sendToSeat(seat, text)) side.threadsSent = p.key;
  else toClipboard(text);
}

function codeHtml(p, icon) {
  const files = diffs.get(p.key);
  if (!files) return `<p class="tp-none tp-pad">${esc(phrase("reading the diff…"))}</p>`;
  if (!files.length) return `<p class="tp-none tp-pad">${esc(phrase("This PR has no diff to show."))}</p>`;
  const here = openFileOf(p, files);
  const names = shortNames(files);
  const tally = seenTally(p.key, files);
  const done = Math.round((tally / files.length) * 100);
  return `<div class="tp-review">
      <div class="tp-queue" data-keep-scroll="${esc(`queue ${p.key}`)}" aria-label="${esc(phrase("Files"))}">
        <div class="tp-qhead"><span>${esc(phrase("{n} of {total} seen", { n: tally, total: files.length }))}</span><span class="tp-qbar"><i style="width:${done}%"></i></span>${sendThreadsHtml(p, icon)}</div>
        ${files.map((f) => queueRowHtml(p, f, f.path === here, names.get(f.path), icon)).join("")}
      </div>
      ${openFileHtml(p, files.find((f) => f.path === here), icon)}
    </div>`;
}

function seenSoFar(p) {
  const files = diffs.get(p.key);
  if (files) return { seen: seenTally(p.key, files), total: files.length };
  const total = Number(p.files) || 0;
  return { seen: Math.min(seenOf(p.key).length, total), total };
}

const PR_GLYPH = { merged: "merge", closed: "prClosed", draft: "prDraft" };

function prsOfThisChat(chat, p) {
  const list = chat ? prsOfChat(chat) : [];
  return list.some((one) => one.key === p.key) ? list : [p, ...list];
}

function switchHtml(chat, p, icon) {
  const list = prsOfThisChat(chat, p);
  if (list.length < 2) return "";
  return `<nav class="tp-prs" aria-label="${esc(phrase("PRs of this chat"))}">${list.map((one) => {
    const { seen, total } = seenSoFar(one);
    const done = total > 0 && seen >= total;
    const repo = String(one.repo || "").split("/").pop();
    const on = one.key === p.key;
    return `<button type="button" class="tp-prc${on ? " on" : ""}${done ? " done" : ""} s-${esc(one.state || "open")}" data-act="pr-switch" data-pr="${esc(one.key)}" aria-current="${on}" title="${esc(`${one.repo}#${one.number} · ${one.title || ""}`)}">${icon(PR_GLYPH[one.state] || "pr")}<span class="tp-prr">${esc(repo)}</span><span>#${esc(one.number)}</span>${total ? `<span class="tp-prn" title="${esc(phrase("{n} of {total} seen", { n: seen, total }))}">${done ? icon("check") : ""}${seen}/${total}</span>` : ""}</button>`;
  }).join("")}</nav>`;
}

function markOpen(p) {
  const files = diffs.get(p.key);
  if (!files?.length) return false;
  if (flipSeen(p.key, openFileOf(p, files))) {
    const next = firstToRead(p.key, files);
    if (next) side.opened.set(p.key, next.path);
  }
  return true;
}

function unmarkLast(p) {
  const files = diffs.get(p.key);
  const path = files ? lastSeenOf(p.key, files) : "";
  if (!path) return false;
  side.opened.set(p.key, path);
  flipSeen(p.key, path);
  return true;
}

function stepOpen(p, step) {
  const files = diffs.get(p.key);
  if (!files?.length) return false;
  side.opened.set(p.key, stepThrough(files, openFileOf(p, files), step));
  return true;
}

function neighbourPr(chat, step) {
  const p = prOf(side.key);
  if (!p) return "";
  const list = prsOfThisChat(chat, p);
  if (list.length < 2) return "";
  const at = list.findIndex((one) => one.key === p.key);
  return list[(at + step + list.length) % list.length].key;
}

function prSideKeys(event, chat, switchTo, repaint) {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  const p = prOf(side.key);
  if (!p || p.error) return false;
  if (event.code === "BracketLeft" || event.code === "BracketRight") {
    const key = neighbourPr(chat, event.code === "BracketLeft" ? -1 : 1);
    if (key) switchTo(key);
    return true;
  }
  if (side.tab !== "code") return false;
  let moved = false;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") moved = stepOpen(p, event.key === "ArrowDown" ? 1 : -1);
  else if (event.code === "KeyV") moved = event.shiftKey ? unmarkLast(p) : markOpen(p);
  else return false;
  if (moved) repaint();
  return true;
}

function mergeActionsHtml(p, icon) {
  const busy = merging.get(p.key);
  if (busy) return `<button type="button" class="tp-mb" disabled aria-busy="true">${icon("working", "tp-spin")}${esc(phrase(MERGE_BUSY[busy].says))}</button>`;
  const m = mergeState(p);
  if (!m || m.locked) return "";
  if (m.armed) return m.force ? `<button type="button" class="tp-mb warn" data-act="pr-force">${esc(phrase("force merge"))}</button>` : "";
  const look = m.ready ? " go" : m.confirm ? " bad" : "";
  const merge = `<button type="button" class="tp-mb${look}" data-act="pr-merge">${icon("merge")}${esc(m.label)}</button>`;
  if (!m.force) return merge;
  const more = `<button type="button" class="tp-mb more" data-act="pr-merge-more" aria-haspopup="menu" aria-expanded="${side.mergeMenu}" aria-label="${esc(phrase("more ways to merge"))}">${icon("down")}</button>`;
  const menu = side.mergeMenu ? `<div class="tp-menu up" role="menu"><button type="button" role="menuitem" data-act="pr-force">${esc(phrase("force merge"))}</button></div>` : "";
  return `<span class="tp-split">${merge}${more}${menu}</span>`;
}

function barStateHtml(p, icon) {
  const say = (look, glyph, html) => `<span class="tp-say ${look}">${icon(glyph)}<span>${html}</span></span>`;
  const trouble = mergeTrouble.get(p.key);
  if (trouble) return say("bad", "circleX", esc(trouble));
  if (p.state === "merged") return say("merged", "merge", `${esc(phrase("merged into"))} <code>${esc(p.base || "main")}</code>`);
  if (merging.has(p.key)) return "";
  const m = mergeState(p);
  if (m?.locked) return say("warn", "failed", esc(m.label));
  if (m?.armed) return say("armed", "clock", esc(phrase(MERGE_ARMED_LONG)));
  return "";
}

function movedBarHtml(p, icon) {
  const notice = `<span class="tp-say warn moved" title="${esc(phrase(STILL_ON, { sha: shortHead(p) }))}">${icon("failed")}<span>${esc(phrase(MOVED_BEFORE_MERGE))}</span></span>`;
  const load = `<button type="button" class="tp-mb" data-act="pr-new-commits">${icon("refresh")}${esc(phrase("Load new commits"))}</button>`;
  return `<div class="tp-bar">${notice}<span class="tp-bar-end">${load}</span></div>`;
}

const REVIEW_EVENTS = [["comment", "Comment"], ["approve", "Approve"], ["changes", "Request changes"]];

function sendReviewHtml(p, icon) {
  const count = draftsOf(p.key).length;
  if (!count || (p.state !== "open" && p.state !== "draft")) return "";
  const said = phrase(count === 1 ? "1 draft" : "{n} drafts", { n: count });
  const menu = side.reviewMenu ? `<div class="tp-menu up" role="menu">${REVIEW_EVENTS.map(([event, label]) => `<button type="button" role="menuitem" data-act="pr-review-send" data-event="${event}">${esc(phrase(label))}</button>`).join("")}</div>` : "";
  const busy = side.reviewing ? " disabled" : "";
  return `<span class="tp-split"><button type="button" class="tp-mb" data-act="pr-review-send" data-event="comment"${busy}>${icon("message")}${esc(phrase(side.reviewing ? "Sending…" : "Send review"))}<span class="tp-count">${esc(said)}</span></button><button type="button" class="tp-mb more" data-act="pr-review-menu" aria-haspopup="menu" aria-expanded="${!!side.reviewMenu}" aria-label="${esc(phrase("Choose how the review goes"))}"${busy}>${icon("down")}</button>${menu}</span>`;
}

async function sendReview(p, action, repaint) {
  if (side.reviewing) return;
  side.reviewing = true;
  side.reviewMenu = false;
  side.reviewTrouble = "";
  repaint();
  try {
    const d = await (await fetch("/api/prs/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: p.key, action, text: "", head: headOf(p), comments: reviewComments(p.key) }) })).json();
    if (d.ok) {
      clearDrafts(p.key);
      forgetThreads(p.key);
      talks.delete(p.key);
      pullPrs();
    } else if (d.moved) {
      side.reviewTrouble = phrase(MOVED_BEFORE_REVIEW);
      pullPrs().then(repaint);
    } else side.reviewTrouble = d.error || phrase("GitHub refused the review");
  } catch (err) {
    side.reviewTrouble = String(err?.message || err);
  }
  side.reviewing = false;
  repaint();
}

function barHtml(p, icon) {
  if (headMoved(p) && !merging.has(p.key)) return movedBarHtml(p, icon);
  const comment = `<button type="button" class="tp-mb quiet" data-act="pr-compose" aria-pressed="${side.composing}">${icon("message")}${esc(phrase("Comment"))}</button>`;
  const branch = p.state !== "open" && p.state !== "draft" && p.branchLeft
    ? `<button type="button" class="tp-mb quiet" data-act="pr-branch">${icon("trash")}${esc(phrase("delete branch"))}</button>`
    : "";
  const state = side.reviewTrouble ? `<span class="tp-say bad">${icon("circleX")}<span>${esc(side.reviewTrouble)}</span></span>` : barStateHtml(p, icon);
  const actions = `${sendReviewHtml(p, icon)}${mergeActionsHtml(p, icon)}`;
  const statusFirst = p.state === "merged" || (mergeState(p)?.armed && !merging.has(p.key) && !mergeTrouble.has(p.key));
  const left = statusFirst ? state : comment;
  const right = statusFirst ? `${comment}${actions}${branch}` : `${state}${actions}${branch}`;
  return `<div class="tp-bar">${left}<span class="tp-bar-end">${right}</span></div>`;
}

function composeHtml() {
  if (!side.composing) return "";
  return `<form class="tp-compose" data-act="pr-noop">
      <textarea class="tp-text" rows="3" placeholder="${esc(phrase("what you have to say about this PR"))}"></textarea>
      ${side.trouble ? `<p class="tp-trouble">${esc(side.trouble)}</p>` : ""}
      <div class="tp-crow"><button type="button" class="tp-btn" data-act="pr-compose">${esc(phrase("Cancel"))}</button><button type="button" class="tp-btn primary" data-act="pr-send"${side.sending ? " disabled" : ""}>${esc(phrase(side.sending ? "Sending…" : "Comment"))}</button></div>
    </form>`;
}

/* the comment box is painted apart: the panel repaints often and a rebuilt textarea loses the caret. */
function prSideHtml(icon, repaint, chat = "") {
  side.chat = chat;
  if (!side.key) return { main: "", compose: "", bar: "" };
  const p = prOf(side.key);
  const strip = (label) => `<div class="tp-strip">${label ? `<span class="tp-tab">${icon("pr")}<span>${esc(label)}</span></span>` : ""}<span class="tp-fill"></span><button type="button" class="tp-ib" data-act="pr-close">${icon("x")}</button></div>`;
  if (!p) return { main: `${strip("")}<p class="tp-none tp-pad">${esc(phrase("reading the PR…"))}</p>`, compose: "", bar: "" };
  if (p.error) return { main: `${strip(p.key)}<p class="tp-none tp-pad">${esc(p.error)}</p>`, compose: "", bar: "" };
  holdHead("side", p);
  askForTab(p, repaint);
  const body = side.tab === "timeline" ? timelineHtml(p, icon) : side.tab === "code" ? codeHtml(p, icon) : summaryHtml(p, icon);
  return { main: `${switchHtml(chat, p, icon)}${headHtml(p, icon)}<div class="tp-body">${body}</div>`, compose: composeHtml(), bar: barHtml(p, icon) };
}

const prSideDraft = () => side.draft;

async function sendComment(repaint) {
  const p = prOf(side.key);
  const text = side.draft.trim();
  if (!p || !text || side.sending) return;
  side.sending = true;
  side.trouble = "";
  repaint();
  try {
    const d = await (await fetch("/api/prs/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: p.key, action: "comment", text, head: headOf(p) }) })).json();
    if (d.ok) {
      Object.assign(side, { draft: "", composing: false });
      talks.delete(p.key);
      pullPrs();
    } else if (d.moved) {
      side.trouble = phrase(MOVED_BEFORE_REVIEW);
      pullPrs().then(repaint);
    } else side.trouble = d.error || phrase("GitHub refused the comment");
  } catch (err) {
    side.trouble = String(err?.message || err);
  }
  side.sending = false;
  repaint();
}

function prSideAct(hit, repaint) {
  const act = hit.dataset.act;
  const p = prOf(side.key);
  if (act !== "pr-merge-more") side.mergeMenu = false;
  if (act === "pr-close") closePrSide();
  else if (act === "pr-tab") { side.tab = hit.dataset.tab; side.menu = false; }
  else if (act === "pr-fold") side.fold[hit.dataset.fold] = !side.fold[hit.dataset.fold];
  else if (act === "pr-sort") side.newest = !side.newest;
  else if (act === "pr-menu") { side.menu = !side.menu; if (side.menu && p) pullBehind(p, side.chat, repaint); }
  else if (actionsAct(act, hit, p, side.chat, repaint)) {
    if (act !== "pr-update-menu") side.menu = false;
    if (act === "pr-edit" || act === "pr-close-pr") side.tab = "summary";
  }
  else if (act === "pr-copy") { toClipboard(hit.dataset.copy || ""); hit.classList.add("copied"); return; }
  else if (act === "pr-views") { side.menu = false; return togglePrViews(sidePrViews(repaint)); }
  else if (act === "pr-pick") side.opened.set(side.key, hit.dataset.path);
  else if (threadsAct(act, hit, side.key, repaint)) { side.mergeMenu = false; }
  else if (draftsAct(act, hit, side.key)) { side.mergeMenu = false; if (act === "pr-draft-line" || act === "pr-draft-edit") queueMicrotask(() => document.querySelector(".dr-text")?.focus()); }
  else if (act === "pr-review-menu") side.reviewMenu = !side.reviewMenu;
  else if (act === "pr-review-send") { if (p) sendReview(p, hit.dataset.event || "comment", repaint); }
  else if (act === "pr-send-threads") { if (p) sendThreads(p); }
  else if (act === "pr-compose") { side.composing = !side.composing; side.trouble = ""; }
  else if (act === "pr-send") return sendComment(repaint);
  else if (!p) return;
  else if (act === "pr-seen") markOpen(p);
  else if (act === "pr-github") { side.menu = false; window.open(p.url, "_blank", "noopener,noreferrer"); }
  else if (act === "pr-merge") { side.menu = false; mergePr(p, hit); }
  else if (act === "pr-merge-more") side.mergeMenu = !side.mergeMenu;
  else if (act === "pr-force") mergePr(p, hit, true);
  else if (act === "pr-new-commits") { side.trouble = ""; loadNewCommits(p.key).then(repaint); }
  else if (act === "pr-branch") { side.menu = false; deleteBranch(p, hit); }
  else if (act === "pr-forget") { closePrSide(); hidePr(p); }
  else return;
  repaint();
  if (act === "pr-compose" && side.composing) queueMicrotask(() => document.querySelector(".tp-text")?.focus());
}

function prSideTyped(target) {
  if (threadsTyped(target)) return true;
  if (draftsTyped(target)) return true;
  if (actionsTyped(target)) return true;
  if (!target.classList?.contains("tp-text")) return false;
  side.draft = target.value;
  return true;
}

export { closePrSide, openPrSide, prSideAct, prSideDraft, prSideHtml, prSideKey, prSideKeys, prSideTyped };
