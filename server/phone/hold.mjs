export const HOLD_MS = 280;
const SLIP = 10;

const spot = ({ clientX, clientY }) => ({ x: clientX, y: clientY });

export function whenHeld(root, { find, start, move = () => {}, end = () => {}, ms = HOLD_MS, host = globalThis }) {
  let wait = null;
  let from = null;
  let held = null;

  const mark = (on) => host.document?.documentElement.classList.toggle("holding", on);

  const forget = () => { host.clearTimeout(wait); wait = null; };

  const take = (on) => {
    wait = null;
    held = on;
    mark(true);
    start(on, from);
  };

  root.addEventListener("touchstart", (event) => {
    forget();
    if (held) return;
    const on = event.touches.length === 1 && find(event.target);
    if (!on) return;
    from = spot(event.touches[0]);
    host.dispatchEvent(new host.Event("itemhold"));
    wait = host.setTimeout(() => take(on), ms);
  }, { passive: true });

  root.addEventListener("touchmove", (event) => {
    const at = spot(event.touches[0]);
    if (!held) {
      if (wait && Math.hypot(at.x - from.x, at.y - from.y) > SLIP) forget();
      return;
    }
    if (event.cancelable) event.preventDefault();
    move(held, at, from);
  }, { passive: false });

  const letGo = (event) => {
    forget();
    if (!held) return;
    const on = held;
    held = null;
    mark(false);
    if (event.cancelable) event.preventDefault();
    end(on, spot(event.changedTouches[0]), { lost: event.type === "touchcancel" });
  };
  root.addEventListener("touchend", letGo, { passive: false });
  root.addEventListener("touchcancel", letGo, { passive: false });

  root.addEventListener("contextmenu", (event) => {
    const on = find(event.target);
    if (!on) return;
    event.preventDefault();
    if (held || wait || event.pointerType === "touch") return;
    from = spot(event);
    start(on, from);
    end(on, from, { lost: false });
  });
}
