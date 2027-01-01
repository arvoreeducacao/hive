export function registerBondRoutes(on, context) {
  const { bodyOf, desk, invites = async () => [] } = context;
  const said = (json, done) => json(done.error ? { error: done.error, unknown: !!done.unknown } : done, done.error ? 409 : 200);

  on("GET", "/api/bonds", async (req, res, url, json) => {
    const seat = String(url.searchParams.get("seat") || "");
    const rows = desk.rows();
    const bonds = seat ? rows.filter((one) => one.mine === seat) : rows;
    if (url.searchParams.get("people") === "0") return json({ people: [], bonds });
    const [found, open] = await Promise.all([
      desk.people(!!url.searchParams.get("force")),
      url.searchParams.get("invites") ? invites().catch(() => []) : []
    ]);
    return json({
      reached: !!found,
      people: (found || []).map(({ dev, key, knownAt, up, takes }) => ({ dev, key, knownAt, up, takes })),
      invites: open,
      bonds
    });
  });

  on("POST", "/api/bonds/ask", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const done = await desk.ask({ seat: String(asked.name || ""), person: String(asked.person || ""), why: String(asked.why || ""), by: asked.by === "person" ? "person" : "chat" });
    if (done.error) return said(json, done);
    return json({ ok: true, id: done.bond.id, person: done.person.dev, up: done.person.up, already: done.already || "" });
  });

  on("POST", "/api/bonds/say", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const done = await desk.say({ seat: String(asked.name || ""), to: String(asked.to || ""), text: String(asked.text || "") });
    return done.error ? said(json, done) : json({ ok: true, handle: done.handle, person: done.bond.dev, title: done.bond.title });
  });

  on("POST", "/api/bonds/answer", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const done = await desk.answer({ id: String(asked.id || ""), ok: asked.ok === true, seat: String(asked.seat || "") });
    return done.error ? said(json, done) : json({ ok: true });
  });

  on("POST", "/api/bonds/end", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const done = await desk.end({ id: String(asked.id || ""), seat: String(asked.name || ""), to: String(asked.to || ""), by: asked.by === "person" ? "person" : "chat" });
    return done.error ? said(json, done) : json({ ok: true });
  });
}
