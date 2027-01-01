import { exec } from "../../server/engine/leftovers.mjs";

export const SPARE_IDLE_MS = 5 * 60_000;
export const SPARE_IDLE_ON_A_HOT_MACHINE_MS = 2 * 60_000;
export const SPARE_WINDOW = "spare";
export const TAKE_PATIENCE_MS = 300;
const SAVER_FRESH_MS = 30_000;
const OVERTAKEN = { ok: false, why: "something else happened on the screen since" };

export const spareSessionOf = (localSession) => `warm-${localSession}`;

export const spareAllowed = (env = {}, config = {}) => String(env.HIVE_WARM_CHAT ?? config.HIVE_WARM_CHAT ?? "") !== "0";

export function spareRefusal({ allowed = true, native = false, rex = false, asked = {} } = {}) {
  if (!allowed) return "warm chats are turned off here";
  if (native || rex) return "this machine does not open its chats in tmux";
  if (asked.where === "cloud") return "the chat opens on the server";
  if (asked.anon) return "an anonymous chat starts from nothing";
  if (asked.agent && asked.agent !== "claude") return "only Claude chats have a spare";
  if (!asked.structured) return "a terminal chat has no spare";
  if (asked.worktree && !asked.tree) return "the chat asks for a new worktree";
  if (asked.by) return "another chat is opening this one";
  return "";
}

export function strainRefusal({ saver = false, heat = "" } = {}) {
  if (saver) return "the machine is saving battery";
  if (heat === "full") return "the machine is out of memory";
  return "";
}

export const idleFor = (heat) => (heat ? SPARE_IDLE_ON_A_HOT_MACHINE_MS : SPARE_IDLE_MS);

export const spareFit = ({ driver, cwd, account = "", compactAt = "", envRevision = 0 }) => JSON.stringify([driver, cwd, account, String(compactAt || ""), envRevision]);

export const batterySaverIn = (text) => /^\s*lowpowermode\s+1\b/m.test(String(text || ""));

export function batterySaver({ platform = process.platform, run = exec, now = Date.now } = {}) {
  let seen = { at: -Infinity, on: false };
  return async () => {
    if (platform !== "darwin") return false;
    if (now() - seen.at < SAVER_FRESH_MS) return seen.on;
    const said = await run("pmset", ["-g"], { timeout: 2000 });
    seen = { at: now(), on: batterySaverIn(said.out) };
    return seen.on;
  };
}

export function createSpareKeeper({ open, alive, close, later = setTimeout, forget = clearTimeout, log = () => {} }) {
  let held = null;
  let turn = Promise.resolve();
  let closing = Promise.resolve();
  let asks = 0;

  const inTurn = (work) => {
    const mine = turn.then(work);
    turn = mine.then(() => {}, () => {});
    return mine;
  };

  function shut(one) {
    closing = closing.then(() => close(one)).catch((e) => log(`the spare would not close: ${String(e?.message || e)}`));
    return closing;
  }

  function letGo(why) {
    if (!held) return;
    const one = held;
    held = null;
    forget(one.timer);
    log(`the spare was dropped: ${why}`);
    void shut(one);
  }

  function keepFor(one, idleMs) {
    forget(one.timer);
    one.timer = later(() => { inTurn(() => { if (held === one) letGo("nobody wrote to it"); }); }, idleMs);
    one.timer?.unref?.();
  }

  return {
    holding: () => !!held,
    asked: () => ++asks,
    want: ({ fit, model = "", idleMs = SPARE_IDLE_MS, ask = asks, ...plan }) => inTurn(async () => {
      if (ask !== asks) return OVERTAKEN;
      if (held && held.fit === fit && held.model === model && await alive(held)) {
        keepFor(held, idleMs);
        return { ok: true, kept: true };
      }
      letGo("another one is asked for");
      await closing;
      if (ask !== asks) return OVERTAKEN;
      const opened = await open({ ...plan, model });
      held = { ...opened, fit, model, timer: null };
      keepFor(held, idleMs);
      return { ok: true, kept: false };
    }),
    take: (fit, { patienceMs = TAKE_PATIENCE_MS } = {}) => {
      let left = false;
      asks += 1;
      const mine = inTurn(async () => {
        if (!held) return null;
        const wrong = held.fit !== fit ? "the chat asks for something else" : await alive(held) ? "" : "it stopped answering";
        if (wrong || left) {
          letGo(wrong || "the chat did not wait for it");
          return null;
        }
        const one = held;
        held = null;
        forget(one.timer);
        return one;
      });
      return new Promise((resolve, reject) => {
        const patience = later(() => { left = true; resolve(null); }, patienceMs);
        mine.then(resolve, reject).finally(() => forget(patience));
      });
    },
    giveBack: (one) => shut(one),
    drop: (why) => {
      asks += 1;
      return inTurn(() => letGo(why));
    },
    settled: () => inTurn(() => closing),
  };
}
