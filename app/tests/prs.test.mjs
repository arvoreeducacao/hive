import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPrDomain, NOISE, PICTURE } from "../routes/prs.mjs";
import { askedOf, githubAnswer, isGraphql, prNode } from "./github-graphql-fake.mjs";

const extractJson = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const hive = (over = {}) => {
  const asked = [];
  const batches = [];
  let live = 0;
  let peak = 0;
  let iAm = "jonas";
  let registry = [];
  let links = [];
  let sessions = [];
  let answer = () => prNode();
  let other = () => ({ ok: true, out: "{}", error: "" });
  let gate = null;
  const readRegistry = async () => JSON.parse(JSON.stringify(registry));
  const writeRegistry = async (list) => { registry = list; };
  const retire = async (keys) => {
    const list = await readRegistry();
    let changed = false;
    for (const key of keys) {
      const known = list.find((pr) => pr.key === key);
      if (!known) {
        list.push({ key, retired: true, at: new Date().toISOString() });
        changed = true;
      } else if (!known.retired) {
        known.retired = true;
        changed = true;
      }
    }
    if (changed) await writeRegistry(list);
  };
  const shr = async (command, args, options = {}) => {
    asked.push(args.join(" "));
    const answering = answer;
    live++;
    peak = Math.max(peak, live);
    await new Promise((done) => setTimeout(done, 1));
    if (gate && isGraphql(args)) await gate;
    live--;
    if (!isGraphql(args)) return other(args);
    batches.push(askedOf(options.input));
    return githubAnswer(options.input, answering);
  };
  const sh = async (command, args) => {
    asked.push(args.join(" "));
    if (args.join(" ") === "api user -q .login") return iAm;
    return other(args).out || "";
  };
  const domain = createPrDomain({
    sh,
    shr,
    extractJson,
    languageOf: () => "",
    paintLines: (text) => text.split("\n"),
    liveSessions: () => sessions,
    readRegistry,
    writeRegistry,
    retire,
    readLinks: async () => JSON.parse(JSON.stringify(links)),
    writeLinks: async (list) => { links = list; },
    ...over
  });
  return {
    ...domain,
    asked,
    batches,
    prsAsked: () => batches.flat().map((place) => place.key),
    peak: () => peak,
    registry: () => registry,
    seed: (list) => { registry = list; },
    link: (list) => { links = list; },
    nameless: () => { iAm = ""; },
    onScreen: (list) => { sessions = list; },
    reply: (fn) => { answer = fn; },
    otherwise: (fn) => { other = fn; },
    hold: () => {
      let release = () => {};
      gate = new Promise((done) => { release = done; });
      return () => {
        gate = null;
        release();
      };
    }
  };
};

async function until(ready, tries = 1000) {
  for (let i = 0; i < tries && !ready(); i++) await new Promise((done) => setImmediate(done));
  assert.ok(ready(), "the background refresh never asked GitHub");
}

const days = (count) => new Date(Date.now() - count * 24 * 60 * 60 * 1000).toISOString();

const merged = (agoMs) => prNode({ state: "MERGED", headRef: null, updatedAt: new Date(Date.now() - agoMs).toISOString() });

const heldBefore = (key, over = {}) => ({ key, repo: key.split("#")[0], number: Number(key.split("#")[1]), state: "open", ci: "passed", author: "jonas", title: "read before", updatedAt: days(0), ...over });

const titles = (list) => list.map((pr) => pr.title);

test("a merged PR is not asked about again for hours, an open one is", async () => {
  const h = hive();
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  h.prCache.set("o/r#1", { at: fiveMinutesAgo, data: { key: "o/r#1", state: "merged" } });
  h.prCache.set("o/r#2", { at: fiveMinutesAgo, data: { key: "o/r#2", state: "open" } });

  await h.prData("o/r#1");
  assert.deepEqual(h.prsAsked(), []);

  await h.prData("o/r#2");
  assert.deepEqual(h.prsAsked(), ["o/r#2"]);
});

