export function registerStorageRoutes(on, { storageNow, cleanStorageOnce, dropShelfCopy }) {
  on(null, "/api/storage", async (req, res, url, json) => {
    return json(await storageNow({ force: !!url.searchParams.get("force") }));
  });

  on("POST", "/api/storage/clean", async (req, res, url, json) => {
    const stamp = await cleanStorageOnce();
    return json({ ...(await storageNow({ force: true })), freed: stamp.freed });
  });

  on("POST", "/api/storage/shelf/remove", async (req, res, url, json) => {
    const said = await dropShelfCopy();
    return json(said, said.error ? 400 : 200);
  });
}
