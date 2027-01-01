import { esc, phrase } from "./core.js";
import { cellOn } from "./cell-on.js";
import { ask } from "./pod.js";
import { faceHtml } from "./pr-face.js";
import { pullPrs } from "./thread.js";
import { waitHtml } from "./waiting.js";

const work = { busy: "", trouble: "", edit: null, closing: null, picker: null, behind: new Map(), sub: false, options: new Map() };

const post = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (answer) => ({ status: answer.status, ...(await answer.json().catch(() => ({}))) }));

const targetOf = (p) => ({ repository: p.repo, number: Number(p.number) });

const where = (p) => `${String(p.repo).split("/").pop()}#${p.number}`;

const isDraft = (p) => p.state === "draft";

const isOpen = (p) => p.state === "open" || p.state === "draft";

async function runTool(chat, tool, args) {
  return post("/api/prs/tool", { name: chat, tool, args }).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
}

async function pullBehind(p, chat, repaint) {
  if (!chat || work.behind.has(p.key)) return;
  work.behind.set(p.key, null);
  const said = await runTool(chat, "pull_request_read", targetOf(p));
  work.behind.set(p.key, Number.isInteger(said.result?.behindBy) ? said.result.behindBy : null);
  repaint();
}

async function pullOptions(p, kind, repaint) {
  const slot = `${kind} ${p.key}`;
  if (work.options.has(slot) && !work.options.get(slot)?.error) return;
  work.options.set(slot, null);
  const said = await fetch(`/api/prs/${kind}?key=${encodeURIComponent(p.key)}`).then((answer) => answer.json()).catch(() => ({}));
  work.options.set(slot, said.error ? { error: said.error } : said);
  repaint();
}

function menuItemsHtml(p, item) {
  const behind = work.behind.get(p.key);
  const update = isOpen(p)
    ? `<span class="tp-sub"><button type="button" data-act="pr-update-menu" aria-haspopup="menu" aria-expanded="${work.sub}"><span>${esc(phrase("update the branch"))}</span>${behind ? `<span class="tp-mnote">${esc(phrase("{n} behind", { n: behind }))}</span>` : ""}<span class="tp-mchev" aria-hidden="true">›</span></button>${work.sub ? `<div class="tp-menu tp-submenu" role="menu">${item("pr-update-merge", "with a merge")}${item("pr-update-rebase", "with a rebase")}</div>` : ""}</span>`
    : "";
  if (p.state === "merged") return item("pr-revert", "open a revert PR");
  return [
    isOpen(p) ? item("pr-edit", "edit title and description") : "",
    p.state === "open" ? item("pr-draft", "convert to draft") : "",
    isDraft(p) ? item("pr-ready", "mark as ready for review") : "",
    update,
    isOpen(p) ? item("pr-close-pr", "close the PR…") : "",
    p.state === "closed" ? item("pr-reopen", "reopen the PR") : ""
  ].join("");
}

function editHtml(p) {
  const edit = work.edit;
  if (!edit || edit.key !== p.key) return "";
  return `<form class="tp-edit" data-act="pr-noop">
      <label class="tp-elabel">${esc(phrase("Title"))}<input class="tp-etitle" value="${esc(edit.title)}"></label>
      <label class="tp-elabel">${esc(phrase("Description"))}<textarea class="tp-ebody" rows="8">${esc(edit.body)}</textarea></label>
      ${work.trouble ? `<p class="tp-trouble">${esc(work.trouble)}</p>` : ""}
      <div class="tp-crow"><button type="button" class="tp-btn" data-act="pr-edit-cancel">${esc(phrase("Cancel"))}</button><button type="button" class="tp-btn primary" data-act="pr-edit-save"${work.busy ? " disabled" : ""}>${esc(phrase(work.busy === "edit" ? "Saving…" : "Save on GitHub"))}</button></div>
    </form>`;
}

function closeHtml(p) {
  const closing = work.closing;
  if (!closing || closing.key !== p.key) return "";
  return `<form class="tp-edit" data-act="pr-noop">
      <label class="tp-elabel">${esc(phrase("Close {where}", { where: where(p) }))}<textarea class="tp-eclose" rows="3" placeholder="${esc(phrase("Why, for whoever opens it later (optional)"))}">${esc(closing.comment)}</textarea></label>
      ${work.trouble ? `<p class="tp-trouble">${esc(work.trouble)}</p>` : ""}
      <div class="tp-crow"><button type="button" class="tp-btn" data-act="pr-close-cancel">${esc(phrase("Cancel"))}</button><button type="button" class="tp-btn danger" data-act="pr-close-confirm"${work.busy ? " disabled" : ""}>${esc(phrase(work.busy === "close" ? "Closing…" : "Close the PR"))}</button></div>
    </form>`;
}