test("two requests for the same PR at once ask GitHub once", async () => {
  const h = hive();
  await Promise.all([h.prData("o/r#1"), h.prData("o/r#1"), h.prData("o/r#1")]);
  assert.equal(h.batches.length, 1);
});

test("a rate limit holds every other question until the window resets", async () => {
  const h = hive();
  const reset = Math.floor((Date.now() + 900000) / 1000);
  h.otherwise(() => ({ ok: true, out: String(reset), error: "" }));
  h.reply(() => ({ fail: "GraphQL: API rate limit exceeded for user ID 1." }));

  const first = await h.prData("o/r#1");
  assert.match(first.error, /rate limit/i);
  assert.ok(h.paused() > Date.now());

  const callsBefore = h.batches.length;
  const second = await h.prData("o/r#2");
  assert.equal(h.batches.length, callsBefore);
  assert.match(second.error, /rate limit/i);
});

test("the panel keeps what it read before when GitHub answers 502", async () => {
  const h = hive();
  h.prCache.set("o/r#1", { at: 0, data: { key: "o/r#1", state: "open", title: "read before" } });
  h.reply(() => ({ fail: "HTTP 502" }));
  const data = await h.prData("o/r#1");
  assert.equal(data.title, "read before");
  assert.match(data.stale, /GitHub is down/);
});

test("the panel answers with what it read before and refreshes behind, without waiting for GitHub", async () => {
  const told = [];
  const h = hive({ moved: (at) => told.push(at) });
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.prCache.set("o/r#1", { at: 0, data: heldBefore("o/r#1") });
  h.reply(() => prNode({ title: "read now" }));
  const release = h.hold();

  assert.deepEqual(titles(await h.collectPrs()), ["read before"]);
  assert.equal(h.batches.length, 0, "the answer came while GitHub was still being asked");

  release();
  await h.idle();
  assert.equal(told.length, 1, "the hive is told the panel has news");
  assert.deepEqual(titles(await h.collectPrs()), ["read now"]);
});

test("polls that arrive while a refresh is running do not start another one", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "" }, { key: "o/r#2", session: "" }]);
  h.prCache.set("o/r#1", { at: 0, data: heldBefore("o/r#1") });
  h.prCache.set("o/r#2", { at: 0, data: heldBefore("o/r#2") });
  const release = h.hold();
  await h.collectPrs();
  await h.collectPrs();
  await h.collectPrs();
  release();
  await h.idle();
  assert.equal(h.batches.length, 1);
  assert.deepEqual(h.prsAsked(), ["o/r#1", "o/r#2"]);
});

test("a merged PR stays out of the refresh while it is inside its window, an open one goes in", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "" }, { key: "o/r#2", session: "" }]);
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  h.prCache.set("o/r#1", { at: fiveMinutesAgo, data: heldBefore("o/r#1", { state: "merged" }) });
  h.prCache.set("o/r#2", { at: fiveMinutesAgo, data: heldBefore("o/r#2") });
  await h.collectPrs();
  await h.idle();
  assert.deepEqual(h.prsAsked(), ["o/r#2"]);
});

test("a PR the panel never read is read before the answer, so a new link does not show up empty", async () => {
  const h = hive();
  h.seed([{ key: "o/r#7", session: "a-chat" }]);
  h.reply(() => prNode({ title: "just opened" }));
  assert.deepEqual(titles(await h.collectPrs()), ["just opened"]);
  assert.deepEqual(h.prsAsked(), ["o/r#7"]);
});

test("when GitHub fails, the panel keeps what it read before and says it is not fresh", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.prCache.set("o/r#1", { at: 0, data: heldBefore("o/r#1") });
  h.reply(() => ({ fail: "HTTP 502" }));
  await h.collectPrs();
  await h.idle();
  const [pr] = await h.collectPrs();
  assert.equal(pr.title, "read before");
  assert.match(pr.stale, /GitHub is down/);
  assert.ok(!pr.error);
});

