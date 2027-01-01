import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deploymentPlaces } from "./env.mjs";

const PLACE = /^[a-z0-9.-]+(?::\d+)?(?:\/[\w.~/-]*)?$/;
const STROKE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]{1,600}$/;
const COLOR = /^#[0-9a-f]{3,8}$/i;
const FOLDER = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const MOST = 60;

function cleanService(one) {
  const at = String(one?.at || "").trim().toLowerCase().replace(/\/+$/, "");
  const name = String(one?.name || "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 40);
  if (!PLACE.test(at) || !name) return null;
  const path = STROKE.test(String(one.path || "")) ? String(one.path) : "";
  const dot = Array.isArray(one.dot) && one.dot.length === 3 && one.dot.every((n) => Number.isFinite(n)) ? one.dot : null;
  const color = COLOR.test(String(one.color || "")) ? one.color : "";
  return { at, name, ...(path ? { path } : {}), ...(path && dot && color ? { dot, color } : {}) };
}

export function cleanLinkServices(raw) {
  return Array.isArray(raw) ? raw.map(cleanService).filter(Boolean).slice(0, MOST) : [];
}

export function readLinkServices({ folder, repo = "", hub = "", shipped }) {
  if (!FOLDER.test(String(folder || ""))) return [];
  const file = [join(shipped, folder), ...deploymentPlaces({ hub, repo, dir: folder })]
    .map((place) => join(place, "links.json"))
    .find((one) => existsSync(one));
  if (!file) return [];
  try { return cleanLinkServices(JSON.parse(readFileSync(file, "utf8"))); } catch { return []; }
}
