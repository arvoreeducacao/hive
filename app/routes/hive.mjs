export function registerHiveRoutes(on, { collect, secretAsks = null }) {
  on(null, "/api/hive", async (req, res, url, json) => {
    const seen = await collect();
    return json(secretAsks ? { ...seen, secretAsks: secretAsks() } : seen);
  });
}
