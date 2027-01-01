const STEP_MS = 44;

const DRAIN_MS = 240;

const HOLD_MS = 220;

const FADE_MS = 280;

const TIDY_MS = 420;

const SOLID = "pre, code, svg, math, .md-codebox, .sv-stamp";

function wordsDue(pending, waited) {
  const want = Math.max(1, Math.ceil(pending.length * (STEP_MS / DRAIN_MS)));
  if (want >= pending.length) {
    if (waited >= HOLD_MS) return pending.length;
    const last = pending.search(/\s\S*$/);
    return last < 0 ? 0 : last + 1;
  }
  const rest = pending.slice(want).search(/\s/);
  if (rest >= 0) return want + rest + 1;
  return waited >= HOLD_MS ? pending.length : 0;
}

function lettersIn(el) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const found = [];
  let total = 0;
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const size = node.data.length;
    if (size) found.push({ node, from: total, to: total + size });
    total += size;
  }
  return { found, total };
}

function inkFresh(el, marks, now) {
  const { found, total } = lettersIn(el);
  const alive = marks.filter((one) => now - one.at < FADE_MS && one.from < total);
  if (!alive.length) return total;
  const oldest = alive[0].from;
  for (let at = found.length - 1; at >= 0; at -= 1) {
    const { node, from, to } = found[at];
    if (to <= oldest) break;
    if (node.parentElement?.closest(SOLID)) continue;
    for (let i = alive.length - 1; i >= 0; i -= 1) {
      const start = Math.max(from, alive[i].from) - from;
      const end = Math.min(to, alive[i].to) - from;
      if (end <= start || !node.data.slice(start, end).trim()) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      const span = document.createElement("span");
      span.className = "cell-ink";
      span.style.animationDelay = `${Math.round(alive[i].at - now)}ms`;
      range.surroundContents(span);
    }
  }
  return total;
}

function dryInk(el) {
  for (const span of el.querySelectorAll(".cell-ink")) {
    const parent = span.parentNode;
    span.replaceWith(...span.childNodes);
    parent.normalize();
  }
}

function inked(ink, el, now) {
  const { total } = lettersIn(el);
  if (total > ink.seen) ink.marks.push({ from: ink.seen, to: total, at: now });
  ink.seen = Math.max(ink.seen, total);
  ink.marks = ink.marks.filter((one) => now - one.at < FADE_MS);
  inkFresh(el, ink.marks, now);
  clearTimeout(ink.tidy);
  ink.tidy = setTimeout(() => dryInk(el), TIDY_MS);
}

const freshInk = () => ({ seen: 0, marks: [], tidy: 0 });

export { STEP_MS, dryInk, freshInk, inked, wordsDue };
