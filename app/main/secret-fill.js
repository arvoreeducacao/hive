const FRAME_WAIT_MS = 4000;
const AIM_KEPT_MS = 35 * 60 * 1000;
const DEEPEST = 6;
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(:\d+)?$/i;

const isSafeOrigin = (origin) => /^https:\/\/[^/]+$/i.test(String(origin || "")) || LOOPBACK.test(String(origin || ""));

function hostOfOrigin(origin) {
  try { return new URL(origin).host; } catch { return ""; }
}

function placeInParent() {
  for (let at = 0; at < parent.length; at += 1) if (parent[at] === window) return at;
  return -1;
}

function aimAtPoint(x, y, mark) {
  let el = document.elementFromPoint(x, y);
  while (el?.shadowRoot) {
    const inner = el.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === el) break;
    el = inner;
  }
  if (!el) return { error: "there is nothing at that point — it may be out of view, take a new browser_screenshot" };
  if (el.tagName === "IFRAME") {
    const box = el.getBoundingClientRect();
    const styled = getComputedStyle(el);
    let child = -1;
    for (let at = 0; at < window.length; at += 1) if (window[at] === el.contentWindow) child = at;
    return { child, x: x - box.left - el.clientLeft - (parseFloat(styled.paddingLeft) || 0), y: y - box.top - el.clientTop - (parseFloat(styled.paddingTop) || 0) };
  }
  const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
  const box = el.getBoundingClientRect();
  const snug = (one) => !!one && box.height < one.getBoundingClientRect().height + 48;
  const inside = el.querySelectorAll(FIELD);
  const under = el.getRootNode().elementsFromPoint(x, y).find((one) => one.matches(FIELD));
  const field = el.closest(FIELD) || el.closest("label")?.control || (inside.length === 1 && snug(inside[0]) ? inside[0] : null) || (snug(under) ? under : null);
  if (!field) return { error: `a ${el.tagName.toLowerCase()} is at that point, not a field` };
  if (field.disabled || field.readOnly) return { error: "that field does not take typing now" };
  const kind = (field.getAttribute("type") || "text").toLowerCase();
  if (field.tagName === "INPUT" && /^(checkbox|radio|button|submit|reset|file|image|range|color|hidden)$/.test(kind)) return { error: `a ${kind} is at that point, not a field that takes text` };
  const said = String(field.getAttribute("aria-label") || field.labels?.[0]?.textContent || field.getAttribute("placeholder") || field.getAttribute("name") || field.id || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const aims = window.__hiveAims || (window.__hiveAims = new Map());
  const batch = mark.slice(0, mark.lastIndexOf("-") + 1);
  for (const [other, held] of aims) if (held.field === field && other !== mark && other.startsWith(batch)) return { error: `two of the fields point at the same one${said ? `, "${said}"` : ""} — take a new browser_screenshot and give each its own point` };
  const base = field.getBoundingClientRect();
  const oneLetter = (one) => {
    if (!/^(text|tel|number|password)$/.test((one.getAttribute("type") || "text").toLowerCase())) return false;
    const seen = one.getBoundingClientRect();
    if (Math.abs(seen.top - base.top) > 6 || Math.abs(seen.height - base.height) > 6 || Math.abs(seen.width - base.width) > 6) return false;
    if (one.maxLength === 2 || one.maxLength === 3) return false;
    return one.maxLength === 1 || (seen.width > 0 && seen.width <= seen.height * 1.5);
  };
  let boxes = [];
  for (let up = field.tagName === "INPUT" && oneLetter(field) ? field.parentElement : null, step = 0; up && step < 6 && !boxes.length; up = up.parentElement, step += 1) {
    const near = [...up.querySelectorAll("input")].filter(oneLetter);
    if (near.length > 8) break;
    if (near.length >= 4) boxes = near;
  }
  let joins = -1;
  for (const [other, held] of aims) if (other !== mark && other.startsWith(batch) && held.boxes.includes(field)) joins = joins < 0 ? Number(other.slice(batch.length)) : Math.min(joins, Number(other.slice(batch.length)));
  aims.set(mark, { field, boxes });
  const room = field.maxLength >= 4 && field.maxLength <= 8 ? field.maxLength : 0;
  return { ok: true, said, ...(boxes.length ? { boxes: boxes.length } : room ? { room } : {}), ...(joins < 0 ? {} : { joins }) };
}

