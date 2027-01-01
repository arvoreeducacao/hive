import { esc, st } from "./core.js";

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`\u2060]+/gi;

const LABEL_MAX = 30;

const known = { services: [], asked: null };

const SHORT_ID = /^[A-Z][A-Z0-9]{1,7}-\d{1,7}$/;

const DRIVE_ITEM = /^https?:\/\/([^/\s]+)\/drive\/i\/([\w-]+)/;

const TITLE_MAX = 44;

const pageTitles = new Map();

const pageOfLink = (url) => {
  const [, host, id] = DRIVE_ITEM.exec(String(url || "")) || [];
  return id ? `${host.toLowerCase()}/${id}` : "";
};

function titlePage(url, title) {
  const page = pageOfLink(url);
  if (page && title) pageTitles.set(page, title);
}

function trimUrl(raw) {
  let url = String(raw).replace(/[.,;:!?…*]+$/, "");
  for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    while (url.endsWith(close) && url.split(close).length > url.split(open).length) url = url.slice(0, -1).replace(/[.,;:!?]+$/, "");
  }
  return url;
}

function linksIn(text) {
  const said = String(text ?? "");
  const found = [];
  for (const m of said.matchAll(URL_IN_TEXT)) {
    if (/[\p{L}\p{N}_]/u.test(said[m.index - 1] || "")) continue;
    const url = trimUrl(m[0]);
    if (parsed(url)) found.push({ start: m.index, end: m.index + url.length, url });
  }
  return found;
}

function parsed(url) {
  try {
    const at = new URL(url);
    return /^https?:$/.test(at.protocol) && at.hostname ? at : null;
  } catch {
    return null;
  }
}

function shorten(label, max = LABEL_MAX) {
  const chars = Array.from(String(label).replace(/\s+/g, " ").trim());
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("");
}

function wordsOf(slug) {
  try { return decodeURIComponent(slug).replace(/[-_+\s]+/g, " ").trim(); } catch { return ""; }
}

function githubFace(at) {
  const [owner, repo, kind, ...rest] = at.pathname.split("/").filter(Boolean);
  const face = { service: "github", name: "GitHub", icon: "i-github" };
  if (!owner || !repo) return { ...face, label: owner ? shorten(owner) : "GitHub" };
  const place = `${owner}/${repo}`;
  const n = /^\d+$/.test(rest[0] || "") ? rest[0] : "";
  if (kind === "pull" && n) return { ...face, kind: "pr", key: `${place}#${n}`, place, label: `PR #${n}` };
  if (kind === "issues" && n) return { ...face, kind: "issue", place, label: `Issue #${n}` };
  if (kind === "commit" && /^[0-9a-f]{7,40}$/i.test(rest[0] || "")) return { ...face, kind: "commit", place, label: `${shorten(repo, 20)} ${rest[0].slice(0, 7)}` };
  if (kind === "blob" && rest.length > 1) return { ...face, kind: "file", place, label: shorten(safeDecode(rest.at(-1))) };
  return { ...face, kind: "repo", place, label: shorten(repo.replace(/\.git$/, "")) };
}

function safeDecode(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

function figmaFace(at) {
  const [kind, , slug] = at.pathname.split("/").filter(Boolean);
  const title = /^(?:file|design|proto|board|slides|make|buzz|site)$/.test(kind || "") ? wordsOf(slug || "") : "";
  return { service: "figma", name: "Figma", icon: "i-figma", label: title ? shorten(title) : "Figma", title };
}

function slackThread(at) {
  const m = /^\/archives\/([A-Z0-9]+)(?:\/p(\d{10})(\d{6}))?/.exec(at.pathname);
  if (!m?.[2]) return "";
  return `${m[1]}:${at.searchParams.get("thread_ts") || `${m[2]}.${m[3]}`}`;
}

function servedFace(at, services) {
  const here = `${at.host}${at.pathname}`.toLowerCase();
  const inside = (place) => here === place || here.startsWith(place.endsWith("/") ? place : `${place}/`);
  const found = services.filter((one) => inside(one.at)).sort((a, b) => b.at.length - a.at.length)[0];
  if (!found) return null;
  const id = at.pathname.split("/").map((one) => one.toUpperCase()).findLast((one) => SHORT_ID.test(one)) || "";
  return { service: "named", name: found.name, mark: found, icon: "i-globe", label: shorten(id ? `${found.name} ${id}` : found.name) };
}

function faceOfLink(url, services = known.services) {
  const at = parsed(url);
  if (!at) return null;
  const host = at.hostname.toLowerCase();
  const served = servedFace(at, services);
  const title = pageTitles.get(pageOfLink(url));
  if (title) return { service: "page", name: served?.name || at.host, icon: "i-doc", label: shorten(title, TITLE_MAX), title };
  if (served) return served;
  if (host === "github.com" || host === "www.github.com") return githubFace(at);
  if (host === "figma.com" || host === "www.figma.com") return figmaFace(at);
  if (host === "slack.com" || host.endsWith(".slack.com")) return { service: "slack", name: "Slack", icon: "i-slack", label: "Slack", thread: slackThread(at) };
  const label = shorten(at.host.replace(/^www\./i, ""));
  return { service: "site", name: label, icon: "i-globe", label };
}

function markSvg(mark) {
  return `<svg class="lk-i lk-mark" viewBox="7 7 86 86" aria-hidden="true"><path d="${esc(mark.path)}" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>${mark.dot ? `<circle cx="${Number(mark.dot[0])}" cy="${Number(mark.dot[1])}" r="${Number(mark.dot[2])}" fill="${esc(mark.color)}"/>` : ""}</svg>`;
}

const faceIcon = (face) => (face.mark?.path ? markSvg(face.mark) : `<svg class="lk-i" aria-hidden="true"><use href="#${face.icon}"/></svg>`);

const PR_STATES = ["open", "draft", "merged", "closed"];

const stateOfPr = (key) => [(st.prs || []).find((one) => one.key === key)?.state, st.prSeen?.get(key)?.state].find((state) => PR_STATES.includes(state)) || "unknown";

function learnLinkServices(ask = (path) => fetch(path)) {
  known.asked ||= Promise.resolve(ask("/api/links/services"))
    .then((r) => (r.ok ? r.json() : null))
    .then((said) => { if (Array.isArray(said?.services)) known.services = said.services; })
    .catch(() => { known.asked = null; });
  return known.asked;
}

const setLinkServices = (services) => { known.services = services; };

export { LABEL_MAX, faceIcon, faceOfLink, learnLinkServices, linksIn, parsed, setLinkServices, shorten, stateOfPr, titlePage, trimUrl };
