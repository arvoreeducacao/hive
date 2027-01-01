import { emojiOf, esc, messageHtml, phrase } from "./core.js";
import { lucide } from "./lucide.js";
import { sentence } from "./sentence.js";
import { waitHtml } from "./waiting.js";

const CLOSE_TOGETHER_S = 300;

const clock = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

const dayOf = (iso) => sentence(new Date(iso).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }));

const channelOf = (t) => String(t.channel || "slack").replace(/^#/, "");

function threadNameCell(t) {
  const out = phrase("Open in Slack");
  return `${lucide(t.private ? "lock" : "hash")}<span>${esc(channelOf(t))}</span><a class="tc-out" href="${esc(t.link)}" target="_blank" rel="noopener noreferrer" aria-label="${out}" title="${out}">${lucide("external")}</a>`;
}

function threadMetaCell(t, fresh) {
  const news = fresh.length === 1 ? phrase("1 new message") : phrase("{n} new messages", { n: fresh.length });
  const mark = fresh.length && t.can?.mark ? `<button type="button" id="th-read">${phrase("Mark as read")}</button>` : "";
  return [
    fresh.length ? `<span class="tc-new">${news}</span>` : "",
    t.stale ? `<span>${phrase("Slack did not answer. This is what was read before.")}</span>` : "",
    mark
  ].filter(Boolean).join("");
}

function faceCell(m) {
  if (m.avatar) return `<img class="tc-face" src="${esc(m.avatar)}" alt="" loading="lazy">`;
  return `<span class="tc-face" aria-hidden="true">${esc((m.who || "?").trim().slice(0, 1).toUpperCase())}</span>`;
}

function filesCell(m) {
  if (!m.files?.length) return "";
  return `<div class="th-files">${m.files.map((f) => f.image
    ? `<img src="/api/threads/file?id=${encodeURIComponent(f.id)}" alt="${esc(f.name)}" data-whole="/api/threads/file?id=${encodeURIComponent(f.id)}&whole=1" loading="lazy">`
    : `<span class="doc">${lucide("file")}${esc(f.name)}</span>`).join("")}</div>`;
}

function reactionsCell(t, m) {
  if (!m.reactions?.length) return "";
  const chips = m.reactions.map((r) => `<button type="button" data-ts="${esc(m.ts)}" data-name="${esc(r.name)}" data-on="${r.mine ? "off" : "on"}" aria-pressed="${!!r.mine}" class="${r.mine ? "mine" : ""}"><em>${emojiOf(r.name) || `:${esc(r.name)}:`}</em>${r.count}</button>`).join("");
  const more = t.can?.react ? `<button type="button" class="add" data-add="${esc(m.ts)}" aria-label="${phrase("React")}">${lucide("plus")}</button>` : "";
  return `<div class="rx">${chips}${more}</div>`;
}

function toolsCell(t, m) {
  const reacts = t.can?.react ? `<button type="button" data-add="${esc(m.ts)}">${phrase("React")}</button>` : "";
  return `<div class="tools">${reacts}<button type="button" data-pass="${esc(m.ts)}">${phrase("Send to the chat")}</button></div>`;
}

function messageCell(t, m, before, picker) {
  const goesOn = before && before.who === m.who && !before.files?.length && Number(m.ts) - Number(before.ts) < CLOSE_TOGETHER_S;
  const app = m.isApp ? `<span>App</span>` : "";
  const role = m.role ? `<span>${esc(m.role)}</span>` : "";
  const head = goesOn ? "" : `<div class="who"><b>${esc(m.who)}</b>${app}${role}<time>${clock(m.at)}</time></div>`;
  return `<div class="msg${goesOn ? " on" : ""}" data-ts="${esc(m.ts)}">${goesOn ? `<span class="tc-gap"></span>` : faceCell(m)}<div>${head}<div class="body">${messageHtml(m, t.names)}${filesCell(m)}${reactionsCell(t, m)}</div></div>${toolsCell(t, m)}${picker(m.ts)}</div>`;
}

function threadWallCell(t, fresh, picker) {
  if (t.error) {
    const why = /\s/.test(t.error) ? `<p>${esc(t.error)}</p>` : "";
    return `<div class="tc-empty"><p>${phrase("Slack did not open this thread.")}</p>${why}</div>`;
  }
  const said = t.said || [];
  if (!said.length) return waitHtml("people", phrase("Reading the thread"));
  const firstFresh = fresh[0]?.ts || "";
  let day = "";
  return said.map((m, at) => {
    const now = dayOf(m.at);
    const dayLine = now === day ? "" : `<div class="th-day"><span>${esc(now)}</span></div>`;
    day = now;
    const newLine = m.ts === firstFresh ? `<div class="th-new"><span>${phrase("New since you looked")}</span></div>` : "";
    return dayLine + newLine + messageCell(t, m, dayLine || newLine ? null : said[at - 1], picker);
  }).join("");
}

function threadFootCell(t) {
  if (t.error) return "";
  if (!t.can?.post) return `<p class="tc-read">${phrase("The Hive can read this thread, but it cannot reply in it.")}</p>`;
  return `<div class="th-box"><textarea id="th-say" rows="1" spellcheck="false" aria-label="${phrase("Reply in your name")}" placeholder="${phrase("Reply in your name")}"></textarea><button type="button" class="send" id="th-send" aria-label="${phrase("Reply")}"><svg viewBox="0 0 12 12" aria-hidden="true"><use href="#i-arrow-up"/></svg></button></div>`;
}

export { threadFootCell, threadMetaCell, threadNameCell, threadWallCell };