test("what the panel read survives a restart, so the panel is full right after boot", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-pr-cache-"));
  try {
    const cacheFile = join(dir, "pr-cache.json");
    const before = hive({ cacheFile });
    before.seed([{ key: "o/r#1", session: "a-chat" }]);
    before.reply(() => prNode({ title: "read before the restart" }));
    await before.collectPrs();
    await before.idle();

    const after = hive({ cacheFile });
    after.seed([{ key: "o/r#1", session: "a-chat" }]);
    after.reply(() => prNode({ title: "read after the restart" }));
    assert.deepEqual(titles(await after.collectPrs()), ["read before the restart"]);
    assert.deepEqual(after.prsAsked(), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a write during a refresh is not undone by the read that started before it, even inside the same millisecond", async () => {
  const sameMillisecond = Date.now();
  const h = hive({ now: () => sameMillisecond });
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.prCache.set("o/r#1", { at: 0, data: heldBefore("o/r#1") });
  h.reply(() => prNode({ title: "read before the merge" }));
  const release = h.hold();
  await h.collectPrs();
  await until(() => h.asked.some((line) => line.startsWith("api graphql")));
  h.forget("o/r#1");
  h.reply(() => prNode({ state: "MERGED", title: "merged" }));
  release();
  const [pr] = await h.collectPrs();
  await h.idle();
  assert.equal(pr.state, "merged");
  assert.equal(h.prCache.get("o/r#1").data.state, "merged");
});

test("the watch reads through the same reader: one call with the conversation, and the panel sees it too", async () => {
  const h = hive();
  const comments = { nodes: [{ author: { login: "kody" }, createdAt: "2026-11-30T12:00:00Z", body: "found something" }] };
  h.reply(() => prNode({ comments, reviews: { nodes: [] } }));
  const [first] = await Promise.all([h.readForWatch("o/r#1"), h.readForWatch("o/r#2")]);
  assert.equal(h.batches.length, 1);
  assert.ok(h.batches[0].every((place) => place.talk), "the watch asks for comments and reviews");
  assert.equal(first.raw.state, "OPEN");
  assert.equal(first.raw.comments[0].body, "found something");
  assert.equal(h.prCache.get("o/r#2").data.state, "open");
});

test("a PR merged yesterday leaves the panel and is retired in the registry", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.reply(() => merged(3 * 24 * 60 * 60 * 1000));
  const list = await h.collectPrs();
  assert.deepEqual(list, []);
  assert.equal(h.registry()[0].retired, true);
});

test("a PR linked by hand belongs to its chat, and the chat's own finds step aside until it is unlinked", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "retry" }, { key: "o/r#2", session: "auth" }]);
  h.link([{ session: "retry", where: "local", key: "o/r#2" }]);
  const owners = (list) => Object.fromEntries(list.map((pr) => [pr.key, [pr.session, !!pr.linked]]));
  assert.deepEqual(owners(await h.collectPrs()), { "o/r#1": ["", false], "o/r#2": ["retry", true] });
  h.link([]);
  assert.deepEqual(owners(await h.collectPrs()), { "o/r#1": ["retry", false], "o/r#2": ["auth", false] });
});

test("a PR linked by hand stays on its chat after it merges, even one the hive had retired", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", retired: true }]);
  h.link([{ session: "retry", where: "local", key: "o/r#1" }]);
  h.reply(() => merged(3 * 24 * 60 * 60 * 1000));
  const list = await h.collectPrs();
  assert.deepEqual(list.map((pr) => [pr.key, pr.session, pr.linked]), [["o/r#1", "retry", true]]);
});

test("a retired PR still on a chat's screen is not asked about again", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", retired: true }]);
  h.onScreen([{ name: "a-chat", prs: ["https://github.com/o/r/pull/1"] }]);
  const list = await h.collectPrs();
  await h.idle();
  assert.deepEqual(list, []);
  assert.deepEqual(h.prsAsked(), []);
});

