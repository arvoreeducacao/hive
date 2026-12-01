import { IS_MAC, esc, phrase, renderMarkdown } from "./core.js";
import { ago } from "./pod.js";
import { adoptSeen, onSeenFlip } from "./seen-files.js";

const REACTIONS = [["THUMBS_UP", "👍"], ["THUMBS_DOWN", "👎"], ["LAUGH", "😄"], ["HOORAY", "🎉"], ["CONFUSED", "😕"], ["HEART", "❤️"], ["ROCKET", "🚀"], ["EYES", "👀"]];

const EMOJI = new Map(REACTIONS);

const reviews = new Map();

const viewedAsked = new Map();

const RETRY_AFTER_MS = 30000;

const ui = { replies: new Map(), open: new Set(), picker: "", busy: new Set(), trouble: new Map() };

const json = (url, body) => fetch(url, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined).then(async (answer) => ({ status: answer.status, ...(await answer.json().catch(() => ({}))) }));

async function pullThreads(key, repaint) {
  const held = reviews.get(key);
  if (held?.asking || (held?.failedAt && Date.now() - held.failedAt < RETRY_AFTER_MS)) return;
  reviews.set(key, { ...(held || { threads: null, me: "" }), asking: true });
  const said = await json(`/api/prs/review-threads?key=${encodeURIComponent(key)}`).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
  reviews.set(key, said.error ? { threads: held?.threads || null, me: held?.me || "", error: said.error, failedAt: Date.now() } : { threads: said.threads || [], me: said.me || "" });
  repaint();
}

async function pullViewed(key, repaint) {
  const at = viewedAsked.get(key);
  if (at === true || (at && Date.now() - at < RETRY_AFTER_MS)) return;
  viewedAsked.set(key, true);
  const said = await json(`/api/prs/viewed?key=${encodeURIComponent(key)}`).catch(() => ({}));
  if (!said.files) return void viewedAsked.set(key, Date.now());
  if (adoptSeen(key, said.files)) repaint();
}

const unsentFlips = new Map();

const sendingFlips = new Set();

const flipsAgain = new Set();

const flipRetries = new Map();

async function sendFlips(key) {
  if (sendingFlips.has(key)) return void flipsAgain.add(key);
  sendingFlips.add(key);
  const waiting = unsentFlips.get(key);
  do {
    flipsAgain.delete(key);
    for (const [path, viewed] of [...waiting]) {
      const said = await json("/api/prs/viewed", { key, path, viewed }).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
      if (!said.error && said.status < 400 && waiting.get(path) === viewed) waiting.delete(path);
    }
  } while (flipsAgain.has(key));
  sendingFlips.delete(key);
  if (!waiting.size || flipRetries.has(key)) return;
  flipRetries.set(key, setTimeout(() => { flipRetries.delete(key); sendFlips(key); }, RETRY_AFTER_MS));
}

onSeenFlip((key, path, viewed) => {
  if (!unsentFlips.has(key)) unsentFlips.set(key, new Map());
  unsentFlips.get(key).set(path, viewed);
  sendFlips(key);
});

const threadsOf = (key) => reviews.get(key)?.threads || null;

const openThreads = (key) => (threadsOf(key) || []).filter((one) => !one.isResolved);

const threadsOn = (key, path) => (threadsOf(key) || []).filter((one) => one.path === path);

const sideOfLine = (l) => (l.t === "removed" ? "LEFT" : "RIGHT");

const numberOfLine = (l) => (l.t === "removed" ? l.a : l.d);

function placed(key, path, lines) {
  const spots = new Set((lines || []).filter((l) => l.t !== "gap" && l.t !== "note").map((l) => `${sideOfLine(l)}:${numberOfLine(l)}`));
  const byLine = new Map();
  const loose = [];
  for (const one of threadsOn(key, path)) {
    const spot = `${one.side || "RIGHT"}:${one.line}`;
    if (!one.line || !spots.has(spot)) { loose.push(one); continue; }
    if (!byLine.has(spot)) byLine.set(spot, []);
    byLine.get(spot).push(one);
  }
  return { at: (l) => byLine.get(`${sideOfLine(l)}:${numberOfLine(l)}`) || [], loose };
}

