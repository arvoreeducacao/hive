export function registerMacRoutes(on, { bodyOf, macs }) {
  on("GET", "/api/macs", async (req, res, url, json) => json({ macs: macs().list() }));

  on("POST", "/api/macs", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const said = await macs().pair({ address: String(asked.address || ""), code: String(asked.code || "") });
    return json(said, said.error ? 400 : 200);
  });

  on("POST", "/api/macs/again", async (req, res, url, json) => {
    const said = macs().again(String((await bodyOf(req)).id || ""));
    return said.error ? json(said, 404) : json(said);
  });

  on("POST", "/api/macs/forget", async (req, res, url, json) => {
    const said = macs().forget(String((await bodyOf(req)).id || ""));
    return said.error ? json(said, 404) : json(said);
  });
}
