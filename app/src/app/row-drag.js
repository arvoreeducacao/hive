const DRAG_STARTS_AT = 4;

function dragRow({ row, rows, down, done }) {
  const from = rows.indexOf(row);
  if (from < 0 || rows.length < 2) return;
  const boxes = rows.map((one) => one.getBoundingClientRect());
  const last = boxes.length - 1;
  let to = from;
  const middle = (at) => boxes[at].top + boxes[at].height / 2;
  const move = (ev) => {
    const wanted = ev.clientY - down.clientY;
    if (!row.classList.contains("moving") && Math.abs(wanted) < DRAG_STARTS_AT) return;
    row.classList.add("moving");
    const by = Math.max(boxes[0].top - boxes[from].top, Math.min(boxes[last].bottom - boxes[from].bottom, wanted));
    row.style.transform = `translateY(${by}px)`;
    const top = boxes[from].top + by;
    const bottom = boxes[from].bottom + by;
    to = from;
    while (to < last && bottom > middle(to + 1)) to += 1;
    while (to > 0 && top < middle(to - 1)) to -= 1;
    rows.forEach((one, at) => {
      if (one === row) return;
      const shift = at > from && at <= to ? -boxes[from].height : at < from && at >= to ? boxes[from].height : 0;
      one.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    row.classList.remove("moving");
    for (const one of rows) one.style.transform = "";
    if (to !== from) done(to);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}

export { dragRow };
