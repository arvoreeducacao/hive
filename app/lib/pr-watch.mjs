import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { memoFile } from "./file-memo.mjs";
import { checkStatus, isFailing } from "./pr-checks.mjs";
import { PR_WAKE_KINDS, readWake, wakeText } from "../assets/pr-wake.mjs";
import { renameOverSync } from "../../server/engine/rename-over.mjs";

export { PR_WAKE_KINDS, readWake, wakeText };

export const PR_WATCH_FILE = "pr-watch.json";
export const PR_WATCH_EVERY_MS = 2 * 60 * 1000;
export const PR_WATCH_WAKE_CAP = 12;
export const PR_WATCH_FAILURES_MAX = 8;
export const PR_WATCH_RATE_PAUSE_MS = 10 * 60 * 1000;
export const PR_WATCH_SAID_MAX = 120;

const SEAT_NAME = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const PR_KEY = /^[\w.-]+\/[\w.-]+#\d+$/;
const HTML_NOTE = /<!--[\s\S]*?-->/g;
const STATES = { OPEN: "open", MERGED: "merged", CLOSED: "closed" };
const MERGEABILITY = { MERGEABLE: "mergeable", CONFLICTING: "conflicting" };
const REVIEW_DECISION = { APPROVED: "approved", CHANGES_REQUESTED: "changes-requested", REVIEW_REQUIRED: "review-required" };
const VERDICT_ONLY = ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"];

const wholeAtLeast = (value, low) => Number.isInteger(value) && value >= low;
const namesIn = (snapshot, group) => (Array.isArray(snapshot?.checks?.[group]) ? snapshot.checks[group] : []);

function keptPrs(raw) {
  const prs = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return prs;
  for (const [key, one] of Object.entries(raw)) {
    if (!PR_KEY.test(key) || !one || typeof one !== "object") continue;
    prs[key] = {
      snapshot: one.snapshot && typeof one.snapshot === "object" && !Array.isArray(one.snapshot) ? one.snapshot : null,
      failures: wholeAtLeast(one.failures, 0) ? one.failures : 0
    };
  }
  return prs;
}

function keptWatch(one) {
  if (!one || typeof one !== "object" || !Number.isFinite(one.since)) return null;
  return {
    since: one.since,
    wakes: wholeAtLeast(one.wakes, 0) ? one.wakes : 0,
    cap: wholeAtLeast(one.cap, 1) ? one.cap : PR_WATCH_WAKE_CAP,
    prs: keptPrs(one.prs),
    left: [...new Set((Array.isArray(one.left) ? one.left : []).filter((key) => PR_KEY.test(String(key))))]
  };
}

const heldJson = memoFile((text) => {
  try { return JSON.parse(text); } catch { return null; }
});

export function readWatches(home) {
  const raw = heldJson(join(home, PR_WATCH_FILE));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const watches = {};
  for (const [name, one] of Object.entries(raw)) {
    const watch = SEAT_NAME.test(name) ? keptWatch(one) : null;
    if (watch) watches[name] = watch;
  }
  return watches;
}

export function writeWatches(home, watches) {
  mkdirSync(home, { recursive: true });
  const file = join(home, PR_WATCH_FILE);
  writeFileSync(`${file}.tmp`, JSON.stringify(watches, null, 2));
  renameOverSync(`${file}.tmp`, file);
}

export function withoutGone(watches, alive, known) {
  const kept = {};
  for (const [name, watch] of Object.entries(watches || {})) if (alive.has(name) || known.has(name)) kept[name] = watch;
  return kept;
}

export function newWatch(now) {
  return { since: now, wakes: 0, cap: PR_WATCH_WAKE_CAP, prs: {}, left: [] };
}

export function chatPrKeys(registry, links, name) {
  if (!name) return [];
  const fromRegistry = (registry || []).filter((one) => one && !one.retired && one.session === name).map((one) => one.key);
  const fromLinks = (links || []).filter((one) => one?.session === name).map((one) => one.key);
  return [...new Set([...fromRegistry, ...fromLinks].filter((key) => PR_KEY.test(String(key))))];
}

