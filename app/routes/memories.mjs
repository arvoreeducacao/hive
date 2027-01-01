import { MemoryError } from "../lib/local-memories.mjs";
import { readMemory } from "../lib/memory-files.mjs";
import { editedPayload, teamPayloadOf } from "../lib/team-memory.mjs";

const MAX_PICK = 100;
const MAX_JUDGE = 400;
const BODY_ROOM = 20_000;

const STATUS = { ok: 200, held: 200, blocked: 422, exists: 409, changed: 409, gone: 404, rate: 429, bad: 400, "no-server": 409, down: 502 };

const ids = (value, room = MAX_PICK) => (Array.isArray(value) ? [...new Set(value.map(String))].slice(0, room) : []);

const text = (value, room) => (typeof value === "string" ? value.slice(0, room) : "");

const answerOf = ({ entry: _entry, entries: _entries, ...rest }) => rest;

function shownTeamFile(one) {
  const read = readMemory(one.file, one.raw);
  return {
    file: one.file,
    title: one.title || "",
    hook: one.hook || "",
    section: one.section || "",
    name: read.name,
    description: read.description,
    type: read.type,
    body: read.body,
    authorName: one.authorName || "",
    at: one.at || 0,
    audit: one.audit || null
  };
}

export function registerMemoryRoutes(on, { local, team, send, judge, hubFolder = async () => null, changed = async () => {}, bodyOf = async () => ({}) }) {
  async function failing(json, run) {
    try {
      return await run();
    } catch (error) {
      if (error instanceof MemoryError) return json({ state: "bad", why: error.why }, error.status);
      return json({ state: "down", why: String(error?.message || error).slice(0, 300) }, 500);
    }
  }

  const teamSaid = async (json, said) => {
    if (said.state === "ok") await changed().catch(() => {});
    return json(answerOf(said), STATUS[said.state] || 200);
  };

  on("GET", "/api/memories/mine", async (req, res, url, json) => failing(json, async () => {
    const [listed, ready] = await Promise.all([local.list(), team.ready()]);
    return json({ state: "ok", ...listed, team: ready ? "ok" : "no-server" });
  }));

  on("GET", "/api/memories/mine/one", async (req, res, url, json) => failing(json, async () => json({ state: "ok", memory: await local.one(url.searchParams.get("id")) })));

  on("POST", "/api/memories/mine/status", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const [memories, ready] = await Promise.all([local.statuses(ids(asked?.ids)), team.ready()]);
    return json({ state: "ok", memories, team: ready ? "ok" : "no-server" });
  }));

  on("POST", "/api/memories/mine/scope", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    if (Array.isArray(asked?.scopes)) {
      const pairs = asked.scopes.slice(0, MAX_JUDGE).map((one) => ({ id: String(one?.id ?? ""), scope: String(one?.scope ?? "") }));
      const entry = await local.setScopes(pairs);
      return json({ state: "ok", entry: entry?.id || null });
    }
    const entry = await local.setScope(asked?.id, asked?.scope);
    return json({ state: "ok", entry: entry?.id || null });
  }));

  on("POST", "/api/memories/mine/delete", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const entry = await local.remove(asked?.id);
    return json({ state: "ok", entry: entry?.id || null });
  }));

  on("POST", "/api/memories/mine/undo", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const entry = await local.undo(asked?.entry);
    return json({ state: "ok", entry: entry.id });
  }));

  on("POST", "/api/memories/mine/classify", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const memories = [];
    for (const id of ids(asked?.ids, MAX_JUDGE)) {
      const one = await local.one(id).catch(() => null);
      if (one) memories.push({ id: one.id, name: one.name, description: one.description, body: one.body });
    }
    if (!memories.length) return json({ state: "bad", why: "nothing to classify" }, 400);
    const judged = await judge(memories);
    if (!judged.verdicts.length) return json({ state: "down", why: judged.failures[0] || "the judge did not answer" }, 502);
    return json({ state: "ok", verdicts: judged.verdicts, failures: judged.failures });
  }));

  on("POST", "/api/memories/mine/send", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const one = await local.one(asked?.id);
    const built = teamPayloadOf(one);
    if (built.problems.length) return json({ state: "blocked", problems: built.problems }, 422);
    const said = await send({ key: `mine:${one.id}`, payload: built.payload, fresh: true, force: asked?.force === true });
    if (said.state !== "ok") return json(answerOf(said), STATUS[said.state] || 200);
    await changed().catch(() => {});
    const entry = await local.remove(one.id).catch(() => null);
    return json({ state: "ok", file: built.payload.file, team: said.entry?.id || "", entry: entry?.id || null, localKept: !entry, audit: said.audit });
  }));

  on("POST", "/api/memories/mine/take-back", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const file = String(asked?.file ?? "");
    const gone = await team.remove(file);
    if (gone.state !== "ok" && gone.state !== "gone") return json(answerOf(gone), STATUS[gone.state] || 200);
    await changed().catch(() => {});
    if (asked?.entry) await local.undo(asked.entry);
    const entry = await local.setScope(asked?.id, "personal");
    return json({ state: "ok", entry: entry?.id || null });
  }));

  on("GET", "/api/memories/team", async (req, res, url, json) => failing(json, async () => {
    const said = await team.state();
    if (said.state !== "ok") return json(answerOf(said), STATUS[said.state] || 200);
    const files = said.files || [];
    const live = new Set(files.map((one) => one.file));
    const folder = await hubFolder().catch(() => null);
    const importable = folder ? Object.keys(folder.files).filter((name) => !live.has(name)).length : 0;
    return json({ state: "ok", memories: files.map(shownTeamFile), importable });
  }));

  on("GET", "/api/memories/history", async (req, res, url, json) => failing(json, async () => {
    const said = await team.history();
    return json(answerOf(said), STATUS[said.state] || 200);
  }));

  on("POST", "/api/memories/team/edit", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    const file = String(asked?.file ?? "");
    const state = await team.state();
    if (state.state !== "ok") return json(answerOf(state), STATUS[state.state] || 200);
    const current = (state.files || []).find((one) => one.file === file);
    if (!current) return json({ state: "gone", why: "no such team memory" }, 404);
    const built = editedPayload(current, { description: text(asked?.description, 500), body: text(asked?.body, BODY_ROOM) });
    if (built.problems.length) return json({ state: "blocked", problems: built.problems }, 422);
    return teamSaid(json, await send({ key: `team:${file}`, payload: built.payload, force: asked?.force === true }));
  }));

  on("POST", "/api/memories/team/delete", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    return teamSaid(json, await team.remove(String(asked?.file ?? "")));
  }));

  on("POST", "/api/memories/team/undo", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    return teamSaid(json, await team.undo(String(asked?.id ?? "")));
  }));

  on("POST", "/api/memories/team/import", async (req, res, url, json) => failing(json, async () => {
    const folder = await hubFolder();
    if (!folder) return json({ state: "gone", why: "the hub has no team memory folder" }, 404);
    return teamSaid(json, await team.importFolder(folder));
  }));
}
