export function registerArtifactRoutes(on, context) {
  const {
    bodyOf,
    isSeatName,
    keepArtifact,
    artifactIndex,
    keptArtifacts,
    ARTIFACT_HOME,
    readFileSync,
    join,
    now = Date.now
  } = context;

  on("POST", "/api/artifact/keep", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    const index = await keepArtifact({
      session: asked.name,
      where: asked.where === "cloud" ? "cloud" : "local",
      path: String(asked.path || ""),
      label: String(asked.label || ""),
      url: String(asked.url || ""),
      at: Number(asked.at) || now()
    });
    return json(index, index.error ? 404 : 200);
  });

  on(null, "/api/artifacts", async (req, res, url, json) => {
    return json({ pages: keptArtifacts() });
  });

  on(null, "/api/artifact/page", async (req, res, url, json) => {
    const key = String(url.searchParams.get("key") || "");
    if (!/^[a-f0-9]{12}$/.test(key)) return json({ error: "that is not a page this hive kept" }, 400);
    const index = artifactIndex(key);
    const versions = index?.versions || [];
    const wanted = Number(url.searchParams.get("v")) || 0;
    const pick = versions.find((version) => version.n === wanted) || versions[versions.length - 1];
    if (!pick) return json({ error: "nothing kept for that page" }, 404);
    let html;
    try { html = readFileSync(join(ARTIFACT_HOME, key, `v${pick.n}.html`)); } catch {
      return json({ error: "that version is no longer on disk" }, 404);
    }
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      "content-length": html.length
    });
    return res.end(html);
  });
}
