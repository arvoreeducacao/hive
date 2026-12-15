import { pinRoute, noteRoute, pinnedIn, readRoutes } from "../lib/model-routing.mjs";
import { ROUTER_DEFAULTS, routeSteer, routeSubagent, routeTurn } from "../../server/engine/routing.mjs";

export function registerRoutingRoutes(on, context) {
  const { bodyOf, HIVE_HOME, isSeatName, routingOn, routerKey, ask, now = Date.now, routerNow = async () => ROUTER_DEFAULTS } = context;

  on("POST", "/api/route/turn", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const seat = String(asked.seat || "").trim();
    if (!isSeatName(seat)) return json({ error: "that is not a chat this hive knows" }, 400);
    const pinned = asked.pinned === true || pinnedIn(readRoutes(HIVE_HOME), seat);
    const decision = await routeTurn({ text: asked.text, mission: asked.mission === true, pinned, on: await routingOn(), key: routerKey(), ask, router: await routerNow() });
    if (decision.source !== "pinned" && decision.source !== "skipped") noteRoute(HIVE_HOME, seat, "turn", decision, { now: now() });
    return json({ ok: true, ...decision });
  });

  on("POST", "/api/route/subagent", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const seat = String(asked.seat || "").trim();
    if (!isSeatName(seat)) return json({ error: "that is not a chat this hive knows" }, 400);
    const decision = await routeSubagent({ input: asked.input || {}, agents: Array.isArray(asked.agents) ? asked.agents : [], on: await routingOn(), key: routerKey(), ask, router: await routerNow() });
    if (decision.model) noteRoute(HIVE_HOME, seat, "subagent", decision, { now: now() });
    return json({ ok: true, ...decision });
  });

  on("POST", "/api/route/pin", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const seat = String(asked.seat || "").trim();
    if (!isSeatName(seat)) return json({ error: "that is not a chat this hive knows" }, 400);
    pinRoute(HIVE_HOME, seat, String(asked.reason || "the person set the effort"), { now: now() });
    return json({ ok: true });
  });

  on("POST", "/api/route/steer", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const seat = String(asked.seat || "").trim();
    if (!isSeatName(seat)) return json({ error: "that is not a chat this hive knows" }, 400);
    const decision = await routeSteer({
      text: asked.text,
      images: Number(asked.images) || 0,
      context: asked.context,
      on: await routingOn(),
      key: routerKey(),
      ask,
      router: await routerNow(),
    });
    if (decision.source !== "skipped") noteRoute(HIVE_HOME, seat, "steer", decision, { now: now() });
    return json({ ok: true, ...decision });
  });
}