test("a PR opened under a number the hive retired for an older PR comes back, on the chat that shows it", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "old-chat", retired: true, at: days(50) }]);
  h.onScreen([{ name: "new-chat", prs: ["https://github.com/o/r/pull/1"] }]);
  h.reply(() => prNode({ createdAt: days(0) }));
  await h.collectPrs();
  await h.idle();
  const list = await h.collectPrs();
  assert.deepEqual(list.map((pr) => [pr.key, pr.session]), [["o/r#1", "new-chat"]]);
  assert.deepEqual(h.registry().map(({ key, session, retired }) => ({ key, session, retired })), [{ key: "o/r#1", session: "new-chat", retired: undefined }]);
  assert.deepEqual(h.prsAsked(), ["o/r#1"]);
});

test("a retired PR still on a chat's screen is asked about once for that chat, and again only when another chat shows it", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat", retired: true, at: days(3) }]);
  h.onScreen([{ name: "a-chat", prs: ["https://github.com/o/r/pull/1"] }]);
  h.reply(() => prNode({ state: "MERGED", createdAt: days(4), updatedAt: days(2) }));
  assert.deepEqual(await h.collectPrs(), []);
  await h.idle();
  h.prCache.clear();
  assert.deepEqual(await h.collectPrs(), []);
  await h.idle();
  assert.equal(h.prsAsked().length, 1);
  assert.deepEqual(h.registry()[0].checkedFor, ["a-chat"]);
  assert.equal(h.registry()[0].retired, true);
  h.onScreen([{ name: "a-chat", prs: ["https://github.com/o/r/pull/1"] }, { name: "b-chat", prs: ["https://github.com/o/r/pull/1"] }]);
  assert.deepEqual(await h.collectPrs(), []);
  await h.idle();
  assert.equal(h.prsAsked().length, 2);
  assert.deepEqual(h.registry()[0].checkedFor, ["a-chat", "b-chat"]);
});

test("the old PR still in the cache does not decide whether a newer PR took its number", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "old-chat", retired: true, at: days(10) }]);
  h.prCache.set("o/r#1", { at: Date.now(), data: { key: "o/r#1", state: "merged", createdAt: days(12), updatedAt: days(11) } });
  h.onScreen([{ name: "new-chat", prs: ["https://github.com/o/r/pull/1"] }]);
  h.reply(() => prNode({ createdAt: days(0) }));
  await h.collectPrs();
  await h.idle();
  const list = await h.collectPrs();
  assert.deepEqual(list.map((pr) => [pr.key, pr.session]), [["o/r#1", "new-chat"]]);
});

test("a PR someone else opened, seen on a chat's screen, does not become that chat's", async () => {
  const h = hive();
  h.onScreen([{ name: "a-chat", prs: ["https://github.com/o/r/pull/1"] }]);
  h.reply(() => prNode({ author: { login: "renata" } }));
  const list = await h.collectPrs();
  assert.deepEqual(list, []);
  assert.equal(h.registry()[0].retired, true);
});

test("a PR someone else opened that you pasted yourself stays on the panel", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat", chosen: true }]);
  h.reply(() => prNode({ author: { login: "renata" } }));
  const list = await h.collectPrs();
  assert.equal(list.length, 1);
  assert.ok(!h.registry()[0].retired);
});

test("a PR someone else opened, seen by a chat that linked its own PR, does not stay on the panel", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat" }, { key: "o/r#2", session: "a-chat" }]);
  h.link([{ session: "a-chat", where: "local", key: "o/r#2" }]);
  h.reply((key) => prNode(key === "o/r#1" ? { author: { login: "rafael" } } : {}));
  const list = await h.collectPrs();
  assert.deepEqual(list.map((pr) => [pr.key, pr.session]), [["o/r#2", "a-chat"]]);
  assert.equal(h.registry().find((pr) => pr.key === "o/r#1").retired, true);
});

