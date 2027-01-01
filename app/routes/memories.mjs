import { MemoryError } from "../lib/local-memories.mjs";

const MAX_PICK = 100;

const ids = (value) => (Array.isArray(value) ? [...new Set(value.map(String))].slice(0, MAX_PICK) : []);

export function registerMemoryRoutes(on, { local, bodyOf = async () => ({}) }) {
  async function failing(json, run) {
    try {
      return await run();
    } catch (error) {
      if (error instanceof MemoryError) return json({ state: "bad", why: error.why }, error.status);
      return json({ state: "down", why: String(error?.message || error).slice(0, 300) }, 500);
    }
  }

  on("GET", "/api/memories/mine", async (req, res, url, json) => failing(json, async () => json({ state: "ok", ...(await local.list()) })));

  on("GET", "/api/memories/mine/one", async (req, res, url, json) => failing(json, async () => json({ state: "ok", memory: await local.one(url.searchParams.get("id")) })));

  on("POST", "/api/memories/mine/status", async (req, res, url, json) => failing(json, async () => {
    const asked = await bodyOf(req);
    return json({ state: "ok", memories: await local.statuses(ids(asked?.ids)) });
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
}