export function saidLine(body) {
  const line = String(body ?? "").replace(HTML_NOTE, "").split("\n").map((one) => one.replace(/\s+/g, " ").trim()).find(Boolean) || "";
  return line.length > PR_WATCH_SAID_MAX ? `${line.slice(0, PR_WATCH_SAID_MAX - 1)}…` : line;
}

function checksOf(rollup) {
  const groups = { failed: new Set(), running: new Set(), passed: new Set() };
  for (const check of Array.isArray(rollup) ? rollup : []) {
    if (!check || typeof check !== "object") continue;
    const status = checkStatus(check);
    const group = status === "pending" ? "running" : isFailing(status) || status === "action-required" ? "failed" : "passed";
    groups[group].add(String(check.name || check.context || "check"));
  }
  return { failed: [...groups.failed].sort(), running: [...groups.running].sort(), passed: [...groups.passed].sort() };
}

function heardOf(raw, me) {
  const mine = String(me || "").toLowerCase();
  const said = [
    ...(Array.isArray(raw?.comments) ? raw.comments : []).map((one) => ({ who: one?.author?.login, when: one?.createdAt, body: one?.body, verdict: "" })),
    ...(Array.isArray(raw?.reviews) ? raw.reviews : []).map((one) => ({ who: one?.author?.login, when: one?.submittedAt, body: one?.body, verdict: String(one?.state || "") }))
  ];
  let newest = null;
  for (const one of said) {
    const who = String(one.who || "");
    const at = Date.parse(one.when || "");
    if (!who || who.toLowerCase() === mine || !Number.isFinite(at) || one.verdict === "PENDING") continue;
    const line = saidLine(one.body);
    if (!line && VERDICT_ONLY.includes(one.verdict)) continue;
    if (!newest || at > newest.at) newest = { at, who, said: line };
  }
  return newest;
}

export function snapshotOf(raw, me) {
  return {
    state: STATES[raw?.state] || "open",
    mergeable: MERGEABILITY[raw?.mergeable] || "unknown",
    checks: checksOf(raw?.statusCheckRollup),
    review: REVIEW_DECISION[raw?.reviewDecision] || "",
    head: String(raw?.headRefOid || ""),
    heard: heardOf(raw, me)
  };
}

export function keptSnapshot(before, after) {
  if (!before || after.mergeable !== "unknown") return after;
  return { ...after, mergeable: before.mergeable || "unknown" };
}

const settledGreen = (snapshot) => !namesIn(snapshot, "running").length && !namesIn(snapshot, "failed").length && namesIn(snapshot, "passed").length > 0;

const heardDetail = (heard) => (heard.said ? `${heard.who}: "${heard.said}"` : `${heard.who} left a review`);

export function newsOf(before, after) {
  if (!before || !after) return [];
  if (after.state !== "open") return before.state === "open" ? [{ kind: after.state === "merged" ? "merged" : "closed", detail: "" }] : [];
  const news = [];
  const pushed = !!before.head && !!after.head && before.head !== after.head;
  const failedBefore = pushed ? [] : namesIn(before, "failed");
  const newlyFailed = namesIn(after, "failed").filter((name) => !failedBefore.includes(name));
  if (newlyFailed.length) news.push({ kind: "check-failed", detail: newlyFailed.join(", ") });
  if (after.mergeable === "conflicting" && before.mergeable !== "conflicting") news.push({ kind: "conflict", detail: "" });
  if (after.review === "changes-requested" && before.review !== "changes-requested") news.push({ kind: "changes-requested", detail: "" });
  if (after.review === "approved" && before.review !== "approved") news.push({ kind: "approved", detail: "" });
  if (settledGreen(after) && (pushed || !settledGreen(before))) news.push({ kind: "checks-passed", detail: after.review === "approved" ? "approved" : "" });
  if (after.heard && (!before.heard || after.heard.at > before.heard.at)) news.push({ kind: "comment", detail: heardDetail(after.heard) });
  return news;
}

export function watchOf(watch) {
  if (!watch) return null;
  return { keys: Object.keys(watch.prs || {}).sort(), wakes: watch.wakes, cap: watch.cap, since: watch.since };
}

export function withWatches(sessions, watches) {
  return (sessions || []).map((seat) => {
    const watch = seat.where === "local" ? watches?.[seat.name] : null;
    return watch ? { ...seat, watch: watchOf(watch) } : seat;
  });
}
