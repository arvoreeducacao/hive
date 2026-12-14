import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PR_WATCH_FAILURES_MAX, PR_WATCH_RATE_PAUSE_MS, PR_WATCH_WAKE_CAP, readWake, readWatches, snapshotOf } from "../lib/pr-watch.mjs";
import { createPrWatchDomain } from "../routes/pr-watch.mjs";
import { createPrDomain } from "../routes/prs.mjs";
import { askedOf, githubAnswer, prNode } from "./github-graphql-fake.mjs";

const ME = "jonasc";
const NOW = Date.parse("2026-11-30T12:00:00Z");
const API = "acme/api-acme#4482";
const WEB = "acme/frontend-acme-nextjs#3130";
const INFRA = "acme/acme-infra#212";

const home = () => mkdtempSync(join(tmpdir(), "hive-pr-watch-routes-"));
const at = (minute) => new Date(NOW + minute * 60000).toISOString();
const passed = (name) => ({ __typename: "CheckRun", name, status: "COMPLETED", conclusion: "SUCCESS" });
const failed = (name) => ({ __typename: "CheckRun", name, status: "COMPLETED", conclusion: "FAILURE" });
const running = (name) => ({ __typename: "CheckRun", name, status: "IN_PROGRESS", conclusion: "" });

function rawPr(over = {}) {
  return {
    state: "OPEN",
    mergeable: "MERGEABLE",
    reviewDecision: "REVIEW_REQUIRED",
    headRefOid: "aaa111",
    statusCheckRollup: [running("test"), running("lint")],
    comments: [],
    reviews: [],
    ...over
  };
}

const said = (login, minute, body) => ({ author: { login }, createdAt: at(minute), body });

function domainFor(dir, over = {}) {
  const prs = over.prs || {};
  const chatPrs = over.chatPrs || { a: Object.keys(prs) };
  const seats = over.seats || [{ name: "a", where: "local" }];
  const spoken = [];
  const reads = [];
  let clock = NOW;
  let githubPaused = 0;
  const domain = createPrWatchDomain({
    home: dir,
    readPr: over.readPr || (async (key) => {
      reads.push(key);
      const one = prs[key];
      if (!one) return { error: "GitHub says this pull request does not exist" };
      return one.error || one.rateLimited ? one : { raw: one };
    }),
    prsOf: async (name) => chatPrs[name] || [],
    me: async () => (over.me === undefined ? ME : over.me),
    deliverSay: async (name, from, text, line) => { spoken.push({ name, from, text, line }); return over.deliver || { ok: true }; },
    liveSessions: async () => seats,
    knownSeats: () => over.known || [],
    githubPausedUntil: () => githubPaused,
    now: () => clock
  });
  return { domain, prs, chatPrs, seats, spoken, reads, at: (ms) => { clock = ms; }, pauseGithub: (until) => { githubPaused = until; } };
}

const later = (minutes) => NOW + minutes * 60000;

