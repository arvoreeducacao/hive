import { cellOn } from "./cell-on.js";
import { keepPlaces } from "./cell-slide.js";
import { holdStill } from "./cell-still.js";
import { svConvStick } from "./conversation-model.js";
import { calmly } from "./pure-helpers.js";

const MOVE_MS = 240;

const MOVE = "cubic-bezier(.4, 0, .2, 1)";

const LEAVE_MS = 150;

const PIECES = ".cp-ban, .cp-stash-tab, .cp-toast";

const moving = new WeakMap();

const nameOf = (el) => el.dataset.toast || [...el.classList].find((name) => name !== "cp-ban") || "edit";

const piecesOf = (drawer) => new Map([...drawer.querySelectorAll(PIECES)].map((el) => [nameOf(el), el]));

const shut = { height: "0px", marginBottom: "0px" };

const sized = (tall) => (tall > 0 ? { height: `${tall}px` } : shut);

function placeOf(host, el) {
  const frame = host.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const scale = frame.width / (host.offsetWidth || frame.width) || 1;
  return { left: (box.left - frame.left) / scale, top: (box.top - frame.top) / scale, width: box.width / scale };
}

const px = (value) => `${value}px`;

function sinkOf(el) {
  const tall = el.offsetHeight;
  const round = getComputedStyle(el).borderRadius;
  const cut = (by) => `inset(0 0 ${px(by)} 0 round ${round})`;
  return [{ transform: "none", clipPath: cut(0), opacity: 1 }, { opacity: 1, offset: 0.5 }, { transform: `translateY(${px(tall)})`, clipPath: cut(tall), opacity: 0.4 }];
}

const FALL = [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(10px)" }];

function leave(host, drawer, el, place) {
  const asked = el.matches(".cp-ask");
  const ghost = document.createElement("div");
  ghost.className = "cp-gone";
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  for (const side of ["left", "top", "width"]) ghost.style[side] = `${place[side]}px`;
  el.classList.remove("comes");
  ghost.append(el);
  drawer.before(ghost);
  const gone = () => ghost.remove();
  const how = asked ? { duration: MOVE_MS, easing: MOVE } : { duration: LEAVE_MS, easing: "ease-in" };
  ghost.animate(asked ? sinkOf(el) : FALL, { ...how, fill: "forwards" }).finished.then(gone, gone);
}

const askOf = (drawer) => drawer.querySelector(".cp-ask");

const questionOf = (ask) => ask?.querySelector(".cp-ask-q, .cp-ask-sums")?.textContent || "";

function keepCard(e, was, now) {
  now.el.classList.add("stays");
  if (questionOf(now.el) && questionOf(now.el) !== was.question) now.el.classList.add("turns");
  if (now.tall === was.tall) return;
  holdStill(e);
  const tall = (value) => ({ boxSizing: "border-box", height: px(value), overflow: "hidden" });
  now.el.animate([tall(was.tall), tall(now.tall)], { duration: MOVE_MS, easing: MOVE });
}

const cardOf = (drawer) => {
  const el = askOf(drawer);
  return el && { el, tall: el.offsetHeight, question: questionOf(el) };
};

function settleNotices(e, drawer, change) {
  if (!cellOn() || calmly() || document.hidden || !drawer.animate || !e.host?.isConnected) return change();
  const here = e.host.contains(drawer);
  const before = here ? piecesOf(drawer) : new Map();
  const places = new Map([...before].map(([name, el]) => [name, placeOf(e.host, el)]));
  const was = here ? drawer.offsetHeight : 0;
  moving.get(drawer)?.cancel();
  moving.delete(drawer);
  drawer.classList.remove("moves");
  const card = cardOf(drawer);
  const settle = keepPlaces(e);
  change();
  settle(() => svConvStick(e));
  const asked = cardOf(drawer);
  if (asked) return card ? keepCard(e, card, asked) : undefined;
  const after = piecesOf(drawer);
  for (const [name, el] of after) if (!before.has(name)) el.classList.add("comes");
  for (const [name, el] of before) if (!after.has(name)) leave(e.host, drawer, el, places.get(name));
  const now = drawer.offsetHeight;
  if (now === was) return;
  holdStill(e);
  drawer.classList.add("moves");
  const flight = drawer.animate([sized(was), sized(now)], { duration: MOVE_MS, easing: MOVE });
  moving.set(drawer, flight);
  flight.finished.catch(() => {}).then(() => {
    if (moving.get(drawer) !== flight) return;
    moving.delete(drawer);
    drawer.classList.remove("moves");
  });
}

export { settleNotices };
