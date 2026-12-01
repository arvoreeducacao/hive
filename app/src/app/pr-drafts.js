import { IS_MAC, esc, phrase, renderMarkdown } from "./core.js";

const DRAFTS_KEY = "hive.review.drafts";

function readDrafts() {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || "{}") || {}; }
  catch { return {}; }
}

const drafts = readDrafts();

const saveDrafts = () => { try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts)); } catch {} };

const ui = { open: null, text: "", menu: false };

const draftsOf = (key) => drafts[key] || [];

const spotOf = (side, line) => `${side}:${line}`;

const draftsAt = (key, path, side, line) => draftsOf(key).filter((one) => one.path === path && spotOf(one.side, one.line) === spotOf(side, line));

const editing = (key, path, side, line) => !!ui.open && ui.open.key === key && ui.open.path === path && ui.open.side === side && ui.open.line === line;

function editorHtml(id = "") {
  return `<div class="tt tt-draft-edit">
      <textarea class="dr-text" rows="3" aria-label="${esc(phrase("Review comment"))}" placeholder="${esc(phrase("Review comment, sent to GitHub with the review"))}">${esc(ui.text)}</textarea>
      <div class="tt-reply"><button type="button" class="tp-mb quiet" data-act="pr-draft-cancel">${esc(phrase("Cancel"))}</button><button type="button" class="tp-mb" data-act="pr-draft-save"${id ? ` data-id="${esc(id)}"` : ""} title="${esc(phrase("Add to the review"))} (${IS_MAC ? "⌘↵" : "Ctrl+Enter"})">${esc(phrase(id ? "Save draft" : "Add to the review"))}</button></div>
    </div>`;
}

function draftHtml(one, me) {
  if (ui.open?.id === one.id) return editorHtml(one.id);
  return `<div class="tt tt-draft" data-draft="${esc(one.id)}">
      <div class="tt-c">
        ${me ? `<img class="tp-av" src="https://github.com/${encodeURIComponent(me)}.png?size=40" alt="" loading="lazy">` : "<span></span>"}
        <div class="tt-cb">
          <div class="tt-who"><b>${esc(phrase("you"))}</b><span class="tt-badge">${esc(phrase("draft"))}</span><span>${esc(phrase("on line {n}", { n: one.line }))}</span>
            <span class="tt-acts"><button type="button" class="tt-link" data-act="pr-draft-edit" data-id="${esc(one.id)}">${esc(phrase("edit"))}</button><button type="button" class="tt-link" data-act="pr-draft-drop" data-id="${esc(one.id)}">${esc(phrase("delete"))}</button></span></div>
          <div class="tt-md md">${renderMarkdown(one.body)}</div>
        </div>
      </div>
    </div>`;
}

function draftsHtmlAt(key, path, side, line, me) {
  const here = draftsAt(key, path, side, line).map((one) => draftHtml(one, me)).join("");
  const editor = editing(key, path, side, line) && !ui.open.id ? editorHtml() : "";
  return here + editor;
}

function newId() {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function saveDraft(id) {
  const text = ui.text.trim();
  const at = ui.open;
  if (!text || !at) return false;
  const list = drafts[at.key] || (drafts[at.key] = []);
  const kept = id ? list.find((one) => one.id === id) : null;
  if (kept) kept.body = text;
  else list.push({ id: newId(), path: at.path, side: at.side, line: at.line, body: text });
  saveDrafts();
  ui.open = null;
  ui.text = "";
  return true;
}

function dropDraft(key, id) {
  drafts[key] = draftsOf(key).filter((one) => one.id !== id);
  if (!drafts[key].length) delete drafts[key];
  saveDrafts();
}

function clearDrafts(key) {
  delete drafts[key];
  saveDrafts();
}

function draftsAct(act, hit, key) {
  if (act === "pr-draft-line") {
    const line = Number(hit.dataset.line);
    if (!line) return true;
    ui.open = { key, path: hit.dataset.path, side: hit.dataset.side, line };
    ui.text = "";
    return true;
  }
  if (act === "pr-draft-cancel") { ui.open = null; ui.text = ""; return true; }
  if (act === "pr-draft-save") { saveDraft(hit.dataset.id || ""); return true; }
  if (act === "pr-draft-edit") {
    const one = draftsOf(key).find((draft) => draft.id === hit.dataset.id);
    if (one) { ui.open = { key, path: one.path, side: one.side, line: one.line, id: one.id }; ui.text = one.body; }
    return true;
  }
  if (act === "pr-draft-drop") { dropDraft(key, hit.dataset.id); return true; }
  return false;
}

function draftsTyped(target) {
  if (!target.classList?.contains("dr-text")) return false;
  ui.text = target.value;
  return true;
}

const reviewComments = (key) => draftsOf(key).map(({ path, side, line, body }) => ({ path, side, line, body }));

export { clearDrafts, draftsAct, draftsHtmlAt, draftsOf, draftsTyped, reviewComments, ui as draftUi };
