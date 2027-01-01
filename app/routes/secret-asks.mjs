import { FILL_FIELDS_MAX, FILL_NAME_MAX, SECRET_WAIT_MAX_MS } from "../lib/secret-asks.mjs";
import { fieldsToAsk } from "../lib/secret-code.mjs";

export function registerSecretAskRoutes(on, { bodyOf, secrets, placeOf = async () => null, aim = null, moved = () => {} }) {
  const settled = (said) => {
    if (!said.error) moved();
    return said;
  };

  on("POST", "/api/secrets/ask", async (req, res, url, json) => {
    const data = await bodyOf(req);
    if (data.where === "cloud") return json({ error: "a secret is only kept on this machine — ask for it from a local chat" }, 409);
    const envKey = String(data.envKey || "").trim();
    const opened = settled(secrets.open({ seat: data.seat, label: data.label, why: data.why, url: data.url, code: data.code, envKey, place: envKey ? await placeOf(envKey) : null }));
    return json(opened, opened.error ? 400 : 200);
  });

  on("POST", "/api/secrets/fill", async (req, res, url, json) => {
    const data = await bodyOf(req);
    if (data.where === "cloud") return json({ error: "a secret is only typed on this machine — fill it from a local chat" }, 409);
    if (!aim) return json({ error: "this hive cannot fill a page" }, 409);
    const asked = Array.isArray(data.fields) ? data.fields : [];
    if (!asked.length || asked.length > FILL_FIELDS_MAX) return json({ error: `give between 1 and ${FILL_FIELDS_MAX} fields` }, 400);
    const names = asked.map((one) => String(one?.field || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, FILL_NAME_MAX));
    if (names.some((one) => !one)) return json({ error: "say what goes in each field, like password or card number" }, 400);
    const aimed = await aim(data.seat, asked);
    if (aimed.error) return json({ error: aimed.error }, 400);
    const fields = fieldsToAsk(names, aimed.spots);
    const opened = settled(secrets.openFill({ seat: data.seat, why: data.why, page: aimed.page, mark: aimed.mark, item: data.item, account: data.account, fields }));
    return json(opened, opened.error ? 400 : 200);
  });

  on("GET", "/api/secrets/ask", async (req, res, url, json) => {
    const said = secrets.status({ id: url.searchParams.get("id"), seat: url.searchParams.get("seat") || "" });
    return json(said, said.error ? 404 : 200);
  });

  on("POST", "/api/secrets/cancel", async (req, res, url, json) => {
    const data = await bodyOf(req);
    return json(settled(secrets.cancel({ id: data.id, seat: data.seat })));
  });

  on("GET", "/api/secrets/pending", async (req, res, url, json) => json({ asks: secrets.pending(), waitMs: SECRET_WAIT_MAX_MS }));

  on("POST", "/api/secrets/answer", async (req, res, url, json) => {
    const data = await bodyOf(req);
    const said = settled(data.decline ? secrets.decline({ id: data.id }) : await secrets.answer({ id: data.id, value: data.value, vault: typeof data.vault === "boolean" ? data.vault : undefined, values: data.values, pick: data.pick }));
    return json(said.error ? said : { ask: said.ask }, said.error ? 409 : 200);
  });
}
