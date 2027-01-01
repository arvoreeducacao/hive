const CHATS_MAX = 60;

export function registerHiveRoutes(on, { collect, secretAsks = null, seatMoves = () => [], doing = async () => ({}), saw = () => false, placed = async () => false, isChat = () => true, bodyOf = async () => ({}), internet = async () => ({ off: false, since: 0 }) }) {
  on(null, "/api/hive", async (req, res, url, json) => {
    const seen = await collect();
    const moves = seatMoves();
    return json(secretAsks || moves.length ? { ...seen, ...(secretAsks ? { secretAsks: secretAsks() } : {}), ...(moves.length ? { seatMoves: moves } : {}) } : seen);
  });

  on("GET", "/api/doing", async (req, res, url, json) => {
    const names = String(url.searchParams.get("chats") || "").split(",").filter(Boolean).slice(0, CHATS_MAX);
    return json({ doing: names.length ? await doing(names) : {} });
  });

  on("POST", "/api/seen", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    return json({ ok: !!saw(String(asked?.chat || ""), String(asked?.at || "")) });
  });

  on("POST", "/api/on-screen", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const names = (list) => (Array.isArray(list) ? list.map(String).filter(isChat) : []);
    return json({ ok: !!(await placed({ on: names(asked?.on), off: names(asked?.off), archived: names(asked?.archived) })) });
  });

  on("GET", "/api/internet", async (req, res, url, json) => json(await internet({ fresh: url.searchParams.get("fresh") === "1" })));
}