function typeInAim(mark, job) {
  const { field, boxes = [] } = window.__hiveAims?.get(mark) || {};
  window.__hiveAims?.delete(mark);
  if (!field?.isConnected) return { error: "the field left the page since the person was asked — browser_snapshot again" };
  if (field.disabled || field.readOnly) return { error: "that field does not take typing now" };
  const plain = (text) => String(text || "").replace(/[\s./-]+/g, "").toLowerCase();
  const hidden = (one) => {
    one.setAttribute("data-hive-secret", "");
    one.style.setProperty("-webkit-text-security", "disc", "important");
  };
  const setByHand = (one, value) => {
    const proto = one.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(one, value);
    one.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  const letters = [...plain(job.text)];
  if (boxes.length && letters.length > 1 && (job.code || boxes.every((one) => one.maxLength === 1))) {
    if (letters.length !== boxes.length) return { error: `the page has ${boxes.length} boxes, one for each character, and this value has ${letters.length}` };
    const settled = () => new Promise((next) => {
      const pipe = new MessageChannel();
      pipe.port1.onmessage = () => { pipe.port1.close(); next(); };
      pipe.port2.postMessage(0);
    });
    const spread = async () => {
      let kept = true;
      for (const [at, letter] of letters.entries()) {
        const box = boxes[at];
        for (let turn = 0; turn < 10 && (box.disabled || box.readOnly); turn += 1) await new Promise((next) => setTimeout(next, 50));
        if (!box.isConnected) return { error: "the boxes of the code changed while it was being filled — browser_snapshot again" };
        if (box.disabled || box.readOnly) return { error: `box ${at + 1} of the code does not take typing` };
        if (job.hide) hidden(box);
        box.focus({ preventScroll: true });
        box.select();
        try { document.execCommand("insertText", false, letter); } catch {}
        if (plain(box.value) !== letter) setByHand(box, letter);
        kept = kept && plain(box.value) === letter;
        box.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        if (at < letters.length - 1) await settled();
      }
      return { ok: true, kept };
    };
    return spread();
  }
  const told = (what) => field.dispatchEvent(new Event(what, { bubbles: true, composed: true }));
  if (field.tagName === "SELECT") {
    const want = job.text.trim().toLowerCase();
    const number = /^\d+$/.test(want) ? Number(want) : null;
    const fits = (text) => {
      const seen = String(text || "").trim().toLowerCase();
      if (seen === want) return true;
      if (number === null || !/^\d/.test(seen)) return false;
      return parseInt(seen, 10) === number || (/^\d{4}$/.test(seen) && want.length === 2 && seen.endsWith(want));
    };
    const pick = [...field.options].find((one) => fits(one.value) || fits(one.textContent));
    if (!pick) return { error: "no option of that dropdown matches the value" };
    field.value = pick.value;
    told("input");
    told("change");
    return { ok: true, kept: true };
  }
  const text = job.long && (/[ya]{4}/i.test(field.getAttribute("placeholder") || "") || field.maxLength === 7) ? job.long : job.text;
  if (job.hide) hidden(field);
  const now = () => (field.isContentEditable ? field.textContent : field.value);
  field.focus({ preventScroll: true });
  if (field.select) field.select();
  else getSelection().selectAllChildren(field);
  try { document.execCommand("insertText", false, text); } catch {}
  if (plain(now()) !== plain(text) && !field.isContentEditable) setByHand(field, text);
  if (plain(now()) !== plain(text) && field.isContentEditable) return { error: "that field did not take the value" };
  told("change");
  return { ok: true, kept: plain(now()) === plain(text) };
}

function answered(work, ms) {
  let timer = 0;
  const late = new Promise((done) => { timer = setTimeout(() => done(null), ms); });
  return Promise.race([Promise.resolve(work).catch(() => null), late]).finally(() => clearTimeout(timer));
}

async function runIn(frame, fn, args, wait) {
  try {
    return await answered(frame.executeJavaScript(`(${fn.toString()})(${args.map((one) => JSON.stringify(one ?? null)).join(", ")})`, true), wait);
  } catch {
    return null;
  }
}

function createSecretFill({ wait = FRAME_WAIT_MS, now = () => Date.now() } = {}) {
  const aims = new Map();

  async function childFrame(frame, at) {
    if (at < 0) return null;
    const kids = [...frame.frames];
    const places = await Promise.all(kids.map((kid) => runIn(kid, placeInParent, [], wait)));
    return kids[places.indexOf(at)] || null;
  }

  async function aim(contents, { x, y, mark, by = 0 }) {
    for (const [old, kept] of aims) if (now() - kept.at > AIM_KEPT_MS) aims.delete(old);
    let frame = contents.mainFrame;
    if (!/^[a-z0-9]+-\d+$/i.test(String(mark || "")) || !Number.isFinite(x) || !Number.isFinite(y)) return { error: "a field to fill is a point on the page" };
    if (!isSafeOrigin(frame.origin)) return { error: "this page is not https, and a secret is only typed on an encrypted page" };
    for (let deep = 0; deep < DEEPEST; deep += 1) {
      const found = await runIn(frame, aimAtPoint, [x, y, mark], wait);
      if (!found) return { error: "the page did not answer" };
      if (found.error) return { error: found.error };
      if (found.child === undefined) {
        const host = hostOfOrigin(frame.origin);
        aims.set(mark, { frame, host, by, at: now() });
        const { said, boxes, room, joins } = found;
        return { ok: true, host, said, ...(boxes ? { boxes } : {}), ...(room ? { room } : {}), ...(Number.isInteger(joins) ? { joins } : {}) };
      }
      const kid = await childFrame(frame, found.child);
      if (!kid) return { error: "the frame at that point did not answer" };
      if (!isSafeOrigin(kid.origin)) return { error: "that field is in a frame that is not https" };
      ({ x, y } = found);
      frame = kid;
    }
    return { error: "that field is too many frames deep" };
  }

  async function type({ mark, text, long = "", hide = true, code = false, by = 0 }) {
    const kept = aims.get(mark);
    if (kept && kept.by !== by) return { error: "another window marked that field" };
    aims.delete(mark);
    if (!kept || typeof text !== "string") return { error: "the page was reloaded or closed since the person was asked — browser_snapshot again" };
    let origin = "";
    try { origin = kept.frame.origin; } catch {}
    if (!isSafeOrigin(origin) || hostOfOrigin(origin) !== kept.host) return { error: `the page left ${kept.host} since the person was asked` };
    const filled = await runIn(kept.frame, typeInAim, [mark, { text, long, hide, ...(code ? { code } : {}) }], wait);
    if (!filled) return { error: "the page did not answer while it was being filled" };
    return filled.error ? { error: filled.error } : { ok: true, host: kept.host, kept: !!filled.kept };
  }

  return { aim, type };
}

module.exports = { createSecretFill, isSafeOrigin, hostOfOrigin };
