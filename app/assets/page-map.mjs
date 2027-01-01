export const MAP_CEILING = 4000;
export const NAME_CEILING = 120;
export const TEXT_CEILING = 300;

export function readPage(within = "", ceiling = 4000) {
  const NAME = 120;
  const TEXT = 300;
  const ROLES = {
    A: "link", BUTTON: "button", TEXTAREA: "textbox", SELECT: "combobox", OPTION: "option",
    H1: "heading", H2: "heading", H3: "heading", H4: "heading", H5: "heading", H6: "heading",
    IMG: "image", SUMMARY: "summary", DIALOG: "dialog", NAV: "navigation", MAIN: "main",
    FORM: "form", TABLE: "table", THEAD: "rowgroup", TBODY: "rowgroup", TR: "row",
    TH: "columnheader", TD: "cell", UL: "list", OL: "list", LI: "listitem", DL: "list",
    ASIDE: "complementary", HEADER: "banner", FOOTER: "contentinfo", SECTION: "region",
    ARTICLE: "article", FIGURE: "figure", VIDEO: "video", AUDIO: "audio", DETAILS: "details",
    PROGRESS: "progressbar", METER: "meter", FIELDSET: "group", LEGEND: "legend",
    IFRAME: "frame", CANVAS: "canvas", SVG: "graphic"
  };
  const INPUT_ROLES = {
    checkbox: "checkbox", radio: "radio", submit: "button", button: "button", reset: "button",
    image: "button", file: "file", range: "slider", color: "colorpicker", date: "datepicker",
    "datetime-local": "datepicker", month: "datepicker", week: "datepicker", time: "timepicker",
    search: "searchbox", email: "textbox", tel: "textbox", url: "textbox", number: "spinbutton",
    password: "password", hidden: ""
  };
  const NAMED_BY_TEXT = {
    button: 1, link: 1, heading: 1, option: 1, columnheader: 1, cell: 1, listitem: 1, clickable: 1,
    summary: 1, legend: 1, label: 1, checkbox: 1, radio: 1, menuitem: 1, tab: 1, treeitem: 1, text: 1
  };
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, LINK: 1, META: 1, TITLE: 1, BR: 1, PATH: 1, DEFS: 1 };
  const BORING = { list: 1, listitem: 1, rowgroup: 1, group: 1, region: 1, article: 1, figure: 1, generic: 1 };
  const trim = (raw, ceiling) => String(raw == null ? "" : raw).replace(/\s+/g, " ").trim().slice(0, ceiling);
  const tagOf = (el) => String(el.tagName || "").toUpperCase();
  const spoken = (el) => {
    let out = "";
    const gather = (node) => {
      for (const kid of node.childNodes) {
        if (kid.nodeType === 3) out += kid.nodeValue;
        else if (kid.nodeType === 1 && !SKIP[tagOf(kid)]) gather(kid);
      }
    };
    gather(el);
    return out;
  };

  const seen = new Map();
  window.__hiveRefs = seen;
  let count = 0;
  let cut = false;

  const roleOf = (el) => {
    const asked = el.getAttribute && el.getAttribute("role");
    if (asked) return trim(asked, 30);
    if (el.tagName === "INPUT") {
      const kind = (el.getAttribute("type") || "text").toLowerCase();
      return kind in INPUT_ROLES ? INPUT_ROLES[kind] : "textbox";
    }
    if (el.isContentEditable) return "textbox";
    const known = ROLES[el.tagName];
    if (known) return known;
    if (el.tagName === "DIV" || el.tagName === "SPAN" || el.tagName === "P" || el.tagName === "LABEL") {
      const clickable = el.hasAttribute("onclick") || el.hasAttribute("tabindex")
        || getComputedStyle(el).cursor === "pointer";
      if (clickable) return "clickable";
    }
    return "";
  };

  const nameOf = (el, doc, role) => {
    const by = el.getAttribute && el.getAttribute("aria-labelledby");
    if (by) {
      const said = by.split(/\s+/).map((id) => doc.getElementById(id)?.textContent || "").join(" ");
      if (said.trim()) return trim(said, NAME);
    }
    const label = el.getAttribute && el.getAttribute("aria-label");
    if (label) return trim(label, NAME);
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") {
      if (el.id) {
        const tied = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (tied?.textContent?.trim()) return trim(tied.textContent, NAME);
      }
      const wrapping = el.closest("label");
      if (wrapping?.textContent?.trim()) return trim(wrapping.textContent, NAME);
      return trim(el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("name") || "", NAME);
    }
    if (el.tagName === "IMG") return trim(el.getAttribute("alt") || el.getAttribute("title") || "", NAME);
    const title = el.getAttribute && el.getAttribute("title");
    if (NAMED_BY_TEXT[role]) {
      const said = trim(spoken(el), NAME);
      if (said) return said;
    }
    return trim(title || "", NAME);
  };

  const secretField = (el) => !!el.hasAttribute?.("data-hive-secret");

  const valueOf = (el) => {
    if (secretField(el)) return (el.isContentEditable ? el.textContent : el.value) ? "•".repeat(8) : "";
    if (el.tagName === "SELECT") return trim(el.options?.[el.selectedIndex]?.textContent || el.value, TEXT);
    if (el.tagName === "INPUT") {
      const kind = (el.getAttribute("type") || "text").toLowerCase();
      if (kind === "password") return el.value ? "•".repeat(Math.min(8, el.value.length)) : "";
      if (kind === "checkbox" || kind === "radio") return "";
      return trim(el.value, TEXT);
    }
    if (el.tagName === "TEXTAREA") return trim(el.value, TEXT);
    if (el.isContentEditable) return trim(el.textContent, TEXT);
    return "";
  };

  const marksOf = (el) => {
    const marks = [];
    const said = (name) => el.getAttribute && el.getAttribute(name);
    if (el.disabled || said("aria-disabled") === "true") marks.push("disabled");
    if (el.readOnly || said("aria-readonly") === "true") marks.push("readonly");
    if (el.required || said("aria-required") === "true") marks.push("required");
    if (el.checked || said("aria-checked") === "true") marks.push("checked");
    if (said("aria-expanded") === "true") marks.push("expanded");
    if (said("aria-expanded") === "false") marks.push("collapsed");
    if (said("aria-selected") === "true" || el.selected) marks.push("selected");
    if (said("aria-pressed") === "true") marks.push("pressed");
    if (said("aria-invalid") === "true") marks.push("invalid");
    if (el === (el.ownerDocument?.activeElement)) marks.push("focused");
    return marks;
  };

  const fileField = (el) => el.tagName === "INPUT" && (el.getAttribute("type") || "").toLowerCase() === "file";

  const hidden = (el) => {
    if (el.getAttribute && el.getAttribute("aria-hidden") === "true") return "gone";
    if (fileField(el)) return false;
    const styled = getComputedStyle(el);
    if (styled.display === "none" || styled.visibility === "hidden" || styled.opacity === "0") return "gone";
    const box = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!box || box.width < 1 || box.height < 1) return "flat";
    return false;
  };

  const rows = [];
  const keep = (row) => { rows.push(row); return row; };

  const HANDS = 'a[href], button, input, select, textarea, [contenteditable=""], [contenteditable="true"], [role="button"], [role="link"], [role="menuitem"], [role="checkbox"], [role="tab"], [role="textbox"], [role="combobox"]';

  const tuckedFiles = (el, depth, doc, host) => {
    const fields = fileField(el) ? [el] : el.querySelectorAll?.('input[type="file"]') || [];
    for (const field of fields) {
      if (count >= ceiling) { cut = true; return; }
      const ref = `e${++count}`;
      seen.set(ref, { el: field, host: host || null });
      keep({ ref, role: "file", depth, name: nameOf(field, doc, "file"), value: valueOf(field), marks: marksOf(field), url: "" });
    }
  };

  const walk = (node, depth, doc, host, quiet = false) => {
    if (count >= ceiling) { cut = true; return; }
    if (node.nodeType === 3) {
      if (quiet) return;
      const said = trim(node.textContent, TEXT);
      if (said && said.length > 1) keep({ role: "text", depth, text: said });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node;
    if (SKIP[tagOf(el)]) return;
    const out = hidden(el);
    if (out === "gone") return tuckedFiles(el, depth, doc, host);
    if (out === "flat") {
      if (el.shadowRoot) for (const kid of el.shadowRoot.childNodes) walk(kid, depth, doc, host, quiet);
      for (const kid of el.childNodes) walk(kid, depth, doc, host, quiet);
      return;
    }

    const role = roleOf(el);
    const shown = role && !(BORING[role] && !el.getAttribute("aria-label"));
    let deeper = depth;
    let hush = quiet;
    if (shown) {
      const ref = `e${++count}`;
      seen.set(ref, { el, host: host || null });
      const name = nameOf(el, doc, role);
      keep({
        ref, role, depth,
        name,
        value: valueOf(el),
        marks: marksOf(el),
        url: el.tagName === "A" ? trim(el.getAttribute("href") || "", TEXT) : ""
      });
      deeper = depth + 1;
      if (secretField(el)) return;
      if (name && NAMED_BY_TEXT[role] && trim(spoken(el), NAME) === name) {
        if (!el.querySelector?.(HANDS)) return;
        hush = true;
      }
    }

    if (el.shadowRoot) {
      for (const kid of el.shadowRoot.childNodes) walk(kid, deeper, doc, host, hush);
    }
    if (el.tagName === "IFRAME") {
      let inside = null;
      try { inside = el.contentDocument; } catch { inside = null; }
      if (!inside || !inside.body) { keep({ role: "text", depth: deeper, text: "(this frame is from another origin and cannot be read)" }); return; }
      walk(inside.body, deeper, inside, el);
      return;
    }
    for (const kid of el.childNodes) walk(kid, deeper, doc, host, hush);
  };

  const root = within ? document.querySelector(within) : document.body;
  if (!root) return { url: location.href, title: document.title, missing: within, rows: [] };
  walk(root, 0, document, null);

  return { url: location.href, title: trim(document.title, NAME), within, cut, rows };
}