const avatar = (who) => (who ? `<img class="tp-av" src="https://github.com/${encodeURIComponent(who)}.png?size=40" alt="" loading="lazy">` : "");

function reactionsHtml(comment) {
  const chips = (comment.reactions || []).map((one) => `<button type="button" class="tt-react${one.mine ? " mine" : ""}" data-act="pr-react" data-subject="${esc(comment.id)}" data-content="${esc(one.content)}" data-on="${!one.mine}" aria-pressed="${!!one.mine}">${EMOJI.get(one.content) || ""}<span>${Number(one.count) || 0}</span></button>`).join("");
  const picking = ui.picker === comment.id;
  const picker = picking ? `<span class="tt-picker" role="menu">${REACTIONS.map(([content, emoji]) => `<button type="button" role="menuitem" data-act="pr-react" data-subject="${esc(comment.id)}" data-content="${content}" data-on="${!(comment.reactions || []).some((one) => one.content === content && one.mine)}">${emoji}</button>`).join("")}</span>` : "";
  return `<span class="tt-reacts">${chips}<span class="tt-pick"><button type="button" class="tt-add" data-act="pr-react-pick" data-subject="${esc(comment.id)}" aria-expanded="${picking}" aria-label="${esc(phrase("React"))}" title="${esc(phrase("React"))}">☺</button>${picker}</span></span>`;
}

function commentHtml(comment) {
  return `<div class="tt-c">
      ${avatar(comment.author)}
      <div class="tt-cb">
        <div class="tt-who"><b>${esc(comment.author || phrase("someone"))}</b><span>${esc(comment.createdAt ? phrase("{when} ago", { when: ago(comment.createdAt) }) : "")}</span>${reactionsHtml(comment)}</div>
        <div class="tt-md md">${renderMarkdown(String(comment.body || ""))}</div>
      </div>
    </div>`;
}

function threadHtml(thread, icon, url = "") {
  const folded = thread.isResolved && !ui.open.has(thread.id);
  const first = thread.comments?.[0];
  const trouble = ui.trouble.get(thread.id);
  const busy = ui.busy.has(thread.id);
  if (folded) {
    return `<div class="tt tt-folded" data-thread="${esc(thread.id)}"><button type="button" class="tt-unfold" data-act="pr-thread-open" data-thread="${esc(thread.id)}">${icon("done")}<span>${esc(phrase("Resolved conversation"))}</span><span class="tt-gist">${esc(first ? `${first.author || ""}: ${String(first.body || "").split("\n")[0]}` : "")}</span></button></div>`;
  }
  const draft = ui.replies.get(thread.id) || "";
  const resolve = thread.isResolved
    ? `<button type="button" class="tp-mb quiet" data-act="pr-thread-resolve" data-thread="${esc(thread.id)}" data-resolved="false"${busy ? " disabled" : ""}>${esc(phrase("Reopen conversation"))}</button>`
    : `<button type="button" class="tp-mb quiet" data-act="pr-thread-resolve" data-thread="${esc(thread.id)}" data-resolved="true"${busy ? " disabled" : ""}>${icon("check")}${esc(phrase("Resolve conversation"))}</button>`;
  return `<div class="tt${thread.isResolved ? " resolved" : ""}" data-thread="${esc(thread.id)}">
      ${thread.isOutdated ? `<div class="tt-stale">${esc(phrase("This conversation is about an older version of the file"))}</div>` : ""}
      ${(thread.comments || []).map(commentHtml).join("")}
      ${thread.moreComments && url ? `<a class="tt-more" href="${esc(url)}" target="_blank" rel="noreferrer">${esc(phrase("More replies on GitHub"))}</a>` : ""}
      <div class="tt-reply">
        <textarea class="tt-text" rows="1" data-thread="${esc(thread.id)}" aria-label="${esc(phrase("Reply"))}" placeholder="${esc(phrase("Reply… @ people, # issues"))}">${esc(draft)}</textarea>
        <button type="button" class="tp-mb" data-act="pr-thread-reply" data-thread="${esc(thread.id)}" title="${esc(phrase("Reply"))} (${IS_MAC ? "⌘↵" : "Ctrl+Enter"})"${busy ? " disabled" : ""}>${esc(phrase("Reply"))}</button>
        ${resolve}
      </div>
      ${trouble ? `<p class="tp-trouble" role="alert">${esc(trouble)}</p>` : ""}
    </div>`;
}

