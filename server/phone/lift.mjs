const EDGE = 16;
const GAP = 12;
const MENU_WIDE = 260;
const ROW = 52;
const LEAVES_MS = 200;

export function placeLift({ from, natural, rows, room, top = 0 }) {
  const menu = rows * ROW;
  const most = Math.max(96, room.height - top - menu - GAP - EDGE * 2);
  const height = Math.min(natural, most);
  const lowest = room.height - EDGE - menu - GAP - height;
  const y = Math.max(top + EDGE, Math.min(from.y, lowest));
  return { y, height, menu: y + height + GAP, cut: natural > most };
}

export function createLift({ box, t, raised, feel = () => {}, still = () => false }) {
  const [veil, held, menu] = box.children;
  let open = null;

  const rowAt = ({ x, y }) => {
    const on = box.ownerDocument.elementFromPoint(x, y)?.closest("button");
    return on && menu.contains(on) ? on : null;
  };

  function light(row) {
    for (const one of menu.children) {
      const lit = one === row;
      if (lit && !one.classList.contains("lit")) feel("pick");
      one.classList.toggle("lit", lit);
    }
  }

  function close() {
    if (!open) return;
    const { source, back, gone } = open;
    open = null;
    box.classList.remove("on", "rest");
    box.inert = true;
    const done = () => {
      source.classList.remove("lifted");
      gone();
      if (open) return;
      held.replaceChildren();
      menu.replaceChildren();
    };
    if (still()) done();
    else setTimeout(done, LEAVES_MS);
    held.style.transform = back;
    box.ownerDocument.removeEventListener("keydown", onKey, true);
  }

  function onKey(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close();
  }

  function fill(rows) {
    menu.replaceChildren(...rows.map(({ label: says, icon = "", run = () => {}, danger = false, then = null }) => {
      const row = box.ownerDocument.createElement("button");
      row.type = "button";
      row.className = danger ? "danger" : "";
      row.innerHTML = `<span></span>${icon}`;
      row.firstChild.textContent = raised(t(says));
      row.onclick = () => {
        feel("tap");
        if (then) { fill(then); return; }
        close();
        run();
      };
      return row;
    }));
  }

  veil.onclick = close;

  return {
    get on() { return !!open; },
    close,
    over: (at) => { if (open) light(rowAt(at)); },
    drop(at) {
      const row = open && rowAt(at);
      if (row) row.click();
      else box.classList.add("rest");
      return !!row;
    },
    show({ card, source, rows, pad = { x: 0, y: 0 }, end = false, top = 0, foot = 0, label = "", gone = () => {} }) {
      if (open) close();
      const frame = box.getBoundingClientRect();
      const was = source.getBoundingClientRect();
      const from = { x: was.left - frame.left - pad.x, y: was.top - frame.top - pad.y };
      box.setAttribute("aria-label", label);
      held.replaceChildren(card);
      held.style.cssText = `left: ${from.x}px; width: ${was.width + pad.x * 2}px`;
      const { y, height, menu: under, cut } = placeLift({ from, natural: held.offsetHeight, rows: rows.length, room: { height: frame.height - foot }, top });
      held.style.top = `${y}px`;
      card.style.maxHeight = `${height}px`;
      held.classList.toggle("cut", cut);
      const back = `translateY(${Math.round(from.y - y)}px)`;
      held.style.transform = back;
      menu.style.top = `${under}px`;
      menu.style.width = `${MENU_WIDE}px`;
      menu.classList.toggle("end", end);
      fill(rows);
      source.classList.add("lifted");
      open = { source, back, gone };
      box.inert = false;
      box.getBoundingClientRect();
      box.classList.add("on");
      held.style.transform = "";
      box.ownerDocument.addEventListener("keydown", onKey, true);
      menu.focus({ preventScroll: true });
    }
  };
}