export function sayPage(map) {
  if (!map || !map.rows) return "the page answered nothing";
  if (map.missing) return `nothing on this page matches ${map.missing}`;
  const head = `${map.title || "(untitled)"} — ${map.url}${map.within ? ` (inside ${map.within})` : ""}`;
  const lines = map.rows.map((r) => {
    const pad = "  ".repeat(Math.min(r.depth, 14));
    if (r.role === "text") return `${pad}- text: ${JSON.stringify(r.text)}`;
    const said = [r.role];
    if (r.name) said.push(`"${r.name}"`);
    if (r.value) said.push(`= "${r.value}"`);
    if (r.url) said.push(`→ ${r.url}`);
    if (r.marks?.length) said.push(`[${r.marks.join(" ")}]`);
    said.push(`[ref=${r.ref}]`);
    return `${pad}- ${said.join(" ")}`;
  });
  const tail = map.cut
    ? [`… cut at ${MAP_CEILING} elements — call browser_snapshot again with within: "<css selector>" to read one part of this page`]
    : [];
  return [head, "", ...lines, ...tail].join("\n");
}

export function reachRef(ref) {
  const seen = window.__hiveRefs;
  if (!seen) return { error: "no map of this page yet — browser_snapshot first" };
  const found = seen.get(ref);
  if (!found) return { error: `${ref} is not on the map — browser_snapshot again, the page may have changed` };
  const el = found.el || found;
  const host = found.host || null;
  if (!el.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
  el.scrollIntoView({ block: "center", inline: "center" });
  const box = el.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return { error: `${ref} is on the page but has no size, so it cannot be clicked` };
  const frame = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
  const said = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim().slice(0, 60);
  try { el.focus({ preventScroll: true }); } catch {}
  return {
    box: { x: frame.left + box.left, y: frame.top + box.top, w: box.width, h: box.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 },
    x: frame.left + box.left + box.width / 2,
    y: frame.top + box.top + box.height / 2,
    said, tag: el.tagName.toLowerCase(),
    kind: el.tagName === "SELECT" ? "select" : ""
  };
}

export async function glideToRef(ref, most) {
  const found = window.__hiveRefs?.get(ref);
  const el = found?.el || found;
  if (!el?.isConnected) return false;
  const middle = () => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; };
  let last = middle();
  el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  for (let left = most, still = 0; left > 0 && still < 3; left -= 30) {
    await new Promise((again) => setTimeout(again, 30));
    const now = middle();
    still = Math.abs(now - last) < 1 ? still + 1 : 0;
    last = now;
  }
  return true;
}