test("a PR with no chat behind it is left alone, whoever opened it", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "" }]);
  h.reply(() => prNode({ author: { login: "renata" } }));
  const list = await h.collectPrs();
  assert.equal(list.length, 1);
  assert.ok(!h.registry()[0].retired);
});

test("when GitHub will not say who you are, no PR is taken off the panel", async () => {
  const h = hive();
  h.nameless();
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.reply(() => prNode({ author: { login: "renata" } }));
  const list = await h.collectPrs();
  assert.equal(list.length, 1);
  assert.ok(!h.registry()[0].retired);
});

test("a wide registry is read in a few batched calls, never one call per PR", async () => {
  const h = hive();
  h.seed(Array.from({ length: 12 }, (_, i) => ({ key: `o/r#${i + 1}` })));
  const list = await h.collectPrs();
  assert.equal(list.length, 12);
  assert.deepEqual(h.batches.map((batch) => batch.length).sort((a, b) => b - a), [10, 2]);
  assert.ok(!h.asked.some((line) => line.startsWith("pr view")));
  assert.ok(h.peak() <= 4, `asked ${h.peak()} at once`);
});

test("a merged PR whose branch is gone says so, without one more call to GitHub", async () => {
  const h = hive();
  h.reply((key) => (key === "o/r#1" ? prNode({ state: "MERGED", headRef: null }) : prNode({ state: "MERGED" })));
  const [gone, kept] = await Promise.all([h.prData("o/r#1"), h.prData("o/r#2")]);
  assert.equal(gone.branchLeft, false);
  assert.equal(kept.branchLeft, true);
  assert.deepEqual(h.asked.filter((line) => !line.startsWith("api graphql") && line !== "api user -q .login"), []);
});

const ROLLUP = [
  {
    __typename: "CheckRun",
    name: "tests",
    workflowName: "ci",
    status: "COMPLETED",
    conclusion: "FAILURE",
    startedAt: "2026-08-20T19:47:58Z",
    completedAt: "2026-08-20T19:49:10Z",
    detailsUrl: "https://github.com/o/r/actions/runs/32410608825/job/96559891864"
  },
  {
    __typename: "CheckRun",
    name: "build",
    workflowName: "release",
    status: "IN_PROGRESS",
    startedAt: "2026-08-20T19:47:57Z",
    detailsUrl: "https://github.com/o/r/actions/runs/32410608825/job/96559892197"
  },
  { __typename: "StatusContext", context: "CodeRabbit", state: "SUCCESS", targetUrl: "" }
];

test("every check keeps its own name, workflow and how long it took", () => {
  const { checks } = hive().checksSummary(ROLLUP);
  assert.deepEqual(checks.map((c) => c.name), ["tests", "build", "CodeRabbit"]);
  assert.deepEqual(checks.map((c) => c.state), ["failed", "running", "passed"]);
  assert.equal(checks[0].workflow, "ci");
  assert.equal(checks[0].took, 72000);
});

test("a check run carries the ids the log and the rerun need, a status context does not", () => {
  const { checks } = hive().checksSummary(ROLLUP);
  assert.deepEqual({ run: checks[0].run, job: checks[0].job }, { run: 32410608825, job: 96559891864 });
  assert.deepEqual({ run: checks[2].run, job: checks[2].job }, { run: 0, job: 0 });
});

test("a running check does not count as failed while it has not finished", () => {
  const h = hive();
  assert.equal(h.checksSummary(ROLLUP).ci, "failed");
  assert.equal(h.checksSummary(ROLLUP.slice(1)).ci, "running");
  assert.equal(h.checksSummary([]).ci, "none");
  assert.deepEqual(h.checksSummary([]).checks, []);
});

