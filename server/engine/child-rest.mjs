import { sleepVerdict, restVerdict, sleepAfterMs, warmedActivityAt } from "../sleep.mjs";
import { readsOnly, wakesTheSeat, answerWhileAsleep } from "./seat-memory.mjs";

export const WARM_GRACE_MS = 3 * 60 * 1000;

export function createChildRest({
  bornAsleep = false,
  anonymous = false,
  occupation,
  putDown,
  emit,
  persist,
  env = process.env,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let sleeping = !!bornAsleep;
  let watched = false;
  let sleptAt = sleeping ? now() : 0;
  let lastActivity = now();
  let timer = null;
  const remembered = new Map();
  const afterMs = () => sleepAfterMs(env, { watched });

  function arm(inMs = afterMs()) {
    if (timer) clearTimer(timer);
    timer = null;
    if (anonymous || !afterMs()) return;
    timer = setTimer(trySleep, Math.max(1000, inMs));
    timer?.unref?.();
  }

  function trySleep() {
    timer = null;
    const verdict = sleepVerdict({ ...occupation(), sleeping, now: now(), lastActivity, afterMs: afterMs() });
    if (!verdict.sleep) {
      if (verdict.retry) arm(verdict.inMs ?? 60000);
      return;
    }
    retire("idle", verdict.idle);
  }

  function retire(why, idleMs = now() - lastActivity) {
    if (sleeping) return;
    sleeping = true;
    sleptAt = now();
    if (timer) clearTimer(timer);
    timer = null;
    persist({ asleep: true });
    putDown();
    emit({ type: "driver", subtype: "slept", idle_ms: idleMs, reason: why, session_id: occupation().sessionId, watched, reborn: false, child_closed: true });
  }

  function touch() {
    lastActivity = now();
    arm();
  }

  function wake({ graceMs = 0 } = {}) {
    if (!sleeping) return false;
    sleeping = false;
    emit({ type: "driver", subtype: "woke", slept_ms: now() - sleptAt, sdk_loaded: false, warm: graceMs > 0 });
    persist({ asleep: false });
    if (graceMs) {
      lastActivity = warmedActivityAt(now(), afterMs(), graceMs);
      arm(graceMs);
    } else touch();
    return true;
  }

  function remember(op, data) {
    if (readsOnly({ type: "control", op })) remembered.set(op, data);
    return data;
  }

  function command(cmd, reply, { warm } = {}) {
    if (cmd.type === "warm") {
      const woke = wake({ graceMs: WARM_GRACE_MS });
      if (woke) warm?.();
      reply({ ok: true, woke });
      return true;
    }
    if (cmd.type === "presence") {
      const looking = !!cmd.watched;
      if (looking !== watched) {
        watched = looking;
        emit({ type: "driver", subtype: "presence", watched, sleep_after_ms: afterMs() });
        if (!sleeping) arm(1000);
      }
      reply({ ok: true, watched, sleep_after_ms: afterMs() });
      return true;
    }
    if (cmd.type === "rest") {
      const verdict = restVerdict({ ...occupation(), sleeping, anonymous });
      if (verdict.asleep) reply({ ok: true, asleep: true, already: true });
      else if (!verdict.rest) reply({ ok: false, why: verdict.why, error: verdict.error });
      else {
        retire("asked");
        reply({ ok: true, asleep: true });
      }
      return true;
    }
    if (sleeping && readsOnly(cmd)) {
      reply(answerWhileAsleep(cmd, remembered));
      return true;
    }
    if (wakesTheSeat(cmd)) wake();
    return false;
  }

  function state() {
    return { asleep: sleeping, watched, rests: !anonymous };
  }

  function stop() {
    if (timer) clearTimer(timer);
    timer = null;
  }

  return {
    get sleeping() { return sleeping; },
    get watched() { return watched; },
    touch,
    wake,
    retire,
    remember,
    command,
    state,
    stop,
    start() { if (!sleeping) touch(); },
  };
}