function pickerHtml(p, kind, current) {
  const picker = work.picker;
  if (!picker || picker.key !== p.key || picker.kind !== kind) return "";
  const said = work.options.get(`${kind} ${p.key}`);
  const options = said?.[kind] || [];
  const rows = !said ? cellOn() ? waitHtml("few", phrase("Reading…")) : `<p class="tp-none tp-pad">${esc(phrase("Reading…"))}</p>`
    : said.error ? `<p class="tp-trouble tp-pad">${esc(said.error)}</p>`
      : options.map((one) => {
        const on = picker.chosen.has(one.name);
        const locked = kind === "reviewers" && picker.current.has(one.name);
        const swatch = kind === "labels" ? `<i class="tp-swatch" style="--lc:#${esc(String(one.color || "888").replace(/[^0-9a-f]/gi, ""))}"></i>` : faceHtml(one.name);
        return `<button type="button" role="menuitemcheckbox" aria-checked="${on}" class="tp-opt${on ? " on" : ""}" data-act="pr-pick-option" data-name="${esc(one.name)}"${locked ? ` aria-disabled="true" title="${esc(phrase("Already asked to review"))}"` : ""}>${swatch}<span>${esc(one.name)}</span></button>`;
      }).join("") || `<p class="tp-none tp-pad">${esc(phrase("Nothing matches"))}</p>`;
  const changed = [...picker.chosen].sort().join("\n") !== [...current].sort().join("\n");
  return `<div class="tp-picker" role="dialog" aria-label="${esc(phrase(kind === "labels" ? "Labels" : "Reviewers"))}">
      <input class="tp-pquery" placeholder="${esc(phrase(kind === "labels" ? "Filter labels" : "Filter people"))}">
      <div class="tp-opts">${rows}</div>
      ${work.trouble ? `<p class="tp-trouble">${esc(work.trouble)}</p>` : ""}
      <div class="tp-crow"><button type="button" class="tp-btn" data-act="pr-picker-cancel">${esc(phrase("Cancel"))}</button><button type="button" class="tp-btn primary" data-act="pr-picker-apply"${changed && !work.busy ? "" : " disabled"}>${esc(phrase(kind === "labels" ? "Apply labels" : "Ask for review"))}</button></div>
    </div>`;
}

const addButton = (kind, label) => `<button type="button" class="tp-addbtn" data-act="pr-picker-open" data-kind="${kind}" aria-label="${esc(phrase(label))}" title="${esc(phrase(label))}">+</button>`;

async function confirmThen(button, title, say, yes, run, repaint) {
  if (!(await ask(title, say, yes, { at: button?.getBoundingClientRect?.() || null }))) return;
  work.trouble = "";
  repaint();
  const said = await run();
  if (said?.error) work.trouble = said.error;
  await pullPrs();
  repaint();
}