test("a PR with CI still running is asked about again sooner than a settled one", async () => {
  const h = hive();
  const halfAMinuteAgo = Date.now() - 30000;
  h.prCache.set("o/r#1", { at: halfAMinuteAgo, data: { key: "o/r#1", state: "open", ci: "passed" } });
  h.prCache.set("o/r#2", { at: halfAMinuteAgo, data: { key: "o/r#2", state: "open", ci: "running" } });

  await h.prData("o/r#1");
  assert.deepEqual(h.prsAsked(), []);

  await h.prData("o/r#2");
  assert.deepEqual(h.prsAsked(), ["o/r#2"]);
});

test("the PR says which commit it is at, and only a new commit drops the diff read for the old one", async () => {
  const h = hive();
  let head = "a".repeat(40);
  h.reply(() => prNode({ headRefOid: head }));
  h.otherwise(() => ({ ok: true, out: "", error: "" }));
  const routes = new Map();
  h.register((method, path, handler) => routes.set(path, handler), async () => ({}));
  const readDiff = () => routes.get("/api/prs/diff")({}, {}, new URL("http://hive/api/prs/diff?key=o%2Fr%231"), () => {});
  const diffsAsked = () => h.asked.filter((request) => request.startsWith("pr diff")).length;
  const askAgain = () => { h.prCache.get("o/r#1").at = 0; };

  assert.equal((await h.prData("o/r#1")).head, head);
  await readDiff();
  askAgain();
  await h.prData("o/r#1");
  await readDiff();
  assert.equal(diffsAsked(), 1, "the same commit keeps the diff already read");

  head = "b".repeat(40);
  askAgain();
  assert.equal((await h.prData("o/r#1")).head, head);
  await readDiff();
  assert.equal(diffsAsked(), 2, "the PR moved, so its diff is read again");
});

const ESC = String.fromCharCode(27);
const BOM = String.fromCharCode(0xfeff);
const LOG = [
  `Lint\tRun linting\t${BOM}2026-08-20T18:57:37.1871592Z [group]Run pnpm lint:check`,
  `Lint\tRun linting\t2026-08-20T18:57:37.1871965Z ${ESC}[36;1mpnpm lint:check${ESC}[0m`,
  "Lint\tRun linting\t2026-08-20T18:57:37.1878359Z ^[[36mshell^[[0m: /usr/bin/bash -e {0}",
  "Lint\tRun linting\t2026-08-20T18:57:37.1878839Z [endgroup]",
  "Lint\tRun linting\t2026-08-20T18:57:46.0013920Z src/foo.spec.ts format",
  "Lint\tRun linting\t2026-08-20T18:57:47.0000000Z [error]Process completed with exit code 1."
].join("\n");

test("a job log loses the job, step and timestamp columns, and the escape codes with them", () => {
  const { lines } = hive().readJobLog(LOG);
  assert.equal(lines[1].text, "pnpm lint:check");
  assert.equal(lines[1].step, "Run linting");
  assert.deepEqual(lines.map((l) => l.kind), ["group", "line", "line", "line", "bad"]);
  assert.equal(lines[0].text, "Run pnpm lint:check");
  assert.equal(lines[2].text, "shell: /usr/bin/bash -e {0}");
  assert.equal(lines[4].text, "Process completed with exit code 1.");
});

test("a log longer than the cap keeps the end, where the error is, and says how much it dropped", () => {
  const many = Array.from({ length: 900 }, (_, i) => `tests\tRun npm test\t2026-08-20T18:57:37Z line ${i}`).join("\n");
  const { lines, cut } = hive().readJobLog(many, 400);
  assert.equal(cut, 500);
  assert.equal(lines.length, 400);
  assert.equal(lines[lines.length - 1].text, "line 899");
});

test("an empty log is not an error, it is just no lines", () => {
  assert.deepEqual(hive().readJobLog(""), { cut: 0, lines: [] });
});

const TALK_OWN = JSON.stringify({
  comments: [{ author: { login: "jonas" }, createdAt: "2026-08-20T12:00:00Z", body: "does it reproduce?", url: "u1" }],
  reviews: [
    { author: { login: "vitor" }, submittedAt: "2026-08-20T13:00:00Z", body: "", state: "APPROVED" },
    { author: { login: "ana" }, submittedAt: "2026-08-20T14:00:00Z", body: "", state: "COMMENTED" }
  ]
});

