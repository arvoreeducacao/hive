export const CALL_ID = /^[a-z0-9-]{6,40}$/;
export const CALL_AHEAD_MS = 60 * 24 * 60 * 60 * 1000;
export const CALL_LATE_MS = 10 * 60 * 1000;
export const CALLS_KEPT = 60;
export const CALLS_WAITING = 30;
const LOOK_MS = 60 * 1000;
const AGAIN_MS = 20 * 1000;

const waits = (call) => !call.off && !call.rang;

export const callsWaiting = (seat) => Object.values(seat.calls || {}).filter(waits).length;

export const callsOf = (seat) => Object.fromEntries(Object.entries(seat.calls || {}).map(([id, { at, off, rang }]) => [id, { at, ...(off ? { off } : {}), ...(rang ? { rang } : {}) }]));

export function callFor(seat, id, fingerprint) {
  const call = seat.calls?.[id];
  return call ? { id, at: call.at, made: call.made, event: call.box, wrap: call.wraps[fingerprint] || null } : null;
}

export function callIn(asked, now) {
  const id = String(asked?.call?.id || "");
  if (!CALL_ID.test(id)) return null;
  const at = Number(asked.call.at) || now;
  return at > now + CALL_AHEAD_MS ? null : { id, at: Math.max(at, now) };
}

export function createCalls({ seats, ring, save = () => {}, tell = () => {}, now = Date.now, log = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const ringing = new Set();
  const again = new Map();
  let timer = null;
  let stopped = false;

  const all = () => Object.values(seats()).flatMap((seat) => Object.entries(seat.calls || {}).map(([id, call]) => ({ seat, id, call, key: `${seat.id}:${id}` })));
  const dueAt = ({ key, call }) => Math.max(call.at, again.get(key) || 0);

  function arm() {
    if (stopped) return;
    clearTimer(timer);
    const next = all().filter((one) => waits(one.call) && !ringing.has(one.key)).map(dueAt);
    if (!next.length) return;
    timer = setTimer(look, Math.min(LOOK_MS, Math.max(0, Math.min(...next) - now())));
    timer?.unref?.();
  }

  function forgetOld(seat) {
    const settled = Object.entries(seat.calls).filter(([, call]) => !waits(call)).sort(([, a], [, b]) => a.at - b.at);
    for (const [id] of settled.slice(0, Math.max(0, Object.keys(seat.calls).length - CALLS_KEPT))) delete seat.calls[id];
  }

  function settle({ seat, call, key }, how) {
    Object.assign(call, how);
    delete call.notice;
    again.delete(key);
    save();
    tell(seat);
  }

  async function ringOne(one) {
    const { seat, id, call, key } = one;
    ringing.add(key);
    const late = now() - call.at > CALL_LATE_MS;
    const first = !call.tried;
    call.tried = true;
    let taken = false;
    try { taken = await ring(seat, { id, seq: call.box.seq, made: call.made, notice: call.notice, late, first }); } catch (wrong) { log(`calls: ${seat.id} could not ring: ${wrong.message}`); }
    ringing.delete(key);
    if (seat.calls?.[id] !== call || !waits(call)) return;
    if (taken || late) settle(one, { rang: now() });
    else again.set(key, now() + AGAIN_MS);
  }

  function look() {
    const due = all().filter((one) => waits(one.call) && !ringing.has(one.key) && dueAt(one) <= now());
    const rung = Promise.all(due.map(ringOne)).then(arm);
    arm();
    return rung;
  }

  return {
    look,
    take(seat, { id, at }, { entry, wraps = {}, notice = null }) {
      seat.calls ||= {};
      if (seat.calls[id]) return;
      const { seq, keyId, nonce, ct } = entry;
      seat.calls[id] = { at, made: now(), box: { seq, keyId, nonce, ct }, wraps: { ...wraps }, ...(notice ? { notice } : {}) };
      forgetOld(seat);
      save();
      if (at <= now()) return void look();
      tell(seat);
      arm();
    },
    off(seat, id) {
      const call = seat.calls?.[id];
      if (!call || !waits(call)) return false;
      settle({ seat, call, key: `${seat.id}:${id}` }, { off: now() });
      arm();
      return true;
    },
    start: arm,
    stop() {
      stopped = true;
      clearTimer(timer);
    }
  };
}
