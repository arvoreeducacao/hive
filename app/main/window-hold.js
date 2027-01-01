const EVERY_MS = 8;

const LONGEST_MS = 60000;

function windowHold({ screen, onDoubleClick = () => "" }) {
  let held = null;

  function drop(win = held?.win) {
    if (!held || held.win !== win) return;
    clearInterval(held.beat);
    clearTimeout(held.end);
    held = null;
  }

  function follow() {
    const { win, from, at } = held;
    if (win.isDestroyed()) return drop();
    const now = screen.getCursorScreenPoint();
    const x = at.x + now.x - from.x;
    const y = at.y + now.y - from.y;
    if (x === held.x && y === held.y) return;
    Object.assign(held, { x, y });
    win.setPosition(x, y);
  }

  function take(win, by = { x: 0, y: 0 }) {
    drop();
    if (!win || win.isDestroyed() || win.isFullScreen()) return false;
    const [x, y] = win.getPosition();
    const now = screen.getCursorScreenPoint();
    const from = { x: now.x - (Math.round(Number(by?.x)) || 0), y: now.y - (Math.round(Number(by?.y)) || 0) };
    held = { win, from, at: { x, y }, x, y, beat: setInterval(follow, EVERY_MS), end: setTimeout(() => drop(win), LONGEST_MS) };
    follow();
    return true;
  }

  function twice(win) {
    drop();
    if (!win || win.isDestroyed() || win.isFullScreen()) return;
    const asked = onDoubleClick();
    if (asked === "None") return;
    if (asked === "Minimize") win.minimize();
    else if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }

  return { take, drop, twice };
}

module.exports = { EVERY_MS, LONGEST_MS, windowHold };
