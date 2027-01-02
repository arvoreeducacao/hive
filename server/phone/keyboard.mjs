import { isTap } from "./swipe.mjs";

export const KEYBOARD_FLOOR = 80;
export const SETTLES_MS = 700;

const FIELD = 'textarea, [contenteditable="true"], input:not([type]), input:is([type="text"], [type="search"], [type="email"], [type="url"], [type="tel"], [type="number"], [type="password"])';

export const isField = (el) => !!el?.matches?.(FIELD);

export function fieldAt(target) {
  const around = target?.closest?.("button, a") ? null : target?.closest?.("label");
  const field = target?.closest?.(FIELD) || around?.control;
  return isField(field) && !field.disabled && !field.readOnly ? field : null;
}

export function createTaps({ active, now = () => Date.now(), asks }) {
  const spot = ({ clientX, clientY }) => ({ x: clientX, y: clientY, at: now() });
  let down = null;
  let field = null;
  return {
    starts(event) {
      field = null;
      down = event.touches.length === 1 && fieldAt(event.target) ? spot(event.touches[0]) : null;
    },
    ends(event) {
      const on = down && isTap(down, spot(event.changedTouches[0])) ? fieldAt(event.target) : null;
      const again = !!on && active() === on;
      field = on && asks(on, again) ? on : null;
      if (field && again) field.blur();
    },
    presses(event) {
      if (field && fieldAt(event.target) === field) event.preventDefault();
    },
    clicks(event) {
      const on = field;
      field = null;
      if (!on || fieldAt(event.target) !== on) return;
      event.preventDefault();
      on.focus({ preventScroll: true });
    }
  };
}

const SHUT = { typing: false, height: 0, top: 0 };

export function createKeyboard({ measure, onRoom, recall = () => 0, remember = () => {}, now = () => Date.now() }) {
  let room = SHUT;
  let guessed = "";
  let until = 0;
  let asked = null;

  function take(next) {
    if (next.typing === room.typing && next.height === room.height && next.top === room.top) return;
    room = next;
    if (room.typing) asked = null;
    onRoom(room);
  }

  function guess(what, next) {
    guessed = what;
    until = now() + SETTLES_MS;
    take(next);
  }

  function fit() {
    const { full, height, top, scale } = measure();
    const up = scale < 1.01 && full - height > KEYBOARD_FLOOR;
    if (guessed && guessed !== (up ? "up" : "away") && now() < until) return;
    if (guessed === "up" && !up) remember(full, 0);
    guessed = "";
    if (up) remember(full, Math.round(full - height));
    take(up ? { typing: true, height: Math.round(height), top: Math.round(top) } : SHUT);
  }

  return {
    fit,
    get up() { return room.typing; },
    asks(field, active) {
      if (room.typing || (active && asked === field)) return false;
      asked = field;
      return true;
    },
    leaves() {
      if (!room.typing) return false;
      guess("away", SHUT);
      return true;
    },
    comes() {
      if (room.typing) return false;
      guessed = "";
      fit();
      const { full } = measure();
      const tall = room.typing ? 0 : recall(full);
      if (!tall || tall >= full) return false;
      guess("up", { typing: true, height: full - tall, top: 0 });
      return true;
    }
  };
}

export function createHeights({ read, write, field }) {
  const tall = read();
  const ofField = (full) => `${full} ${field()}`;
  return {
    recall: (full) => tall[ofField(full)] ?? tall[full] ?? 0,
    remember(full, height) {
      if (tall[ofField(full)] === height && tall[full] === height) return;
      tall[ofField(full)] = height;
      tall[full] = height;
      if (!height) for (const one of Object.keys(tall)) if (one.startsWith(`${full} `)) tall[one] = 0;
      write(tall);
    }
  };
}

export function createPlace({ thread, foot, sticks, toTheEnd }) {
  let seat = "";
  let top = 0;
  let room = 0;

  const roomNow = () => thread.clientHeight - foot();

  return {
    moved() { return roomNow() !== room; },
    scrolled(id) {
      seat = id;
      room = roomNow();
      top = thread.scrollTop;
    },
    resized(id) {
      const next = roomNow();
      if (sticks()) toTheEnd();
      else if (id === seat && next !== room) thread.scrollTop = top + room - next;
      seat = id;
      room = next;
      top = thread.scrollTop;
    }
  };
}
