const MOST_CHATS = 200;
const LOGIN_NAME = /^[a-z0-9][a-z0-9-]{0,30}$/;

export function registerAccountRoutes(on, context) {
  const {
    accountWishes,
    isSeatName,
    bodyOf,
    settingsEffort,
    agentCatalog,
    readAccounts,
    readLedger,
    hiveHome,
    noteBack,
    invalidateAccountCache,
    runAccount
  } = context;

  on(null, "/api/effort", async (req, res, url, json) => {
    try {
      return json({ effort: await settingsEffort() });
    } catch (wrong) {
      return json({ effort: "", error: String(wrong?.message || wrong) });
    }
  });

  on(null, "/api/catalog", async (req, res, url, json) => {
    const agent = String(url.searchParams.get("agent") || "claude");
    try {
      return json({ agent, models: await agentCatalog(agent) });
    } catch (wrong) {
      return json({ agent, models: [], error: String(wrong?.message || wrong) });
    }
  });

  on(null, "/api/accounts", async (req, res, url, json) => {
    const [list, ledger] = await Promise.all([readAccounts(), readLedger(hiveHome).catch(() => ({}))]);
    for (const account of list) {
      if (!account.loggedIn || ledger[account.name]?.why !== "login") continue;
      delete ledger[account.name];
      await noteBack(hiveHome, account.name).catch(() => {});
    }
    return json({ accounts: list.map((account) => ({ ...account, spent: ledger[account.name] || null })), oldCli: !list.length });
  });

  on("POST", "/api/account", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    invalidateAccountCache();
    try {
      return json(await runAccount(String(asked.action || ""), asked));
    } catch (wrong) {
      return json({ error: String(wrong.message || wrong).slice(0, 200) }, 400);
    }
  });

  on("POST", "/api/seat/account", async (req, res, url, json) => {
    const asked = await bodyOf(req);
    const wishes = accountWishes?.();
    if (!wishes) return json({ error: "the hive is still starting" }, 503);
    const listed = Array.isArray(asked.names) ? asked.names.map(String) : [];
    if (listed.length > MOST_CHATS) return json({ error: `move at most ${MOST_CHATS} chats at once` }, 400);
    const names = listed.filter((name) => isSeatName(name));
    if (!names.length || names.length !== listed.length) return json({ error: "name the chats to move" }, 400);
    if (asked.cancel === true) return json({ results: names.map((name) => ({ name, ok: true, cancelled: wishes.cancel(name) })) });
    const account = String(asked.account || "").trim();
    if (!LOGIN_NAME.test(account)) return json({ error: "no login goes by that name" }, 400);
    return json({ results: await wishes.move(names, account) });
  });
}
