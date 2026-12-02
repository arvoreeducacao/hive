const ASKED_CAP = 60;

const namesIn = (raw, isSeatName) => [...new Set((Array.isArray(raw) ? raw : []).slice(0, ASKED_CAP).map((one) => String(one || "")).filter(isSeatName))];

function serversIn(raw, isSeatName) {
  const seen = new Set();
  const out = [];
  for (const one of (Array.isArray(raw) ? raw : []).slice(0, ASKED_CAP)) {
    const seat = String(one?.seat || "");
    const pid = Number(one?.pid);
    if (!isSeatName(seat) || !Number.isInteger(pid) || pid <= 1 || seen.has(pid)) continue;
    seen.add(pid);
    out.push({ seat, pid });
  }
  return out;
}

export function registerResourceRoutes(on, { bodyOf, isSeatName, resourcesReport, restChat, stopServer }) {
  on(null, "/api/resources", async (req, res, url, json) => json(await resourcesReport({ force: !!url.searchParams.get("force") })));

  on("POST", "/api/resources/free", async (req, res, url, json) => {
    const data = await bodyOf(req);
    const chats = namesIn(data.chats, isSeatName);
    const servers = serversIn(data.servers, isSeatName);
    if (!chats.length && !servers.length) return json({ error: "name the chats to rest or the servers to stop" }, 400);
    const before = await resourcesReport({ force: true });
    const mayRest = new Set(before.freeable.chats);
    const mayStop = new Set(before.freeable.servers.map((one) => `${one.seat}:${one.pid}`));
    const bytesOf = new Map(before.chats.map((one) => [one.name, one.bytes]));
    const serverBytes = new Map(before.chats.flatMap((one) => one.servers.map((server) => [server.pid, server.bytes])));
    const rested = [];
    const stopped = [];
    const refused = [];
    let freedBytes = 0;
    for (const { seat, pid } of servers) {
      if (!mayStop.has(`${seat}:${pid}`)) { refused.push({ seat, pid, error: "that server belongs to a chat that is working, or is gone" }); continue; }
      const said = await stopServer(seat, pid);
      if (said?.ok) { stopped.push({ seat, pid }); freedBytes += serverBytes.get(pid) || 0; }
      else refused.push({ seat, pid, error: said?.error || "the server did not stop" });
    }
    for (const name of chats) {
      if (!mayRest.has(name)) { refused.push({ name, error: "this chat is busy, already asleep, or cannot sleep" }); continue; }
      const said = await restChat(name);
      if (said?.ok) { rested.push(name); freedBytes += bytesOf.get(name) || 0; }
      else refused.push({ name, error: said?.error || "the chat did not go to sleep" });
    }
    return json({ rested, stopped, refused, freedBytes, resources: await resourcesReport({ force: true }) });
  });
}
