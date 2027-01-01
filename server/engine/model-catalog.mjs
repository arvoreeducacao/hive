import { compareVersions } from "./claude-binary.mjs";
import { MODEL_MANIFEST } from "./model-manifest.mjs";

const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

const bareId = (id) => String(id || "").replace(/\[[^\]]*\]/g, "").replace(/-\d{8}$/, "").trim().toLowerCase();

function entryFor(catalog, row) {
  const ids = [row.resolved, row.value].map(bareId).filter((id) => id && id !== "default");
  for (const id of ids) {
    const bySlug = catalog.models.find((m) => bareId(m.slug) === id);
    if (bySlug) return bySlug;
  }
  for (const id of ids) {
    const byAlias = catalog.models.find((m) => (m.aliases || []).some((alias) => bareId(alias) === id));
    if (byAlias) return byAlias;
  }
  return null;
}

function releasedLately(releasedAt, now) {
  const at = Date.parse(releasedAt || "");
  return Number.isFinite(at) && now >= at && now - at < NEW_FOR_MS;
}

function needsUpdateRows(catalog, seen, version) {
  if (!version) return [];
  return catalog.models
    .filter((m) => m.status === "current" && m.minVersion && !seen.has(m.slug) && compareVersions(version, m.minVersion) < 0)
    .map((m) => ({
      value: m.slug,
      label: m.name,
      description: "",
      context: "",
      group: "",
      isDefault: false,
      efforts: [],
      defaultEffort: "",
      badges: [],
      needsVersion: m.minVersion,
    }));
}

export function withModelManifest(agent, rows, { version = "", now = Date.now(), manifest = MODEL_MANIFEST } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const catalog = manifest?.providers?.[agent];
  if (!catalog) return list;
  const seen = new Set();
  const dressed = list.map((row) => {
    const entry = entryFor(catalog, row);
    if (!entry) return row;
    seen.add(entry.slug);
    const badges = row.badges || [];
    const fresh = entry.status === "current" && releasedLately(entry.releasedAt, now) && !badges.includes("new");
    return {
      ...row,
      label: row.label && row.label !== row.value ? row.label : entry.name,
      legacy: entry.status === "legacy",
      badges: fresh ? [...badges, "new"] : badges,
    };
  });
  return [...dressed, ...needsUpdateRows(catalog, seen, version)];
}

export const runnableModels = (rows) => (Array.isArray(rows) ? rows : []).filter((row) => !row?.needsVersion);

export const modelsNeedingUpdate = (rows) => (Array.isArray(rows) ? rows : []).filter((row) => row?.needsVersion);