const TALK_INLINE = JSON.stringify([{
  user: { login: "vitor" },
  created_at: "2026-08-20T11:00:00Z",
  body: "extract this into a constant",
  path: "app/doctor/doctor-core.mjs",
  line: 67,
  diff_hunk: "@@ -1 +1 @@\n a\n b\n c\n+d",
  html_url: "u2"
}]);

test("the conversation puts comments, reviews and diff threads on one line, oldest first", async () => {
  const h = hive();
  h.otherwise((args) => ({ ok: true, out: args[0] === "api" ? TALK_INLINE : TALK_OWN, error: "" }));
  const talk = await h.prTalk("o/r#1");
  assert.deepEqual(talk.map((t) => t.kind), ["inline", "comment", "review"]);
  assert.equal(talk[0].path, "app/doctor/doctor-core.mjs");
  assert.equal(talk[0].line, 67);
  assert.equal(talk[2].verdict, "approved");
});

test("an empty review that only carries inline notes does not become a message of its own", async () => {
  const h = hive();
  h.otherwise((args) => ({ ok: true, out: args[0] === "api" ? "[]" : TALK_OWN, error: "" }));
  const talk = await h.prTalk("o/r#1");
  assert.equal(talk.filter((t) => t.who === "ana").length, 0);
});

test("a commit keeps the short sha, the headline and who wrote it", () => {
  const c = hive().oneCommit({
    oid: "a3f9c21b8e4d5f6a7b8c9d0e1f2a3b4c5d6e7f80",
    messageHeadline: "fix(cli): doctor stops when Canopy is down",
    messageBody: "why",
    authors: [{ login: "umaArtemis" }],
    committedDate: "2026-08-20T10:00:00Z"
  });
  assert.deepEqual(c, {
    sha: "a3f9c21",
    title: "fix(cli): doctor stops when Canopy is down",
    body: "why",
    who: "umaArtemis",
    when: "2026-08-20T10:00:00Z"
  });
});

test("a pull request GitHub says does not exist drops off the list on its own", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.reply(() => ({ repoNotFound: "Could not resolve to a Repository with the name 'o/r'." }));
  const list = await h.collectPrs();
  assert.deepEqual(list, []);
  assert.equal(h.registry()[0].retired, true);
});

test("one the panel could not read for a passing reason stays, and says why", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.reply(() => ({ fail: "HTTP 502" }));
  const list = await h.collectPrs();
  assert.equal(list.length, 1);
  assert.match(list[0].error, /GitHub is down/);
  assert.ok(!list[0].missing);
  assert.ok(!h.registry()[0].retired);
});

const pictures = () => {
  const asked = [];
  let answer = () => ({ status: 200, headers: new Map(), body: Buffer.from("") });
  const sh = async (command, args) => {
    asked.push(args.join(" "));
    if (args[0] === "auth") return "gho_test\n";
    return JSON.stringify({ head: { sha: "headsha" }, base: { sha: "basesha" } });
  };
  const fetchImpl = async (where) => {
    asked.push(where);
    const response = answer(where);
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      headers: { get: (name) => response.headers.get(name) ?? null },
      arrayBuffer: async () => response.body
    };
  };
  const domain = createPrDomain({
    sh,
    shr: async () => ({ ok: true, out: "{}", error: "" }),
    extractJson,
    languageOf: () => "",
    paintLines: (text) => text.split("\n"),
    fetchImpl
  });
  return {
    NOISE,
    PICTURE,
    pictureKind: domain.pictureKind,
    prPicture: domain.prPicture,
    asked,
    reply: (fn) => { answer = fn; }
  };
};

const answered = (status, body = Buffer.from("png"), headers = {}) => () => ({
  status,
  headers: new Map(Object.entries(headers)),
  body
});

