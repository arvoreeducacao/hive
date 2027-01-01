import { fewAtOnce } from "../lib/few-at-once.mjs";

const FRESH_MS = 10 * 60_000;
const EMPTY_FRESH_MS = 60_000;
const KEPT = 200;
const AT_ONCE = 3;

const GITHUB = /^https:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/(pull|issues|commit)\/([0-9a-f]{1,40})(?:[/?#]|$)|\/?(?:[?#]|$))/i;
const DRIVE_ITEM = /^\/drive\/i\/([\w-]{4,64})(?:\/|$)/;

const oneLine = (text) => String(text || "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 240);

export function aboutGithub(url) {
  const m = GITHUB.exec(String(url));
  if (!m) return null;
  const [, owner, repo, kind, id] = m;
  if (/^\.+$/.test(owner) || /^\.+$/.test(repo)) return null;
  const place = `repos/${owner}/${repo.replace(/\.git$/, "")}`;
  if (!kind) return { path: place, read: (said) => ({ title: said.description }) };
  if (kind === "commit") return id.length < 7 ? null : { path: `${place}/commits/${id}`, read: (said) => ({ title: String(said.commit?.message || "").split("\n")[0] }) };
  if (!/^\d+$/.test(id)) return null;
  return {
    path: `${place}/issues/${id}`,
    read: (said) => ({ title: said.title, state: said.pull_request?.merged_at ? "merged" : said.state === "open" && said.draft ? "draft" : said.state })
  };
}

export function driveItemOf(url, origin) {
  try {
    const at = new URL(url);
    return origin && at.origin === new URL(origin).origin ? DRIVE_ITEM.exec(at.pathname)?.[1] || "" : "";
  } catch {
    return "";
  }
}

export function createLinkFacts({ github, drive, driveTitle, now = Date.now }) {
  const held = new Map();
  const turn = fewAtOnce(AT_ONCE);

  async function read(url) {
    const hub = aboutGithub(url);
    if (hub) {
      const said = await github(hub.path);
      return said ? hub.read(said) : {};
    }
    const item = driveItemOf(url, (await drive())?.url);
    return item ? { title: await driveTitle(item) } : {};
  }

  return async function about(url) {
    const kept = held.get(url);
    if (kept && now() - kept.at < (kept.settled && !kept.title ? EMPTY_FRESH_MS : FRESH_MS)) return kept.facts;
    const row = { at: now(), settled: false, title: "" };
    row.facts = turn(() => read(url)).catch(() => ({})).then((said) => {
      row.settled = true;
      row.title = oneLine(said.title);
      return { title: row.title, state: ["open", "closed", "merged", "draft"].includes(said.state) ? said.state : "" };
    });
    held.delete(url);
    held.set(url, row);
    while (held.size > KEPT) held.delete(held.keys().next().value);
    return row.facts;
  };
}

export function registerLinkRoutes(on, { services, about }) {
  on(null, "/api/links/services", async (req, res, url, json) => json({ services: services() }));
  on(null, "/api/links/about", async (req, res, url, json) => {
    const link = String(url.searchParams.get("url") || "");
    if (!/^https:\/\//i.test(link) || link.length > 2048) return json({ error: "send the https address of a link" }, 400);
    return json(await about(link));
  });
}
