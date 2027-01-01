(() => {
  const KEY = "hive.entry";
  const VERSION = 1;
  const PLAIN_VAR = /^data-[a-z-]+$/;
  const SVG = "http://www.w3.org/2000/svg";
  const SHAPES = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "use"]);
  const SHAPE_ATTRS = /^(?:viewBox|d|width|height|x|y|x1|x2|y1|y2|r|cx|cy|rx|ry|points|transform|opacity|pathLength|fill|fill-rule|clip-rule|fill-opacity|stroke|stroke-[a-z]+|href|preserveAspectRatio)$/;
  const FETCHES = /url\((?!\s*["']?(?:data:|#))/i;

  const root = document.documentElement;
  const number = (value) => (Number.isFinite(value) ? value : 0);

  function saved() {
    if (new URLSearchParams(location.search).get("seat")) return null;
    try {
      if (localStorage.getItem("hive.look") !== "cell") return null;
      const plan = JSON.parse(localStorage.getItem(KEY) || "null");
      return plan?.v === VERSION && plan.w > 0 && plan.h > 0 && Array.isArray(plan.marks) && Array.isArray(plan.sheets) ? plan : null;
    } catch { return null; }
  }

  function wear({ page = {}, body = {}, css = "" }) {
    root.style.cssText = String(page.style || "");
    for (const [name, value] of Object.entries(page.data || {})) if (PLAIN_VAR.test(name)) root.setAttribute(name, String(value));
    document.body.style.cssText = String(body.style || "");
    for (const name of body.classes || []) document.body.classList.add(String(name));
    if (!css) return;
    const sheet = document.createElement("style");
    sheet.id = "entry-theme";
    sheet.textContent = String(css);
    document.head.append(sheet);
  }

  function put(tag, box, dressed = {}) {
    const el = document.createElement(tag);
    const { style } = el;
    style.left = `${number(box.x)}px`;
    style.top = `${number(box.y)}px`;
    style.width = `${number(box.w)}px`;
    style.height = `${number(box.h)}px`;
    for (const [name, value] of Object.entries(dressed)) if (!FETCHES.test(value)) style.setProperty(name, String(value));
    return el;
  }

  function shape([tag, attrs, kids] = []) {
    if (!SHAPES.has(tag)) return null;
    const el = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (!SHAPE_ATTRS.test(name) || (name === "href" && !String(value).startsWith("#"))) continue;
      el.setAttribute(name, String(value));
    }
    for (const kid of kids || []) {
      const made = shape(kid);
      if (made) el.append(made);
    }
    return el;
  }

  function mark(one) {
    const el = put("span", one, one.css);
    el.entryMark = one;
    el.className = `entry-mark${one.text === undefined ? "" : " says"}`;
    if (one.text !== undefined) el.textContent = one.text;
    if (one.svg) {
      const made = shape(one.svg);
      if (made) el.append(made);
    }
    return el;
  }

  const bars = (widths) => widths.map((width) => {
    const el = document.createElement("i");
    el.className = "kp-sk";
    el.style.width = `${width}%`;
    return el;
  });

  function said(widths) {
    const el = document.createElement("span");
    el.className = "wait-said";
    el.append(...bars(widths));
    return el;
  }

  function mine(kind) {
    const el = document.createElement("i");
    el.className = `kp-sk wait-mine${kind}`;
    return el;
  }

  function talk() {
    const el = document.createElement("div");
    el.className = "kp-wait wait-talk";
    el.dataset.wait = "talk";
    el.style.setProperty("--wait-in", "-1000ms");
    el.style.setProperty("--wait-at", `${-Math.round(performance.now() % 1600)}ms`);
    el.append(mine(""), said([88, 94, 52]), mine(" short"), said([76, 91, 61]));
    return el;
  }

  function stretched(plan, width, height) {
    const right = Math.max(0, ...plan.sheets.map((one) => one.x + one.w));
    const left = Math.min(right, ...plan.sheets.map((one) => one.x));
    const bottom = Math.max(0, ...plan.sheets.map((one) => one.y + one.h));
    const top = Math.min(bottom, ...plan.sheets.map((one) => one.y));
    const wide = right > left ? Math.max(.1, (right - left + width - plan.w) / (right - left)) : 1;
    const tall = bottom > top ? Math.max(.1, (bottom - top + height - plan.h) / (bottom - top)) : 1;
    const placed = (one, box, from) => {
      const spans = !one.svg && one.w > from.w / 2;
      const toTheRight = one.x + one.w / 2 > from.x + from.w / 2;
      return {
        ...one,
        x: one.x - from.x + (toTheRight && !spans ? box.w - from.w : 0),
        y: one.y - from.y + (one.y + one.h / 2 > from.y + from.h / 2 ? box.h - from.h : 0),
        w: spans ? Math.max(0, one.w + box.w - from.w) : one.w
      };
    };
    return {
      marks: plan.marks.map((one) => (one.foot ? { ...one, y: one.y + height - plan.h } : one)),
      sheets: plan.sheets.map((one) => {
        const box = { ...one, x: left + (one.x - left) * wide, y: top + (one.y - top) * tall, w: one.w * wide, h: one.h * tall };
        const wait = one.wait ? { ...one.wait, x: one.wait.x - one.x, y: one.wait.y - one.y, w: one.wait.w + box.w - one.w, h: one.wait.h + box.h - one.h } : null;
        return { ...box, wait, marks: (one.marks || []).map((each) => placed(each, box, one)) };
      })
    };
  }

  function draw(plan, width, height) {
    const veil = document.createElement("div");
    veil.id = "entry";
    veil.setAttribute("aria-hidden", "true");
    const fit = stretched(plan, width, height);
    for (const one of fit.sheets) {
      const sheet = put("div", one, one.css);
      sheet.className = "entry-sheet";
      if (one.wait) {
        const wait = put("div", one.wait, { "padding-inline": `${number(one.wait.pad)}px` });
        wait.className = "entry-wait";
        wait.append(talk());
        sheet.append(wait);
      }
      sheet.append(...one.marks.map(mark));
      veil.append(sheet);
    }
    veil.append(...fit.marks.map(mark));
    return veil;
  }

  const veil = () => document.getElementById("entry");

  function lift() {
    veil()?.remove();
    document.getElementById("entry-theme")?.remove();
    delete root.dataset.entering;
  }

  function paint() {
    const plan = saved();
    if (!plan) return;
    try {
      wear(plan);
      document.body.prepend(draw(plan, innerWidth, innerHeight));
      root.dataset.entering = "";
    } catch {
      lift();
    }
  }

  window.hiveEntry = { KEY, VERSION, SHAPES: [...SHAPES], SHAPE_ATTRS, draw, lift, paint, stretched, veil };
})();
