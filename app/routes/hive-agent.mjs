import { HIVE_AGENT_NAME, agentPrKeys, agentView, cleanAgent, isAgentRoutine, readAgent, syncAgentRoutines, writeAgent } from "../lib/hive-agent.mjs";
import { keepMarks } from "../lib/inbox-marks.mjs";

export function createHiveAgentDomain({ home, routines, prWatch, liveSessions = async () => [], serverFor = async () => null, renameSeat = async () => null, invalidate = () => {}, now = Date.now, log = () => {} }) {
  let running = false;

  const read = () => readAgent(home);

  const seatOf = (agent) => {
    const bound = routines.all().find((one) => isAgentRoutine(one) && one.seat);
    return bound?.seat || agent.seat;
  };

  async function aliveSeat(agent) {
    const name = seatOf(agent);
    return (await liveSessions()).find((one) => one.name === name && one.where !== "cloud") || null;
  }

  function pin(name, at) {
    keepMarks(home, { [name]: { pinnedAt: at, neverSettles: true, at } }, { now: at });
  }

  async function view() {
    const agent = read();
    const seat = await aliveSeat(agent);
    return { ...agentView(agent, { alive: !!seat, watching: !!(seat && prWatch.all()[seat.name]) }), seat: seat?.name || seatOf(agent) };
  }

  async function wakeUp(agent) {
    const seat = await aliveSeat(agent);
    if (seat) return seat.name;
    const first = routines.all().find(isAgentRoutine);
    if (!first) return "";
    const done = await routines.runNow(first.id, { force: true });
    const name = done.run?.seat || "";
    if (done.run?.outcome !== "ran" || !name) {
      log(`hive-agent: could not open its chat (${done.run?.why || done.error || "no reason"})`);
      return "";
    }
    pin(name, now());
    await renameSeat(name, HIVE_AGENT_NAME).catch(() => null);
    log(`hive-agent: chat ${name} opened`);
    return name;
  }

  async function save(asked) {
    const was = read();
    const agent = cleanAgent(asked, was);
    writeAgent(home, agent);
    routines.save(syncAgentRoutines(routines.all(), agent, { now: now() }));
    invalidate();
    if (agent.on && !was.on) {
      const name = await wakeUp(agent);
      if (name && agent.sources.github) await prWatch.start(name).catch(() => null);
    }
    const name = seatOf(agent);
    if ((!agent.on || !agent.sources.github) && prWatch.all()[name]) prWatch.stop(name);
    log(`hive-agent: ${agent.on ? "on" : "off"}`);
    return view();
  }

  async function tick() {
    if (running) return;
    running = true;
    try {
      const agent = read();
      if (!agent.on || !agent.sources.github) return;
      const seat = await aliveSeat(agent);
      if (seat && !prWatch.all()[seat.name]) await prWatch.start(seat.name).catch(() => null);
    } finally { running = false; }
  }

  function watchesAllPrs(name) {
    const agent = read();
    return agent.on && agent.sources.github && name === seatOf(agent);
  }

  async function prsOf(name, { collectPrs, me }) {
    if (name !== seatOf(read())) return null;
    if (!watchesAllPrs(name)) return [];
    const [prs, login] = await Promise.all([collectPrs(), me()]);
    return agentPrKeys(prs, login);
  }

  async function screen() {
    const server = await serverFor().catch(() => null);
    if (!server) return { error: "this hive is not connected to a cloud computer" };
    const said = await server.client.post("/api/screen", {});
    if (said.status === 404) return { error: "this computer has no screen" };
    if (!said.ok) return { error: said.error || "the cloud computer would not show its screen" };
    const path = String(said.body?.path || "");
    if (!path.startsWith("/screen/")) return { error: "the cloud computer answered without a screen" };
    return { url: `${String(server.url).replace(/\/+$/, "")}${path}`, until: Number(said.body?.until) || 0 };
  }

  function register(on, bodyOf) {
    on("GET", "/api/hive-agent", async (req, res, url, json) => json(await view()));

    on("POST", "/api/hive-agent", async (req, res, url, json) => {
      const asked = await bodyOf(req);
      if (!asked || typeof asked !== "object" || Array.isArray(asked)) return json({ error: "send the agent's settings" }, 400);
      return json(await save(asked));
    });

    on("POST", "/api/hive-agent/screen", async (req, res, url, json) => {
      const opened = await screen();
      return json(opened, opened.error ? 409 : 200);
    });
  }

  return { read, view, save, tick, prsOf, watchesAllPrs, screen, register };
}

export function registerHiveAgentRoutes(on, context) {
  const domain = createHiveAgentDomain(context);
  domain.register(on, context.bodyOf);
  return domain;
}
