import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { memoFile } from "./file-memo.mjs";
import { slackWords } from "../../server/slack/slack-note.mjs";

export const ERRAND_MAX = 60;
const SEAT = /^[a-z0-9][a-z0-9_-]{0,79}$/;

export const errandsFile = (home) => join(home, "errands.json");

export const oneLine = (text, max = ERRAND_MAX) =>
  String(text || "").replace(/\s+/g, " ").trim().slice(0, max);

function objectIn(text) {
  try {
    const said = JSON.parse(text);
    return said && typeof said === "object" && !Array.isArray(said) ? said : {};
  } catch { return {}; }
}

const heldObject = memoFile(objectIn);

export function readErrands(home) {
  return { ...heldObject(errandsFile(home)) };
}

export function noteErrand(home, { seat, errand, asked = "", at = 0, race = 0, by = "" }) {
  const name = String(seat || "").trim().toLowerCase();
  const label = oneLine(errand);
  const parent = String(by || "").trim().toLowerCase();
  if (!SEAT.test(name)) return { error: "an errand needs a seat and a line" };
  if (!label && !parent) return { error: "an errand needs a seat and a line, or the chat that opened it" };
  if (parent && (!SEAT.test(parent) || parent === name)) return { error: "the chat that opened it is another seat, by name" };
  const all = readErrands(home);
  const of = Math.floor(Number(race?.of ?? race) || 0);
  all[name] = { errand: label, asked: oneLine(slackWords(asked), 400), at: at || 0, endedAt: 0, prs: [], ...(of > 1 ? { race: of } : {}), ...(parent ? { by: parent, told: -1 } : {}) };
  try {
    mkdirSync(dirname(errandsFile(home)), { recursive: true });
    writeFileSync(errandsFile(home), `${JSON.stringify(all, null, 2)}\n`);
  } catch (wrong) { return { error: String(wrong?.message || wrong) }; }
  return { errands: all };
}

export function markTold(home, seat, told) {
  const name = String(seat || "").trim().toLowerCase();
  const all = readErrands(home);
  if (!all[name] || !Number.isFinite(told)) return { error: "no errand to mark" };
  all[name] = { ...all[name], told };
  try { writeFileSync(errandsFile(home), `${JSON.stringify(all, null, 2)}\n`); } catch (wrong) { return { error: String(wrong?.message || wrong) }; }
  return { errands: all };
}

export const ERRAND_KEPT_FOR = 14 * 24 * 60 * 60 * 1000;

export function keepErrands(home, sessions, { now = Date.now(), prsOf = () => [] } = {}) {
  const live = new Map((sessions || []).map((seat) => [String(seat.name || "").toLowerCase(), seat]));
  const all = readErrands(home);
  const left = {};
  let changed = false;
  let dropped = 0;

  for (const [seat, one] of Object.entries(all)) {
    const here = live.get(seat);
    if (here) {
      const prs = [...new Set(prsOf(here.name) || [])];
      const same = one.endedAt === 0 && String(one.prs || []) === String(prs);
      left[seat] = same ? one : { ...one, endedAt: 0, prs };
      if (!same) changed = true;
      continue;
    }
    const ended = one.endedAt || now;
    if (now - ended > ERRAND_KEPT_FOR) { dropped += 1; changed = true; continue; }
    left[seat] = one.endedAt ? one : { ...one, endedAt: ended };
    if (!one.endedAt) changed = true;
  }

  if (!changed) return { errands: all, dropped: 0 };
  try { writeFileSync(errandsFile(home), `${JSON.stringify(left, null, 2)}\n`); } catch {}
  return { errands: left, dropped };
}

export const withErrands = (sessions, errands) =>
  (sessions || []).map((seat) => {
    const one = errands?.[String(seat.name || "").toLowerCase()];
    return one ? { ...seat, errand: one.errand, asked: one.asked || "", ...(one.race > 1 ? { race: one.race } : {}), ...(one.by ? { by: one.by } : {}) } : seat;
  });

export const errandOf = (errands, seat) => errands?.[String(seat || "").trim().toLowerCase()]?.errand || "";

export function forgetOldKin(home, seat) {
  const name = String(seat || "").trim().toLowerCase();
  if (!SEAT.test(name)) return { errands: readErrands(home), dropped: 0 };
  const all = readErrands(home);
  const left = {};
  let dropped = 0;
  for (const [one, row] of Object.entries(all)) {
    if (row?.by === name && row.endedAt) { dropped += 1; continue; }
    left[one] = row;
  }
  if (!dropped) return { errands: all, dropped: 0 };
  try {
    mkdirSync(dirname(errandsFile(home)), { recursive: true });
    writeFileSync(errandsFile(home), `${JSON.stringify(left, null, 2)}\n`);
  } catch (wrong) { return { error: String(wrong?.message || wrong) }; }
  return { errands: left, dropped };
}

export const goneKin = (errands, alive) => {
  const here = new Set((alive || []).map((seat) => String(seat?.name || "").toLowerCase()).filter(Boolean));
  return Object.entries(errands || {})
    .filter(([seat, one]) => one?.by && one.endedAt && !here.has(seat) && here.has(one.by))
    .map(([seat, one]) => ({
      name: seat,
      by: one.by,
      errand: one.errand || "",
      endedAt: one.endedAt,
      prs: [...new Set(one.prs || [])]
    }))
    .sort((a, b) => a.endedAt - b.endedAt);
};

export function byErrand(sessions) {
  const errands = [];
  const index = new Map();
  const loose = [];
  for (const seat of sessions || []) {
    const label = seat.errand || "";
    if (!label) { loose.push(seat); continue; }
    if (!index.has(label)) {
      const one = { errand: label, asked: seat.asked || "", seats: [] };
      index.set(label, one);
      errands.push(one);
    }
    index.get(label).seats.push(seat);
  }
  return { errands, loose };
}