function findThread(key, id) {
  return (threadsOf(key) || []).find((one) => one.id === id) || null;
}

async function replyTo(key, id, repaint) {
  const body = (ui.replies.get(id) || "").trim();
  const thread = findThread(key, id);
  if (!body || !thread || ui.busy.has(id)) return;
  ui.busy.add(id);
  ui.trouble.delete(id);
  repaint();
  const said = await json("/api/prs/review-threads/reply", { key, thread: id, body }).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
  ui.busy.delete(id);
  if (said.ok && said.comment) {
    thread.comments = [...(thread.comments || []), said.comment];
    ui.replies.delete(id);
  } else ui.trouble.set(id, said.error || phrase("GitHub refused the reply"));
  repaint();
}

async function resolveThread(key, id, resolved, repaint) {
  const thread = findThread(key, id);
  if (!thread || ui.busy.has(id)) return;
  ui.busy.add(id);
  ui.trouble.delete(id);
  repaint();
  const said = await json("/api/prs/review-threads/resolve", { key, thread: id, resolved }).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
  ui.busy.delete(id);
  if (said.ok) {
    thread.isResolved = !!said.isResolved;
    if (thread.isResolved) ui.open.delete(id);
  } else ui.trouble.set(id, said.error || phrase("GitHub refused to change the conversation"));
  repaint();
}

async function react(key, subject, content, on, repaint) {
  ui.picker = "";
  const comment = (threadsOf(key) || []).flatMap((one) => one.comments || []).find((one) => one.id === subject);
  if (!comment) return repaint();
  const before = comment.reactions || [];
  const mine = before.find((one) => one.content === content);
  comment.reactions = on
    ? (mine ? before.map((one) => (one === mine ? { ...one, mine: true, count: one.count + (one.mine ? 0 : 1) } : one)) : [...before, { content, count: 1, mine: true }])
    : before.map((one) => (one === mine ? { ...one, mine: false, count: Math.max(0, one.count - 1) } : one)).filter((one) => one.count > 0);
  repaint();
  const said = await json("/api/prs/reactions", { key, subject, content, on }).catch(() => ({}));
  comment.reactions = said.ok && Array.isArray(said.reactions) ? said.reactions : before;
  repaint();
}

function openThreadsText(p) {
  const open = openThreads(p.key);
  const lines = open.map((thread) => {
    const where = `${thread.path}${thread.line ? `:${thread.line}` : ""}`;
    const said = (thread.comments || []).map((comment) => `  ${comment.author || "someone"}: ${String(comment.body || "").trim().replace(/\n+/g, " ")}`).join("\n");
    return `- ${where}\n${said}`;
  });
  return `Review conversations still open on ${p.repo}#${p.number} (${p.url}):\n\n${lines.join("\n\n")}\n\nFix what they ask for, reply on each conversation with pull_request_respond, and resolve the ones you fixed.`;
}

function threadsTyped(target) {
  if (!target.classList?.contains("tt-text")) return false;
  ui.replies.set(target.dataset.thread, target.value);
  return true;
}

function threadsAct(act, hit, key, repaint) {
  const id = hit.dataset.thread;
  if (act === "pr-thread-open") { ui.open.add(id); return true; }
  if (act === "pr-thread-reply") { replyTo(key, id, repaint); return true; }
  if (act === "pr-thread-resolve") { resolveThread(key, id, hit.dataset.resolved === "true", repaint); return true; }
  if (act === "pr-react-pick") { ui.picker = ui.picker === hit.dataset.subject ? "" : hit.dataset.subject; return true; }
  if (act === "pr-react") { react(key, hit.dataset.subject, hit.dataset.content, hit.dataset.on === "true", repaint); return true; }
  return false;
}

function forgetThreads(key) {
  reviews.delete(key);
  viewedAsked.delete(key);
}

export { REACTIONS, forgetThreads, openThreads, openThreadsText, placed, pullThreads, pullViewed, reviews, threadHtml, threadsAct, threadsOf, threadsOn, threadsTyped };
