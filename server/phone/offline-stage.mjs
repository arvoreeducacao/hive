import { BALL, SEEK_FROM, fallFilm, snapFilm } from "./offline-flight.mjs";

const OPEN_HEX = "M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6";

const WHOLE_HEX = "M83.8 40.5V59.5Q83.8 69.5 75.1 74.5L58.7 84Q50 89 41.3 84L24.9 74.5Q16.2 69.5 16.2 59.5V40.5Q16.2 30.5 24.9 25.5L41.3 16Q50 11 58.7 16L75.1 25.5Q83.8 30.5 83.8 40.5Z";

const GAP = { x: 81.6, y: 68.2 };

const GAP_R = 11;

const FEATHER = 150;

const STAGES = ["no-net", "net-loose", "net-seek", "net-dry", "net-return"];

export const SEEK_DOT = '<circle class="seal-seek" r="11"/>';

export const OPEN_SEAL = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${OPEN_HEX}" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle class="seal-dot" cx="81.6" cy="68.2" r="11"/>${SEEK_DOT}</svg>`;

export function createOfflineStage({ still, face, mini, sky, floorOfFace, floorOfMini, screen }) {
  const stage = { run: 0, ball: null, moving: [] };
  const root = document.body.classList;

  const wear = (...names) => { for (const name of STAGES) root.toggle(name, names.includes(name)); };

  function play(el, frames, timing) {
    const one = el.animate(frames, { fill: "both", ...timing });
    stage.moving.push(one);
    return one;
  }

  function clear() {
    for (const one of stage.moving.splice(0)) one.cancel();
    stage.ball?.remove();
    stage.ball = null;
    for (const one of document.querySelectorAll("#net-sky, .net-wave")) one.remove();
  }

  function ballHere() {
    const ball = document.createElement("i");
    ball.id = "net-ball";
    ball.setAttribute("aria-hidden", "true");
    document.body.append(ball);
    stage.ball = ball;
    return ball;
  }

  function pointOn(share) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", WHOLE_HEX);
    return path.getPointAtLength(path.getTotalLength() * share);
  }

  function spots() {
    const onFace = screen() === "fleet";
    if (!onFace && screen() !== "seat") return null;
    const box = (onFace ? face() : mini())?.querySelector("svg")?.getBoundingClientRect();
    if (!box?.width) return null;
    const [inset, wide] = onFace ? [0.1335, 0.733] : [0, 1];
    const on = ({ x, y }) => ({ x: box.left + (inset + (x / 100) * wide) * box.width, y: box.top + (inset + (y / 100) * wide) * box.height });
    const small = ((GAP_R / 100) * wide * box.width) / BALL;
    const ground = (onFace ? floorOfFace() : floorOfMini()) - small * BALL;
    const home = on(GAP);
    return { onFace, on, home, small, middle: { x: box.left + box.width / 2, y: box.top + box.height / 2 }, floor: { x: home.x - 7, y: Math.max(home.y + 14, ground) } };
  }

  function drain(middle, { back = false } = {}) {
    const real = sky();
    if (!real?.offsetWidth) return null;
    document.getElementById("net-sky")?.remove();
    const over = real.cloneNode(false);
    over.id = "net-sky";
    const at = real.getBoundingClientRect();
    over.style.setProperty("--net-x", `${Math.round(middle.x - at.left)}px`);
    over.style.setProperty("--net-y", `${Math.round(middle.y - at.top)}px`);
    real.after(over);
    const near = { "--net-r": `${-FEATHER}px` };
    const far = { "--net-r": `${Math.round(Math.hypot(at.width, at.height)) + 40}px` };
    return play(over, back ? [near, far] : [far, near], back ? { duration: 1200, delay: 160, easing: "cubic-bezier(.25,.6,.3,1)" } : { duration: 1000, delay: 120, easing: "cubic-bezier(.5,0,.6,1)" });
  }

  function waves({ x, y }, size) {
    for (const [delay, lasts] of [[120, 1030], [300, 1200]]) {
      const wave = document.createElement("i");
      wave.className = "net-wave";
      wave.setAttribute("aria-hidden", "true");
      Object.assign(wave.style, { left: `${x}px`, top: `${y}px` });
      document.body.append(wave);
      play(wave, [{ opacity: 0.9, transform: `scale(${0.14 * size})` }, { opacity: 0, transform: `scale(${2.6 * size})` }], { duration: lasts, delay, easing: "cubic-bezier(.15,.6,.3,1)", fill: "forwards" }).finished.then(() => wave.remove(), () => {});
    }
  }

  const over = (one) => one?.finished.then(() => true, () => false) ?? Promise.resolve(true);

  function settleLost() {
    clear();
    root.add("net-still");
    wear("no-net", "net-loose", "net-seek", "net-dry");
    void document.body.offsetWidth;
    root.remove("net-still");
  }

  function settleUp() {
    clear();
    wear();
  }

  return {
    async lose({ first = false } = {}) {
      const run = ++stage.run;
      root.add("no-net");
      const at = first || still() ? null : spots();
      if (!at) return settleLost();
      clear();
      const { frames, ms } = fallFilm({ home: at.home, floor: at.floor, start: at.on(pointOn(SEEK_FROM)), small: at.small, size: at.small, leap: 9, hops: [0.5, 0.42] });
      const ball = ballHere();
      play(ball, [{ backgroundColor: "var(--dot)" }, { backgroundColor: "var(--net-gray)" }], { duration: ms * 0.55 });
      wear("no-net", "net-loose");
      drain(at.middle)?.finished.then(() => {
        if (run !== stage.run) return;
        root.add("net-dry");
        document.getElementById("net-sky")?.remove();
      }, () => {});
      const landed = await over(play(ball, frames, { duration: ms }));
      if (!landed || run !== stage.run) return;
      root.add("net-seek");
      ball.remove();
    },

    async regain() {
      const run = ++stage.run;
      const at = still() ? null : spots();
      const dot = at && (stage.ball?.isConnected ? stage.ball : (at.onFace ? face() : mini()).querySelector(".seal-seek"))?.getBoundingClientRect();
      if (!dot?.width) return settleUp();
      const from = { x: dot.left + dot.width / 2, y: dot.top + dot.height / 2 };
      clear();
      wear("net-loose", "net-return");
      drain(at.middle, { back: true })?.finished.then(() => { if (run === stage.run) document.getElementById("net-sky")?.remove(); }, () => {});
      const ball = ballHere();
      play(ball, [{ backgroundColor: "var(--net-gray)" }, { backgroundColor: "var(--dot)" }], { duration: 170 });
      const snap = snapFilm({ from, gap: at.home, size: at.small });
      waves(at.home, at.small);
      const drawn = (at.onFace ? face() : mini()).querySelector("svg");
      play(drawn, [{ transform: "none" }, { transform: "scale(1.14)" }, { transform: "none" }], { duration: 520, delay: 90, easing: "cubic-bezier(.34,1.45,.5,1)", fill: "none" });
      const landed = await over(play(ball, snap.frames, { duration: snap.ms }));
      if (!landed || run !== stage.run) return;
      root.remove("net-loose");
      ball.remove();
    },

    rest() {
      stage.run += 1;
      settleUp();
    },

    again() {
      stage.run += 1;
      settleLost();
    }
  };
}