export function boxesOfRefs(most) {
  const out = [];
  for (const found of window.__hiveRefs?.values() || []) {
    const el = found.el || found;
    if (!el.isConnected || !/^(A|BUTTON|INPUT|TEXTAREA|SELECT|SUMMARY|H1|H2|H3)$|^\w+-/.test(el.tagName) && !el.hasAttribute("role")) continue;
    const box = el.getBoundingClientRect();
    const frame = found.host ? found.host.getBoundingClientRect() : { left: 0, top: 0 };
    const top = frame.top + box.top;
    if (box.width < 6 || box.height < 6 || top + box.height < 0 || top > innerHeight || box.height > innerHeight * .4) continue;
    out.push([frame.left + box.left, top, box.width, box.height].map(Math.round));
    if (out.length >= most) break;
  }
  return out;
}

export function chooseOption(ref, wanted) {
  const seen = window.__hiveRefs;
  if (!seen) return { error: "no map of this page yet — browser_snapshot first" };
  const found = seen.get(ref);
  if (!found) return { error: `${ref} is not on the map — browser_snapshot again` };
  const el = found.el || found;
  if (!el.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
  if (el.tagName !== "SELECT") return { error: `${ref} is a ${el.tagName.toLowerCase()}, not a dropdown — click it instead` };
  const said = String(wanted || "").trim().toLowerCase();
  const options = [...el.options];
  const pick = options.find((o) => (o.textContent || "").trim().toLowerCase() === said)
    || options.find((o) => (o.value || "").toLowerCase() === said)
    || options.find((o) => (o.textContent || "").trim().toLowerCase().includes(said));
  if (!pick) return { error: `"${wanted}" is not one of the options — ${options.map((o) => `"${(o.textContent || "").trim()}"`).join(", ")}` };
  el.value = pick.value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return { chose: (pick.textContent || pick.value).trim() };
}

export function markUpload(ref, many = false) {
  const seen = window.__hiveRefs;
  if (!seen) return { error: "no map of this page yet — browser_snapshot first" };
  const found = seen.get(ref);
  if (!found) return { error: `${ref} is not on the map — browser_snapshot again` };
  const el = found.el || found;
  if (!el.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
  const isFile = (one) => one?.tagName === "INPUT" && (one.getAttribute("type") || "").toLowerCase() === "file";
  const within = (root) => {
    if (!root?.querySelectorAll) return null;
    for (const one of root.querySelectorAll("*")) {
      if (isFile(one)) return one;
      const deeper = one.shadowRoot && within(one.shadowRoot);
      if (deeper) return deeper;
    }
    return null;
  };
  const file = isFile(el) ? el : isFile(el.control) ? el.control : within(el.shadowRoot) || within(el);
  delete window.__hiveUpload;
  if (!file) return { field: false, said: ref };
  if (many && !file.multiple) return { error: "this field takes one file at a time" };
  window.__hiveUpload = file;
  return { field: true, said: (file.getAttribute("name") || file.id || "the file field") };
}

export function forgetUpload() {
  delete window.__hiveUpload;
  return true;
}

export function fieldOf(ref) {
  const seen = window.__hiveRefs;
  if (!seen) return { error: "no map of this page yet — browser_snapshot first" };
  const found = seen.get(ref);
  if (!found) return { error: `${ref} is not on the map — browser_snapshot again` };
  const el = found.el || found;
  if (!el.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
  const type = el.tagName === "INPUT" ? (el.getAttribute("type") || "text").toLowerCase() : "";
  if (el.tagName === "SELECT") return { kind: "choice" };
  if (type === "file") return { kind: "file" };
  if (type === "checkbox" || type === "radio") return { kind: "tick", radio: type === "radio", on: !!el.checked };
  const role = el.getAttribute("role");
  if (role === "checkbox" || role === "switch" || role === "radio") return { kind: "tick", radio: role === "radio", on: el.getAttribute("aria-checked") === "true" };
  if (["date", "datetime-local", "month", "week", "time", "color", "range"].includes(type)) return { kind: "set" };
  return { kind: "text" };
}

export function setField(ref, value) {
  const found = window.__hiveRefs?.get(ref);
  const el = found?.el || found;
  if (!el?.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
  const view = el.ownerDocument.defaultView;
  Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value").set.call(el, String(value));
  el.dispatchEvent(new view.Event("input", { bubbles: true, composed: true }));
  el.dispatchEvent(new view.Event("change", { bubbles: true }));
  if (value && !el.value) return { error: `"${value}" is not a value this ${el.type} field takes — it wants ${{ date: "2026-12-31", "datetime-local": "2026-12-31T09:30", month: "2026-12", week: "2026-W53", time: "09:30", color: "#aabbcc" }[el.type] || "a number"}` };
  return { said: el.value };
}

export function selectField(ref) {
  const found = window.__hiveRefs?.get(ref);
  const el = found?.el || found;
  (el?.ownerDocument || document).execCommand("selectAll");
  return true;
}

export function endsOfDrag(from, to) {
  const seen = window.__hiveRefs;
  if (!seen) return { error: "no map of this page yet — browser_snapshot first" };
  const ends = [];
  for (const ref of [from, to]) {
    const found = seen.get(ref);
    if (!found) return { error: `${ref} is not on the map — browser_snapshot again` };
    const el = found.el || found;
    if (!el.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    ends.push({ ref, el, host: found.host || null });
  }
  const spots = ends.map(({ ref, el, host }) => {
    const box = el.getBoundingClientRect();
    const frame = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
    const said = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60);
    return { ref, x: frame.left + box.left + box.width / 2, y: frame.top + box.top + box.height / 2, w: box.width, h: box.height, said, tag: el.tagName.toLowerCase() };
  });
  const off = spots.find((one) => one.w < 1 || one.h < 1 || one.x < 0 || one.y < 0 || one.x > innerWidth || one.y > innerHeight);
  if (off) return { error: `${off.ref} is off the screen while the other end is on it — make the page bigger with browser_resize and try again` };
  return { from: spots[0], to: spots[1] };
}

export function boxOnPage(ref) {
  const found = window.__hiveRefs?.get(ref);
  if (!found) return { error: `${ref} is not on the map — browser_snapshot first` };
  const el = found.el || found;
  if (!el.isConnected) return { error: `${ref} left the page — browser_snapshot again` };
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
  const box = el.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return { error: `${ref} has no size on the page, so there is nothing to photograph` };
  const frame = found.host ? found.host.getBoundingClientRect() : { left: 0, top: 0 };
  return { x: frame.left + box.left + scrollX, y: frame.top + box.top + scrollY, w: box.width, h: box.height };
}

export function lookFor(text, gone) {
  const said = String(text || "").toLowerCase();
  const here = (document.body.innerText || "").toLowerCase().includes(said);
  return { here, done: gone ? !here : here };
}