test("starting takes a baseline of every open pull request of the chat and wakes nobody", async () => {
  const dir = home();
  try {
    const merged = rawPr({ state: "MERGED" });
    const { domain, spoken, reads } = domainFor(dir, { prs: { [API]: rawPr(), [WEB]: rawPr(), [INFRA]: merged } });
    const started = await domain.start("a");
    assert.deepEqual(started, { watch: { keys: [API, WEB], wakes: 0, cap: PR_WATCH_WAKE_CAP, since: NOW } });
    assert.deepEqual(reads, [API, WEB, INFRA]);
    assert.deepEqual(readWatches(dir).a.left, [INFRA]);
    assert.equal(readWatches(dir).a.prs[API].snapshot.state, "open");
    assert.deepEqual(await domain.tick(later(2)), []);
    assert.equal(spoken.length, 0);
    assert.deepEqual(reads.slice(3), [API, WEB], "the settled one is not read again");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("news on several pull requests wakes the chat once, with one line per event", async () => {
  const dir = home();
  try {
    const { domain, prs, spoken } = domainFor(dir, { prs: { [API]: rawPr(), [WEB]: rawPr(), [INFRA]: rawPr() } });
    await domain.start("a");
    prs[API] = rawPr({ statusCheckRollup: [failed("test"), failed("lint")] });
    prs[WEB] = rawPr({ comments: [said(ME, 1, "done"), said("marina-souza", 2, "a coluna de total pode ir para a direita?")] });
    const woke = await domain.tick(later(2));
    assert.equal(woke.length, 1);
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].name, "a");
    assert.equal(spoken[0].text, "");
    assert.deepEqual(readWake(spoken[0].line), {
      wakes: 1,
      cap: PR_WATCH_WAKE_CAP,
      events: [
        { key: API, kind: "check-failed", detail: "lint, test" },
        { key: WEB, kind: "comment", detail: 'marina-souza: "a coluna de total pode ir para a direita?"' }
      ]
    });
    assert.equal(readWatches(dir).a.wakes, 1);
    assert.deepEqual(await domain.tick(later(4)), [], "the same failure does not wake twice");
    assert.equal(spoken.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the person's own comment never wakes the chat", async () => {
  const dir = home();
  try {
    const { domain, prs, spoken } = domainFor(dir, { prs: { [API]: rawPr() } });
    await domain.start("a");
    prs[API] = rawPr({ comments: [said(ME, 3, "pushed a fix")] });
    assert.deepEqual(await domain.tick(later(2)), []);
    assert.equal(spoken.length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a chat with no pull request yet can watch, and a new one gets a baseline before it can wake", async () => {
  const dir = home();
  try {
    const { domain, prs, chatPrs, spoken } = domainFor(dir, { chatPrs: { a: [] } });
    assert.deepEqual((await domain.start("a")).watch.keys, []);
    assert.deepEqual(await domain.tick(later(2)), []);
    prs[API] = rawPr({ statusCheckRollup: [failed("test")] });
    chatPrs.a = [API];
    assert.deepEqual(await domain.tick(later(4)), []);
    assert.deepEqual(readWatches(dir).a.prs[API].snapshot.checks.failed, ["test"]);
    prs[API] = rawPr({ statusCheckRollup: [passed("test")], reviewDecision: "APPROVED" });
    await domain.tick(later(6));
    assert.deepEqual(readWake(spoken[0].line).events, [
      { key: API, kind: "approved", detail: "" },
      { key: API, kind: "checks-passed", detail: "approved" }
    ]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the watch ends right after its twelfth wake", async () => {
  const dir = home();
  try {
    const { domain, prs, spoken } = domainFor(dir, { prs: { [API]: rawPr() } });
    await domain.start("a");
    for (let round = 1; round <= PR_WATCH_WAKE_CAP + 2; round += 1) {
      prs[API] = rawPr({ comments: [said("bia", round, `round ${round}`)] });
      await domain.tick(later(2 * round));
    }
    assert.equal(spoken.length, PR_WATCH_WAKE_CAP);
    assert.deepEqual([readWake(spoken.at(-1).line).wakes, readWake(spoken.at(-1).line).cap], [12, 12]);
    assert.deepEqual(readWatches(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a merged pull request wakes once and leaves, and the watch ends when none is left open", async () => {
  const dir = home();
  try {
    const { domain, prs, spoken, reads } = domainFor(dir, { prs: { [API]: rawPr(), [WEB]: rawPr() } });
    await domain.start("a");
    prs[API] = rawPr({ state: "MERGED" });
    await domain.tick(later(2));
    assert.deepEqual(readWake(spoken[0].line).events, [{ key: API, kind: "merged", detail: "" }]);
    assert.deepEqual(readWatches(dir).a.left, [API]);
    assert.deepEqual(Object.keys(readWatches(dir).a.prs), [WEB]);
    reads.splice(0);
    await domain.tick(later(4));
    assert.deepEqual(reads, [WEB]);
    assert.equal(spoken.length, 1);
    prs[WEB] = rawPr({ state: "CLOSED" });
    await domain.tick(later(6));
    assert.deepEqual(readWake(spoken[1].line).events, [{ key: WEB, kind: "closed", detail: "" }]);
    assert.deepEqual(readWatches(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("eight failed reads in a row of one pull request end the watch, and a good read starts the count again", async () => {
  const dir = home();
  try {
    const { domain, prs, spoken } = domainFor(dir, { prs: { [API]: rawPr(), [WEB]: rawPr() } });
    await domain.start("a");
    const good = prs[API];
    prs[API] = { error: "GitHub is down" };
    for (let round = 1; round < PR_WATCH_FAILURES_MAX; round += 1) await domain.tick(later(2 * round));
    assert.equal(readWatches(dir).a.prs[API].failures, PR_WATCH_FAILURES_MAX - 1);
    prs[API] = good;
    await domain.tick(later(20));
    assert.equal(readWatches(dir).a.prs[API].failures, 0);
    prs[API] = { error: "GitHub is down" };
    for (let round = 1; round <= PR_WATCH_FAILURES_MAX; round += 1) await domain.tick(later(20 + 2 * round));
    assert.deepEqual(readWatches(dir), {});
    assert.equal(spoken.length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a GitHub rate limit only pauses the watch, and counts as no failure", async () => {
  const dir = home();
  try {
    const { domain, prs, spoken, reads, pauseGithub } = domainFor(dir, { prs: { [API]: rawPr() } });
    await domain.start("a");
    const good = prs[API];
    prs[API] = { rateLimited: true, error: "API rate limit exceeded" };
    reads.splice(0);
    await domain.tick(later(2));
    assert.deepEqual(reads, [API]);
    assert.equal(readWatches(dir).a.prs[API].failures, 0);
    prs[API] = rawPr({ statusCheckRollup: [failed("test")] });
    await domain.tick(later(4));
    assert.deepEqual(reads, [API], "paused, so GitHub is not asked");
    await domain.tick(NOW + 2 * 60000 + PR_WATCH_RATE_PAUSE_MS);
    assert.equal(spoken.length, 1);
    pauseGithub(later(60));
    prs[API] = good;
    reads.splice(0);
    await domain.tick(later(30));
    assert.deepEqual(reads, [], "the PR list's own pause holds the watch too");
    assert.ok(readWatches(dir).a);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a chat closed for good loses its watch, and one that is only down keeps it unread", async () => {
  const dir = home();
  try {
    const seats = [{ name: "a", where: "local" }, { name: "b", where: "local" }];
    const known = ["b"];
    const { domain, prs, reads, spoken } = domainFor(dir, { seats, known, prs: { [API]: rawPr(), [WEB]: rawPr() }, chatPrs: { a: [API], b: [WEB] } });
    await domain.start("a");
    await domain.start("b");
    seats.splice(0);
    prs[WEB] = rawPr({ statusCheckRollup: [failed("test")] });
    reads.splice(0);
    await domain.tick(later(2));
    assert.deepEqual(Object.keys(readWatches(dir)), ["b"]);
    assert.deepEqual(reads, []);
    seats.push({ name: "b", where: "local" });
    await domain.tick(later(4));
    assert.deepEqual(readWake(spoken[0].line).events, [{ key: WEB, kind: "check-failed", detail: "test" }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a wake the chat does not take keeps the news for the next tick", async () => {
  const dir = home();
  try {
    const setup = domainFor(dir, { prs: { [API]: rawPr() } });
    await setup.domain.start("a");
    const refusing = domainFor(dir, { prs: { [API]: rawPr({ mergeable: "CONFLICTING" }) }, deliver: { ok: false, error: "no bridge" } });
    assert.deepEqual(await refusing.domain.tick(later(2)), []);
    assert.equal(readWatches(dir).a.wakes, 0);
    const taking = domainFor(dir, { prs: { [API]: rawPr({ mergeable: "CONFLICTING" }) } });
    await taking.domain.tick(later(4));
    assert.deepEqual(readWake(taking.spoken[0].line).events, [{ key: API, kind: "conflict", detail: "" }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("two ticks never run at once", async () => {
  const dir = home();
  try {
    let release;
    const held = new Promise((done) => { release = done; });
    let calls = 0;
    const { domain } = domainFor(dir, {
      prs: { [API]: rawPr() },
      readPr: async () => { calls += 1; if (calls > 1) await held; return { raw: rawPr() }; }
    });
    await domain.start("a");
    const first = domain.tick(later(2));
    assert.deepEqual(await domain.tick(later(2)), []);
    release();
    await first;
    assert.equal(calls, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("only a live chat on this machine with a known GitHub login can watch, and stopping needs a watch", async () => {
  const dir = home();
  try {
    const { domain } = domainFor(dir, { seats: [{ name: "a", where: "local" }, { name: "c", where: "cloud" }], prs: { [API]: rawPr() } });
    assert.match((await domain.start("nobody")).error, /not alive/);
    assert.match((await domain.start("c")).error, /only a chat on this machine/);
    assert.match((await domainFor(dir, { me: "" }).domain.start("a")).error, /GitHub login/);
    assert.match(domain.stop("a").error, /not watching/);
    await domain.start("a");
    assert.deepEqual(domain.stop("a"), { ok: true });
    assert.deepEqual(readWatches(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("watching again keeps the wakes already spent and adds the new pull requests", async () => {
  const dir = home();
  try {
    const { domain, prs, chatPrs } = domainFor(dir, { prs: { [API]: rawPr() } });
    await domain.start("a");
    prs[API] = rawPr({ mergeable: "CONFLICTING" });
    await domain.tick(later(2));
    prs[WEB] = rawPr();
    chatPrs.a = [API, WEB];
    assert.deepEqual(await domain.start("a"), { watch: { keys: [API, WEB], wakes: 1, cap: PR_WATCH_WAKE_CAP, since: NOW } });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

function routesOf(domain) {
  const handlers = new Map();
  let asked = null;
  domain.register((method, path, fn) => handlers.set(`${method} ${path}`, fn), async () => asked);
  return async (method, path, body) => {
    asked = body;
    let answer = null;
    await handlers.get(`${method} ${path}`)({}, {}, new URL(`http://localhost${path}`), (said, code = 200) => { answer = { said, code }; });
    return answer;
  };
}

test("the routes list the watches, start and stop one, and the stop button stops it", async () => {
  const dir = home();
  try {
    const { domain } = domainFor(dir, { prs: { [API]: rawPr() } });
    const call = routesOf(domain);
    assert.deepEqual(await call("GET", "/api/pr-watch"), { said: { watches: {}, now: NOW }, code: 200 });
    assert.deepEqual(await call("POST", "/api/pr-watch", { name: "a", on: "yes" }), { said: { error: "on should be true or false" }, code: 400 });
    assert.deepEqual(await call("POST", "/api/pr-watch", { name: "a", on: true }), { said: { watch: { keys: [API], wakes: 0, cap: PR_WATCH_WAKE_CAP, since: NOW } }, code: 200 });
    assert.deepEqual((await call("GET", "/api/pr-watch")).said.watches, { a: { keys: [API], wakes: 0, cap: PR_WATCH_WAKE_CAP, since: NOW } });
    assert.deepEqual(await call("POST", "/api/pr-watch", { name: "a", on: false }), { said: { ok: true }, code: 200 });
    assert.equal((await call("POST", "/api/pr-watch", { name: "a", on: false })).code, 400);
    await call("POST", "/api/pr-watch", { name: "a", on: true });
    assert.deepEqual(await call("POST", "/api/pr-watch/stop", { name: "a" }), { said: { ok: true }, code: 200 });
    assert.equal((await call("POST", "/api/pr-watch/stop", { name: "a" })).code, 400);
    assert.equal((await call("POST", "/api/pr-watch", { name: "nobody", on: true })).code, 400);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the watch reads through the panel's reader, which asks for the conversation and tells a rate limit from a failure", async () => {
  const calls = [];
  let answer = () => prNode({ comments: { nodes: [said("kody-bot", 3, "found a bug")] }, reviews: { nodes: [] } });
  const prs = createPrDomain({
    sh: async (cmd, args) => (args.join(" ") === "api user -q .login" ? ME : String(Math.floor((Date.now() + 900000) / 1000))),
    shr: async (cmd, args, opts) => {
      calls.push(askedOf(opts.input));
      return githubAnswer(opts.input, answer);
    },
    extractJson: (raw) => JSON.parse(raw),
    languageOf: () => "",
    paintLines: (text) => text.split("\n")
  });
  const read = (key) => prs.readForWatch(key);
  const open = await read(API);
  assert.equal(open.raw.state, "OPEN");
  assert.equal(snapshotOf(open.raw, ME).heard.said, "found a bug");
  assert.deepEqual(calls[0].map((place) => [place.key, place.talk]), [[API, true]]);
  answer = () => ({ notFound: "Could not resolve to a PullRequest with the number of 4482." });
  assert.deepEqual(await read(API), { error: "Could not resolve to a PullRequest with the number of 4482." });
  answer = () => ({ fail: "GraphQL: API rate limit exceeded for user ID 1." });
  assert.equal((await read(API)).rateLimited, true);
  assert.equal(calls.length, 3);
});

test("the pull requests of one chat are read at the same time, so one slow answer does not hold the others", async () => {
  const { createPrWatchDomain } = await import("../routes/pr-watch.mjs");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const home = mkdtempSync(join(tmpdir(), "pr-watch-parallel-"));
  const raw = { state: "OPEN", mergeable: "MERGEABLE", statusCheckRollup: [], reviewDecision: "", comments: [], reviews: [], headRefOid: "a" };
  let ticking = false;
  let release = () => {};
  const slow = new Promise((done) => { release = done; });
  const asked = [];
  const domain = createPrWatchDomain({
    home,
    me: async () => "bia",
    prsOf: async () => ["o/a#1", "o/b#2"],
    readPr: async (key) => {
      if (ticking) asked.push(key);
      if (ticking && key === "o/a#1") await slow;
      return { raw };
    },
    deliverSay: async () => ({ ok: true }),
    liveSessions: async () => [{ name: "work", where: "local" }]
  });
  await domain.start("work");
  ticking = true;
  const tick = domain.tick();
  await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual(asked.sort(), ["o/a#1", "o/b#2"], "the second read started while the first one still waits");
  release();
  await tick;
});
