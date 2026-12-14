export const RETRY_STEP = 500;
export const RETRY_CAP = 10000;
export const COMPLAIN_AFTER = 4;
export const BATCH_MS = 16;

export function replyLine(reply, cid = null) {
  return JSON.stringify({ bridge_reply: reply, cid });
}

/* revive deletes the seat's diary and the new driver counts again from 1. A tile that
   still holds the old cursor would drop every event of the new diary as already seen,
   and keep painting the turn the old driver died in. */
export const DIARY_RESET = { type: "driver", subtype: "diary_reset" };

export function commandRoute(cmd) {
  if (!cmd || typeof cmd.type !== "string" || !cmd.type) return null;
  return { path: "/command", body: cmd };
}

export function attachSeat({
  client,
  stream,
  name,
  from = 0,
  window = "all",
  turns = 0,
  send,
  onStop = () => {},
  retryStep = RETRY_STEP,
  retryCap = RETRY_CAP,
  complainAfter = COMPLAIN_AFTER,
  batchMs = BATCH_MS
} = {}) {
  let seen = from;
  let leaving = false;
  let attempt = 0;
  let waking = null;
  let catching = false;
  let heldBack = [];
  let outgoing = [];
  let flushing = null;

  const ship = () => {
    clearTimeout(flushing);
    flushing = null;
    const batch = outgoing;
    outgoing = [];
    send(JSON.stringify(batch));
  };

  const flush = () => {
    if (outgoing.length) ship();
  };

  const flushSoon = () => {
    if (flushing) return;
    flushing = setTimeout(flush, batchMs);
    flushing.unref?.();
  };

  const say = (line) => {
    flush();
    send(line);
  };

  const startOver = () => {
    seen = 0;
    outgoing.push(DIARY_RESET);
  };

  const forward = (event) => {
    if (Number.isFinite(event?.seq)) {
      if (event.seq === 1 && seen > 1) startOver();
      if (event.seq <= seen) return;
      seen = event.seq;
    }
    outgoing.push(event);
  };

  const release = () => {
    catching = false;
    const early = heldBack;
    heldBack = [];
    for (const event of early) forward(event);
  };

  const listen = stream.follow(name, (envelope) => {
    if (envelope?.kind !== "event" || envelope.body?.session !== name) return;
    if (catching) {
      heldBack.push(envelope.body.event);
      return;
    }
    forward(envelope.body.event);
    flushSoon();
  });

  async function catchUp() {
    if (leaving) return;
    catching = true;
    let held = { ok: false, error: "" };
    try {
      held = await client.get(`/api/sessions/${encodeURIComponent(name)}/events?from=${seen}&window=${seen ? "all" : window}${turns ? `&turns=${turns}` : ""}`);
    } catch (wrong) {
      held = { ok: false, error: wrong.message };
    }
    if (leaving) return;
    if (!held.ok) {
      release();
      flush();
      attempt += 1;
      if (attempt === complainAfter) say(replyLine({ ok: false, error: held.error || "the server did not answer for this seat" }));
      clearTimeout(waking);
      waking = setTimeout(catchUp, Math.min(retryCap, retryStep * attempt));
      waking.unref?.();
      return;
    }
    attempt = 0;
    const last = Number(held.body?.seq);
    if (seen > 0 && Number.isFinite(last) && last < seen) {
      startOver();
      return catchUp();
    }
    for (const event of held.body?.events || []) forward(event);
    release();
    ship();
  }

  catchUp();

  return {
    get seq() { return seen; },
    async command(raw) {
      let cmd = null;
      try { cmd = JSON.parse(String(raw)); } catch {
        say(replyLine({ ok: false, error: "unparseable command" }));
        return;
      }
      const route = commandRoute(cmd);
      if (!route) {
        say(replyLine({ ok: false, error: "a command needs a type" }, cmd?.cid ?? null));
        return;
      }
      const said = await client.post(`/api/sessions/${encodeURIComponent(name)}${route.path}`, route.body);
      say(replyLine(said.ok ? (said.body ?? { ok: true }) : { ok: false, error: said.error }, cmd.cid ?? null));
    },
    stop() {
      leaving = true;
      clearTimeout(waking);
      clearTimeout(flushing);
      outgoing = [];
      heldBack = [];
      try { listen?.stop?.(); } catch {}
      onStop();
    }
  };
}