test("an image is a file to look at, not noise to bury at the end of the list", () => {
  const h = pictures();
  for (const path of ["docs/tela.png", "app/assets/icon.jpg", "web/logo.svg", "a/frame.gif"]) {
    assert.equal(h.NOISE.test(path), false, `${path} was filed as noise`);
    assert.ok(h.PICTURE.test(path), `${path} was not recognised as an image`);
  }
  for (const path of ["package-lock.json", "app/assets/icon.icns", "web/f.woff2", "dist/app.js"]) {
    assert.equal(h.NOISE.test(path), true, `${path} stopped being noise`);
  }
});

test("the kind the browser is told matches the extension, not what GitHub answers", () => {
  const h = pictures();
  assert.equal(h.pictureKind("a/b.PNG"), "image/png");
  assert.equal(h.pictureKind("a/b.jpeg"), "image/jpeg");
  assert.equal(h.pictureKind("a/b.svg"), "image/svg+xml");
  assert.equal(h.pictureKind("a/b.mjs"), "");
});

test("each side of the diff is read from its own commit", async () => {
  const h = pictures();
  h.reply(answered(200));

  const now = await h.prPicture("o/r#7", "docs/tela.png", "after");
  assert.equal(now.ok, true);
  assert.equal(now.kind, "image/png");
  assert.ok(h.asked.some((a) => a.includes("/contents/docs/tela.png?ref=headsha")));

  const was = await h.prPicture("o/r#7", "docs/tela.png", "before");
  assert.equal(was.ok, true);
  assert.ok(h.asked.some((a) => a.includes("/contents/docs/tela.png?ref=basesha")));

  assert.equal(h.asked.filter((a) => a.startsWith("api repos/")).length, 1, "GitHub was asked twice for the same two commits");
});

test("a path that climbs out of the repo never reaches GitHub", async () => {
  const h = pictures();
  const out = await h.prPicture("o/r#7", "../../../etc/secret.png", "after");
  assert.equal(out.ok, undefined);
  assert.equal(out.code, 400);
  assert.deepEqual(h.asked, []);
});

test("a file that is not an image is refused before GitHub is asked", async () => {
  const h = pictures();
  const out = await h.prPicture("o/r#7", "app/server.mjs", "after");
  assert.equal(out.code, 400);
  assert.deepEqual(h.asked, []);
});

test("an image that only exists on one side says so instead of hanging on a broken picture", async () => {
  const h = pictures();
  h.reply(answered(404));
  const out = await h.prPicture("o/r#7", "docs/tela.png", "before");
  assert.equal(out.code, 404);
  assert.match(out.error, /not on that side/);
});

test("an image too heavy to open is refused before it is read", async () => {
  const h = pictures();
  h.reply(answered(200, Buffer.from("png"), { "content-length": String(64 << 20) }));
  const out = await h.prPicture("o/r#7", "docs/tela.png", "after");
  assert.equal(out.code, 413);
});

test("the list carries a stamp, and a window that already holds that list gets 'same' instead of the list", async () => {
  const h = hive();
  h.seed([{ key: "o/r#1", session: "a-chat" }]);
  h.prCache.set("o/r#1", { at: 0, data: heldBefore("o/r#1") });
  h.reply(() => prNode({ title: "read now" }));
  const routes = new Map();
  h.register((method, path, handler) => routes.set(path, handler), async () => ({}));
  const read = (query = "") => routes.get("/api/prs")({}, {}, new URL(`http://hive/api/prs${query}`), (body) => body);

  const first = await read();
  assert.match(first.stamp, /^[0-9a-f]{16}$/);
  assert.deepEqual(await read(`?seen=${first.stamp}`), { same: true, stamp: first.stamp, me: "jonas" });

  await h.idle();
  const moved = await read(`?seen=${first.stamp}`);
  assert.notEqual(moved.stamp, first.stamp);
  assert.deepEqual(titles(moved.prs), ["read now"]);
});
