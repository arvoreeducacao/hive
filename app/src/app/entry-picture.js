const PASS_OVER = ".sv:not(.sv-draft) > .sv-scroll, .sv-wait, .sv-jump-anchor, .cp-place, .cell-sky, script, style, [hidden]";

const MARKS_MOST = 600;

const PAINTED = ["background-color", "background-image", "background-size", "background-position", "background-repeat", "border-radius", "box-shadow", "mask-image", "mask-size", "mask-position", "mask-repeat"];

const PLAIN = new Set(["", "none", "auto", "normal", "0px", "0% 0%", "repeat", "rgba(0, 0, 0, 0)"]);

const SIDES = ["top", "right", "bottom", "left"];

const SHAPES = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "use"]);

const SHAPE_ATTRS = ["viewBox", "d", "width", "height", "x", "y", "x1", "x2", "y1", "y2", "r", "cx", "cy", "rx", "ry", "points", "transform", "opacity", "pathLength", "fill-rule", "clip-rule", "href", "preserveAspectRatio"];

const INKED = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"];

const round = (n) => Math.round(n * 100) / 100;

const boxOf = ({ left, top, width, height }) => ({ x: round(left), y: round(top), w: round(width), h: round(height) });

function overlap(one, other) {
  const left = Math.max(one.left, other.left);
  const top = Math.max(one.top, other.top);
  const right = Math.min(one.right, other.right);
  const bottom = Math.min(one.bottom, other.bottom);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

const holds = (clip, box) => box.left >= clip.left - 1 && box.right <= clip.right + 1 && box.top >= clip.top - 1 && box.bottom <= clip.bottom + 1;

function paintOf(seen) {
  const css = {};
  for (const name of PAINTED) {
    const value = seen.getPropertyValue(name);
    if (!PLAIN.has(value)) css[name] = value;
  }
  for (const side of SIDES) {
    const width = seen.getPropertyValue(`border-${side}-width`);
    if (parseFloat(width) > 0) css[`border-${side}`] = `${width} ${seen.getPropertyValue(`border-${side}-style`)} ${seen.getPropertyValue(`border-${side}-color`)}`;
  }
  return css;
}

const shows = (css) => !!(css["background-color"] || css["background-image"] || css["box-shadow"] || SIDES.some((side) => css[`border-${side}`]));

function wordsOf(seen, box) {
  const css = { font: seen.font, color: seen.color, "line-height": `${round(box.height)}px` };
  if (seen.letterSpacing !== "normal") css["letter-spacing"] = seen.letterSpacing;
  if (seen.textTransform !== "none") css["text-transform"] = seen.textTransform;
  return css;
}

function shapeOf(el) {
  const tag = el.tagName.toLowerCase();
  if (!SHAPES.has(tag)) return null;
  const attrs = {};
  for (const name of SHAPE_ATTRS) if (el.hasAttribute(name)) attrs[name] = el.getAttribute(name);
  if (tag !== "svg" && tag !== "g") {
    const seen = getComputedStyle(el);
    for (const name of INKED) if (seen.getPropertyValue(name)) attrs[name] = seen.getPropertyValue(name);
  }
  return [tag, attrs, [...el.children].map(shapeOf).filter(Boolean)];
}

const saidBy = (content, el) => {
  const asked = /^attr\(([\w-]+)\)$/.exec(content);
  if (asked) return el.getAttribute(asked[1]) || "";
  return /^"(.*)"$/s.exec(content)?.[1] || "";
};

function readPseudo(el, which, box, seen, opacity, add) {
  const its = getComputedStyle(el, which);
  if (its.content === "none" || its.content === "normal" || its.display === "none" || Number(its.zIndex) < 0) return;
  const o = opacity * Number(its.opacity || 1);
  const width = parseFloat(its.width);
  const height = parseFloat(its.height);
  const said = saidBy(its.content, el);
  if (its.position === "absolute") {
    const css = paintOf(its);
    if (!(width > 0 && height > 0) || !shows(css) || its.offsetPath !== "none") return;
    const left = box.left + parseFloat(seen.borderLeftWidth) + (parseFloat(its.left) || 0);
    const top = box.top + parseFloat(seen.borderTopWidth) + (parseFloat(its.top) || 0);
    return add({ left, top, right: left + width, bottom: top + height, width, height }, o, { css });
  }
  if (!said || which !== "::after" || !(width > 0)) return;
  const last = [...el.children].map((kid) => kid.getBoundingClientRect()).filter((one) => one.width).at(-1);
  const left = last ? last.right + (parseFloat(seen.columnGap) || 0) : box.left + parseFloat(seen.paddingLeft);
  const top = box.top + (box.height - height) / 2;
  const at = { left, top, right: left + width, bottom: top + height, width, height };
  add(at, o, { css: wordsOf(its, at), text: said });
}

function readWords(node, el, clip, seen, opacity, add) {
  const text = node.textContent.replace(/\s+/g, " ").trim();
  if (!text) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  const whole = range.getBoundingClientRect();
  const line = range.getClientRects()[0];
  if (!line || !whole.width) return;
  const right = Math.min(whole.right, clip.right, el.getBoundingClientRect().right);
  const box = { left: whole.left, top: line.top, right, bottom: line.bottom, width: right - whole.left, height: line.height };
  if (box.width < 1) return;
  const first = getComputedStyle(el, "::first-letter").textTransform === "uppercase";
  add(box, opacity, { css: wordsOf(seen, box), text: first ? text.charAt(0).toUpperCase() + text.slice(1) : text, spare: whole.right <= right + 1 });
}

function readBox(el, clip, opacity, add, outermost = false) {
  if (el.matches(PASS_OVER)) return;
  const seen = getComputedStyle(el);
  const o = outermost ? 1 : opacity * Number(seen.opacity || 1);
  if (seen.display === "none" || seen.visibility === "hidden" || o < .02) return;
  const box = el.getBoundingClientRect();
  if (el.tagName.toLowerCase() === "svg") {
    const svg = box.width && holds(clip, box) ? shapeOf(el) : null;
    if (svg) add(box, o, { css: { color: seen.color, fill: seen.fill, stroke: seen.stroke, "stroke-width": seen.strokeWidth, "stroke-linecap": seen.strokeLinecap, "stroke-linejoin": seen.strokeLinejoin }, svg });
    return;
  }
  if (box.width > 0 && box.height > 0 && holds(clip, box)) {
    const css = paintOf(seen);
    if (shows(css)) add(box, o, { css });
    readPseudo(el, "::before", box, seen, o, add);
  }
  const cuts = seen.display !== "contents" && (seen.overflowX !== "visible" || seen.overflowY !== "visible");
  const inner = cuts ? overlap(clip, box) : clip;
  if (el.tagName === "TEXTAREA") {
    if (el.value || !el.placeholder) return;
    const left = box.left + parseFloat(seen.paddingLeft) + parseFloat(seen.borderLeftWidth);
    const top = box.top + parseFloat(seen.paddingTop) + parseFloat(seen.borderTopWidth);
    const height = parseFloat(seen.lineHeight) || parseFloat(seen.fontSize) * 1.4;
    const at = { left, top, right: box.right, bottom: top + height, width: box.right - left, height };
    return add(at, o, { css: { ...wordsOf(seen, at), color: getComputedStyle(el, "::placeholder").color }, text: el.placeholder });
  }
  for (const node of el.childNodes) {
    if (node.nodeType === 3) readWords(node, el, inner, seen, o, add);
    else if (node.nodeType === 1) readBox(node, inner, o, add);
  }
  if (box.width > 0 && box.height > 0 && holds(clip, box)) readPseudo(el, "::after", box, seen, o, add);
}

function marksOf(el, clip, dress = (one) => one) {
  const marks = [];
  readBox(el, clip, 1, (box, o, { css, text, svg, spare }) => {
    if (marks.length >= MARKS_MOST) return;
    const one = { ...boxOf(spare ? { ...box, width: box.width + 2 } : box), css: o < .995 ? { ...css, opacity: String(round(o)) } : css };
    if (text !== undefined) one.text = text;
    if (svg) one.svg = svg;
    marks.push(dress(one));
  }, true);
  return marks;
}

function waitOf(tile) {
  const host = tile.matches(".draft") ? null : tile.querySelector(".well > .sv");
  if (!host) return null;
  const box = host.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  let wait = host.querySelector(":scope > .sv-wait");
  const lent = !wait;
  if (lent) {
    wait = document.createElement("div");
    wait.className = "sv-wait";
    host.querySelector(":scope > .sv-scroll")?.after(wait);
  }
  const scroll = host.querySelector(":scope > .sv-scroll");
  const pad = getComputedStyle(wait).paddingLeft;
  if (lent) wait.remove();
  return { ...boxOf(box), h: round(scroll ? Math.max(0, scroll.getBoundingClientRect().bottom - box.top) : box.height), pad: round(parseFloat(pad) || 0) };
}

function pictureOf({ rails, wall, width, height }) {
  const page = { left: 0, top: 0, right: width, bottom: height, width, height };
  const marks = rails.filter(Boolean).flatMap((el) => marksOf(el, page, (one) => (el.id === "cell-rail" && one.y > height / 2 ? { ...one, foot: true } : one)));
  const frame = wall.getBoundingClientRect();
  const sheets = [...wall.querySelectorAll(":scope > .tile")].map((tile) => {
    const box = tile.getBoundingClientRect();
    if (box.width < 40 || box.height < 40 || box.right <= frame.left || box.left >= frame.right) return null;
    const [own, ...inside] = marksOf(tile, box);
    return { ...boxOf(box), css: own?.css || {}, wait: waitOf(tile), marks: inside };
  }).filter(Boolean).slice(0, 12);
  return { w: width, h: height, marks, sheets };
}

export { marksOf, pictureOf };
