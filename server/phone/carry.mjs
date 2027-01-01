export const MOVES_FROM = 12;
export const REACH = 28;
const FLIES_MS = 260;
const SIDE = 28;

export const sideways = (dx) => Math.max(-SIDE, Math.min(SIDE, dx * .3));

export const isMoved = (from, at) => Math.hypot(at.x - from.x, at.y - from.y) >= MOVES_FROM;

export const isOver = ({ from, at, line }) => at.y >= line - REACH && Math.hypot(at.x - from.x, at.y - from.y) >= REACH;

export function createCarry({ box, target, says, feel = () => {}, still = () => false }) {
  const [held, hint] = box.children;
  const root = box.ownerDocument.documentElement;
  let on = null;

  const place = (x, y) => { held.style.translate = `${Math.round(x)}px ${Math.round(y)}px`; };

  function paint() {
    box.classList.toggle("moved", on.moved);
    box.classList.toggle("over", on.over);
    root.classList.toggle("carrying", on.moved);
    target.classList.toggle("hot", on.over);
    hint.textContent = on.moved ? says(on.over) : "";
  }

  function clear() {
    if (!on) return;
    on.row.classList.remove("slot");
    on = null;
    root.classList.remove("carrying");
    target.classList.remove("hot");
    box.className = "carry";
    held.replaceChildren();
    held.removeAttribute("style");
    hint.textContent = "";
  }

  const flown = (run) => (still() ? run() : setTimeout(run, FLIES_MS));

  function flyBack(done) {
    box.classList.add("flying");
    on.over = false;
    on.moved = false;
    paint();
    place(0, 0);
    flown(() => { clear(); done(); });
  }

  function flyIn(done) {
    const { row } = on;
    const card = held.getBoundingClientRect();
    const eye = target.getBoundingClientRect();
    const { x, y } = on.shift;
    box.classList.add("flying", "in");
    place(x + eye.left + eye.width / 2 - card.left - card.width / 2, y + eye.top + eye.height / 2 - card.top - card.height / 2);
    if (!still()) row.animate([{ height: `${row.offsetHeight}px` }, { height: "0px", paddingBlock: "0px" }], { duration: FLIES_MS, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "forwards" });
    flown(() => { clear(); done(); });
  }

  return {
    get on() { return !!on; },

    take(row, from) {
      const frame = box.getBoundingClientRect();
      const was = row.getBoundingClientRect();
      const card = row.cloneNode(true);
      card.removeAttribute("data-key");
      held.replaceChildren(card);
      held.style.cssText = `left: ${was.left - frame.left}px; top: ${was.top - frame.top}px; width: ${was.width}px`;
      row.classList.add("slot");
      on = { row, from, shift: { x: 0, y: 0 }, moved: false, over: false };
      box.getBoundingClientRect();
      box.classList.add("on");
    },

    move(at) {
      if (!on) return;
      const { from } = on;
      on.moved ||= isMoved(from, at);
      if (!on.moved) return;
      on.shift = { x: sideways(at.x - from.x), y: at.y - from.y };
      place(on.shift.x, on.shift.y);
      const over = isOver({ from, at, line: target.getBoundingClientRect().top });
      if (over && !on.over) feel("pick");
      on.over = over;
      paint();
    },

    drop({ lost = false, onStill, onBack, onIn }) {
      if (!on) return;
      if (lost) return flyBack(onBack);
      if (!on.moved) { clear(); return onStill(); }
      return on.over ? flyIn(onIn) : flyBack(onBack);
    }
  };
}
