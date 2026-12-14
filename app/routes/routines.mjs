import { randomBytes, randomUUID } from "node:crypto";
import { HOOK_BODY_MAX, cleanRoutine, dueRoutines, editRoutine, hookAllows, keepsItsChat, missedRoutine, newRoutine, noteDelivery, readRoutines, recordRun, renderHookPrompt, spawnBodyOf, writeRoutines } from "../lib/routines.mjs";

export const PRECHECK_TIMEOUT = 60000;

export function createRoutineDomain({ home, openJob, runJob, precheckRun, appOpen = () => true, seatAlive = async () => null, sayTo = async () => ({ ok: false }), freshSession = async () => ({ ok: false }), invalidate = () => {}, newId = randomUUID, newToken = () => randomBytes(24).toString("hex"), now = Date.now, log = () => {} }) {
  let running = false;
  const hookCalls = new Map();

  const all = () => readRoutines(home);

  const pending = new Set();

  const queued = [];

  const track = (work) => {
    pending.add(work);
    work.finally(() => pending.delete(work));
  };

  const save = (list) => {
    writeRoutines(home, list);
    invalidate();
    for (const start of queued.splice(0)) track(start());
  };

  const replace = (list, next) => list.map((one) => (one.id === next.id ? next : one));

  async function precheck(routine) {
    if (!routine.precheck) return { ok: true };
    const said = await precheckRun(routine.precheck, PRECHECK_TIMEOUT);
    if (said.ok) return { ok: true };
    return { ok: false, why: String(said.error || said.out || "").trim().split("\n").filter(Boolean).pop() || `exit ${said.code ?? "non-zero"}` };
  }

  function markFailed(id, at, why) {
    const list = all();
    const was = list.find((one) => one.id === id);
    if (!was) return;
    save(replace(list, { ...was, runs: (was.runs || []).map((run) => (run.at === at ? { ...run, outcome: "failed", why } : run)) }));
  }

  async function freshThenSay(routine, name, at) {
    const reset = await freshSession(name).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
    const sent = reset?.ok ? await sayTo(name, routine.prompt).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) })) : null;
    const why = !reset?.ok ? reset?.error || "the chat did not start a fresh session" : !sent?.ok ? sent?.error || "the chat did not take the message" : "";
    if (!why) return;
    log(`routine ${routine.name}: fresh session in ${name} failed — ${why}`);
    markFailed(routine.id, at, why);
  }

  async function carryOn(routine, seat, at) {
    if (routine.chat === "fresh") {
      if (!seat.structured) return { outcome: "failed", why: "a fresh session needs a chat with the conversation view" };
      queued.push(() => freshThenSay(routine, seat.name, at));
      return { outcome: "ran", seat: seat.name, kept: true, fresh: true };
    }
    const sent = await sayTo(seat.name, routine.prompt);
    return sent?.ok ? { outcome: "ran", seat: seat.name, kept: true } : { outcome: "failed", why: sent?.error || "the chat did not take the message" };
  }

  const settled = () => Promise.all([...pending]);

  function recordOn(id, run, at, shape = (next) => next) {
    const list = all();
    const current = list.find((one) => one.id === id);
    if (!current) return null;
    const next = shape(recordRun(current, run, { now: at }), current);
    save(replace(list, next));
    return next;
  }

  async function fire(routine, { force = false, at = now() } = {}) {
    if (!force) {
      const gate = await precheck(routine);
      if (!gate.ok) return { outcome: "skipped", why: gate.why };
    }
    try {
      const seat = keepsItsChat(routine) && routine.seat ? await seatAlive(routine.seat) : null;
      if (seat) return await carryOn(routine, seat, at);
      const body = spawnBodyOf(routine, at);
      const job = openJob(body);
      runJob(job, body);
      const name = job.name || body.name;
      return { outcome: "ran", seat: name, ...(keepsItsChat(routine) ? { bind: name } : {}) };
    } catch (wrong) {
      return { outcome: "failed", why: String(wrong?.message || wrong) };
    }
  }

  const PASSED = "that time has passed — pick a time in the future";

  const passed = (routine) => routine.enabled && routine.trigger === "once" && !routine.nextAt;

  async function tick(at = now()) {
    if (running) return [];
    running = true;
    const fired = [];
    try {
      for (const routine of dueRoutines(all(), at)) {
        const result = missedRoutine(routine, at) ? { outcome: "missed", why: "the app was not up at the time" } : await fire(routine, { at });
        const run = result.outcome === "missed" || appOpen() ? result : { ...result, closed: true };
        recordOn(routine.id, run, at);
        fired.push({ id: routine.id, ...run });
        log(`routine ${routine.name}: ${run.outcome}${run.why ? ` — ${run.why}` : ""}${run.seat ? ` → ${run.seat}` : ""}`);
      }
    } finally { running = false; }
    return fired;
  }

  async function runNow(id, { force = false } = {}) {
    const was = all().find((one) => one.id === id);
    if (!was) return { error: "that routine is gone" };
    const at = now();
    const run = await fire(was, { force, at });
    const routine = recordOn(was.id, { ...run, byHand: true }, at, (recorded, current) => ({ ...recorded, nextAt: current.nextAt }));
    return { run, routine };
  }

  function register(on, bodyOf) {
    on("GET", "/api/routines", async (req, res, url, json) => json({ routines: all(), now: now() }));

    on("POST", "/api/routines", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const clean = cleanRoutine(body);
      if (clean.error) return json({ error: clean.error }, 400);
      const list = all();
      const id = String(body.id || "");
      const was = id ? list.find((one) => one.id === id) : null;
      if (id && !was) return json({ error: "that routine is gone" }, 404);
      let next = was ? editRoutine(was, clean, { now: now() }) : newRoutine(clean, { id: newId(), now: now() });
      if (passed(next)) return json({ error: PASSED }, 400);
      if (next.trigger === "webhook" && !next.hookToken) next = { ...next, hookToken: newToken() };
      save(was ? replace(list, next) : [...list, next]);
      return json({ ok: true, routine: next });
    });

    on("POST", "/api/routines/toggle", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const list = all();
      const was = list.find((one) => one.id === String(body.id || ""));
      if (!was) return json({ error: "that routine is gone" }, 404);
      const next = editRoutine(was, { enabled: body.enabled !== false }, { now: now() });
      if (passed(next)) return json({ error: PASSED }, 400);
      save(replace(list, next));
      return json({ ok: true, routine: next });
    });

    on("POST", "/api/routines/remove", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const list = all();
      const id = String(body.id || "");
      if (!list.some((one) => one.id === id)) return json({ error: "that routine is gone" }, 404);
      save(list.filter((one) => one.id !== id));
      return json({ ok: true });
    });

    on("POST", "/api/routines/run", async (req, res, url, json) => {
      const body = await bodyOf(req);
      const done = await runNow(String(body.id || ""), { force: body.force === true });
      return done.error ? json({ error: done.error }, 404) : json({ ok: true, ...done });
    });
  }

  async function hook({ id, token, delivery = "", body = {}, query = {}, headers = {} }) {
    const list = all();
    const was = list.find((one) => one.id === String(id || ""));
    const at = now();
    const recent = hookCalls.get(id) || [];
    const gate = hookAllows(was, { token, delivery, now: at, recent });
    if (!gate.ok) return gate.duplicate ? { status: 200, said: { ok: true, duplicate: true } } : { status: gate.status, said: { error: gate.status === 429 ? "too many calls this minute" : "no such hook" } };
    hookCalls.set(id, [...recent.filter((one) => at - one < 60000), at]);
    const prompt = renderHookPrompt(was.prompt, { body, query, headers });
    const run = await fire({ ...was, prompt }, { at });
    recordOn(was.id, { ...run, byHook: true }, at, (recorded) => ({ ...noteDelivery(recorded, delivery), nextAt: 0 }));
    log(`routine ${was.name}: webhook → ${run.outcome}${run.seat ? ` → ${run.seat}` : ""}`);
    return { status: run.outcome === "ran" ? 202 : 409, said: { ok: run.outcome === "ran", run } };
  }

  function registerHook(on) {
    on("POST", "/api/hooks", async (req, res, url, json) => {
      let raw = "";
      for await (const piece of req) {
        raw += piece;
        if (raw.length > HOOK_BODY_MAX) return json({ error: "the body is too big" }, 413);
      }
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = { text: raw }; }
      const query = Object.fromEntries([...url.searchParams].filter(([key]) => key !== "routine" && key !== "token"));
      const delivery = String(req.headers["x-hive-delivery"] || req.headers["x-github-delivery"] || "").slice(0, 120);
      const said = await hook({ id: url.searchParams.get("routine"), token: url.searchParams.get("token"), delivery, body, query, headers: req.headers });
      return json(said.said, said.status);
    });
  }

  return { register, registerHook, tick, fire, runNow, precheck, hook, settled, all, save };
}

export function registerRoutineRoutes(on, context) {
  const domain = createRoutineDomain(context);
  domain.register(on, context.bodyOf);
  domain.registerHook(on);
  return domain;
}
