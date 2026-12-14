const ANSI = /\x1b\[[0-9;]*m/g;

export function antigravityKnownServers(listText) {
  const names = [];
  for (const raw of String(listText || "").replace(ANSI, "").split("\n")) {
    const cells = raw.trim().split(/\s+/);
    if (cells.length < 3 || cells[0] === "NAME") continue;
    if (cells[0]) names.push(cells[0]);
  }
  return names;
}

export function antigravityServerToAdd(mcpJsonText, wanted, known = []) {
  if (!wanted || known.includes(wanted)) return null;
  let parsed;
  try { parsed = JSON.parse(mcpJsonText || "{}"); } catch { return null; }
  const server = parsed?.mcpServers?.[wanted];
  if (!server || typeof server.url !== "string" || (server.type && server.type !== "http")) return null;
  return { name: wanted, url: server.url };
}