function actionsAct(act, hit, p, chat, repaint) {
  if (!p) return false;
  const tool = (args) => runTool(chat, "pull_request_update", { ...targetOf(p), ...args });
  if (act === "pr-update-menu") { work.sub = !work.sub; return true; }
  if (act === "pr-edit") { work.edit = { key: p.key, title: p.title || "", body: p.body || "" }; work.closing = null; work.trouble = ""; return true; }
  if (act === "pr-edit-cancel") { work.edit = null; work.trouble = ""; return true; }
  if (act === "pr-close-pr") { work.closing = { key: p.key, comment: "" }; work.edit = null; work.trouble = ""; return true; }
  if (act === "pr-close-cancel") { work.closing = null; work.trouble = ""; return true; }
  if (act === "pr-picker-cancel") { work.picker = null; work.trouble = ""; return true; }
  if (act === "pr-picker-open") {
    const kind = hit.dataset.kind;
    const current = kind === "labels" ? (p.labels || []).map((one) => one.name) : (p.reviewers || []);
    work.picker = work.picker?.kind === kind ? null : { key: p.key, kind, chosen: new Set(current), current: new Set(current) };
    if (work.picker) pullOptions(p, kind, repaint);
    return true;
  }
  if (act === "pr-pick-option") {
    const name = hit.dataset.name;
    if (hit.getAttribute?.("aria-disabled") === "true") return true;
    if (work.picker?.chosen.has(name)) work.picker.chosen.delete(name);
    else work.picker?.chosen.add(name);
    return true;
  }
  if (act === "pr-edit-save") {
    const edit = work.edit;
    if (!edit) return true;
    work.busy = "edit";
    tool({ title: edit.title.trim(), body: edit.body }).then(async (said) => {
      work.busy = "";
      if (said.error) work.trouble = said.error;
      else work.edit = null;
      await pullPrs();
      repaint();
    });
    return true;
  }
  if (act === "pr-close-confirm") {
    const comment = work.closing?.comment?.trim() || "";
    work.busy = "close";
    (async () => {
      const said = await tool({ state: "closed" });
      const told = !said.error && comment ? await runTool(chat, "pull_request_respond", { ...targetOf(p), body: comment }) : {};
      work.busy = "";
      if (said.error) work.trouble = said.error;
      else {
        work.closing = null;
        if (told.error) work.trouble = phrase("The PR is closed, but the reason did not go as a comment: {why}", { why: told.error });
      }
      await pullPrs();
      repaint();
    })();
    return true;
  }
  if (act === "pr-picker-apply") {
    const picker = work.picker;
    if (!picker) return true;
    const added = [...picker.chosen].filter((one) => !picker.current.has(one));
    const removed = [...picker.current].filter((one) => !picker.chosen.has(one));
    work.busy = "picker";
    const args = picker.kind === "labels"
      ? { ...(added.length ? { addLabels: added } : {}), ...(removed.length ? { removeLabels: removed } : {}) }
      : { requestReviewers: added };
    (picker.kind === "reviewers" && !added.length ? Promise.resolve({}) : tool(args)).then(async (said) => {
      work.busy = "";
      if (said.error) work.trouble = said.error;
      else work.picker = null;
      await pullPrs();
      repaint();
    });
    return true;
  }
  if (act === "pr-draft") {
    confirmThen(hit, phrase("Convert {where} to a draft?", { where: where(p) }), phrase("Reviewers stop being asked until it is marked ready again."), phrase("Convert to draft"), () => tool({ ready: false }), repaint);
    return true;
  }
  if (act === "pr-ready") {
    confirmThen(hit, phrase("Mark {where} as ready for review?", { where: where(p) }), phrase("The reviewers are asked to review it now."), phrase("Mark as ready"), () => tool({ ready: true }), repaint);
    return true;
  }
  if (act === "pr-reopen") {
    confirmThen(hit, phrase("Reopen {where}?", { where: where(p) }), phrase("It comes back as an open PR, with the branch as it is."), phrase("Reopen"), () => tool({ state: "open" }), repaint);
    return true;
  }
  if (act === "pr-update-merge" || act === "pr-update-rebase") {
    const rebase = act === "pr-update-rebase";
    work.sub = false;
    confirmThen(hit, phrase("Update {where} with {base}?", { where: where(p), base: p.base || "main" }),
      rebase ? phrase("The branch is rebased on {base} and force-pushed. Anyone with the branch checked out has to pull it again.", { base: `<code>${esc(p.base || "main")}</code>` })
        : phrase("{base} is merged into the branch, in a new commit.", { base: `<code>${esc(p.base || "main")}</code>` }),
      phrase(rebase ? "Rebase the branch" : "Merge into the branch"),
      async () => { const said = await post("/api/prs/update-branch", { key: p.key, rebase }).catch((wrong) => ({ error: String(wrong?.message || wrong) })); work.behind.delete(p.key); return said; }, repaint);
    return true;
  }
  if (act === "pr-revert") {
    confirmThen(hit, phrase("Open a PR that reverts {where}?", { where: where(p) }), phrase("GitHub opens a new PR that undoes this merge, linked to this chat. Nothing changes in {base} until that PR is merged.", { base: `<code>${esc(p.base || "main")}</code>` }), phrase("Open revert PR"),
      async () => {
        const said = await post("/api/prs/revert", { key: p.key }).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
        if (said.ok && said.key && chat) await post("/api/prs/link", { name: chat, url: said.key }).catch(() => {});
        return said;
      }, repaint);
    return true;
  }
  return false;
}

function actionsTyped(target) {
  if (target.classList?.contains("tp-etitle") && work.edit) { work.edit.title = target.value; return true; }
  if (target.classList?.contains("tp-ebody") && work.edit) { work.edit.body = target.value; return true; }
  if (target.classList?.contains("tp-eclose") && work.closing) { work.closing.comment = target.value; return true; }
  if (target.classList?.contains("tp-pquery") && work.picker) {
    const query = target.value.toLowerCase();
    for (const option of target.closest(".tp-picker")?.querySelectorAll(".tp-opt") || []) option.hidden = !!query && !option.dataset.name.toLowerCase().includes(query);
    return true;
  }
  return false;
}

const actionsTrouble = () => (work.edit || work.closing || work.picker ? "" : work.trouble);

function forgetActions() {
  Object.assign(work, { edit: null, closing: null, picker: null, trouble: "", sub: false });
}

export { actionsAct, actionsTrouble, actionsTyped, addButton, closeHtml, editHtml, forgetActions, menuItemsHtml, pickerHtml, pullBehind };
