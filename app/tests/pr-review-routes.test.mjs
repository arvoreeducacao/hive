import test from "node:test";
import assert from "node:assert/strict";
import { REPLY_MUTATION, RESOLVE_MUTATION, UNRESOLVE_MUTATION } from "../lib/pr-tools.mjs";
import {
  ADD_REACTION_MUTATION,
  MARK_VIEWED_MUTATION,
  PULL_REQUEST_ID_QUERY,
  REMOVE_REACTION_MUTATION,
  REVIEW_BODY_MAX,
  REVIEW_THREADS_QUERY,
  UNMARK_VIEWED_MUTATION,
  VIEWED_FILES_QUERY
} from "../lib/pr-review.mjs";
import { createPrReviewDomain } from "../routes/pr-review.mjs";

const ME = "jonasc";
const NOW = Date.parse("2026-11-30T12:00:00Z");
const KEY = "acme/hive#1477";
const PR_ID = "PR_kwDOAbc9";
const THREAD = "PRRT_kwDOAbc1";
const COMMENT = "PRRC_kwDOAbc1";
const LIMITED = { said: { error: "GitHub is rate limiting this account, try again in a few minutes" }, code: 429 };
const PR_ARGS = ["-f", "owner=acme", "-f", "name=hive", "-F", "number=1477"];

const answered = (data) => ({ ok: true, out: JSON.stringify({ data }), error: "" });
const refused = (message) => ({ ok: false, out: JSON.stringify({ data: null, errors: [{ message }] }), error: `GraphQL: ${message}` });
const rateLimited = () => ({ ok: false, out: JSON.stringify({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] }), error: "GraphQL: API rate limit exceeded for user ID 1." });
const group = (content, count, mine = false) => ({ content, viewerHasReacted: mine, reactors: { totalCount: count } });
const graphql = (query, ...fields) => ["api", "graphql", "-f", `query=${query}`, ...fields];

function rawThread(id, path, line) {
  return {
    id,
    path,
    line,
    startLine: null,
    originalLine: line,
    originalStartLine: null,
    diffSide: "RIGHT",
    isResolved: false,
    isOutdated: false,
    comments: { nodes: [{ id: `${id}-c`, author: { login: "marina-lima" }, body: "why here?", createdAt: "2026-11-30T11:00:00Z", reactionGroups: [group("EYES", 1, true)] }] }
  };
}

const threadsPage = (nodes, endCursor = null) => answered({ repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: !!endCursor, endCursor }, nodes } } } });
const filesPage = (files, endCursor = null) => answered({ repository: { pullRequest: { id: PR_ID, files: { pageInfo: { hasNextPage: !!endCursor, endCursor }, nodes: files.map(([path, viewerViewedState]) => ({ path, viewerViewedState })) } } } });

function harness(answers = [], over = {}) {
  const calls = [];
  const forgotten = [];
  const queue = [...answers];
  const domain = createPrReviewDomain({
    gh: async (args, options) => {
      calls.push({ args, options });
      if (!queue.length) throw new Error("the fake gh has no answer left");
      return queue.shift();
    },
    me: async () => (over.me === undefined ? ME : over.me),
    forget: (key) => forgotten.push(key),
    now: () => NOW
  });
  const handlers = new Map();
  let asked = null;
  domain.register((method, path, handler) => handlers.set(`${method} ${path}`, handler), async () => asked);
  const call = async (method, path, body) => {
    asked = body;
    const url = new URL(`http://localhost${path}`);
    let answer = null;
    await handlers.get(`${method} ${url.pathname}`)({}, {}, url, (said, code = 200) => { answer = { said, code }; });
    return answer;
  };
  return { call, calls, forgotten, routes: [...handlers.keys()] };
}

const atKey = (path, key = KEY) => `${path}?key=${encodeURIComponent(key)}`;

test("the review routes are the six the code view calls", () => {
  assert.deepEqual(harness().routes, [
    "GET /api/prs/review-threads",
    "POST /api/prs/review-threads/reply",
    "POST /api/prs/review-threads/resolve",
    "POST /api/prs/reactions",
    "GET /api/prs/viewed",
    "POST /api/prs/viewed"
  ]);
});

test("the review threads come with the viewer's login, every comment and its reactions", async () => {
  const { call, calls } = harness([threadsPage([rawThread(THREAD, "app/server.mjs", 12)])]);
  const answer = await call("GET", atKey("/api/prs/review-threads"));
  assert.deepEqual(answer, {
    code: 200,
    said: {
      me: ME,
      threads: [{
        id: THREAD,
        path: "app/server.mjs",
        line: 12,
        startLine: null,
        originalLine: 12,
        originalStartLine: null,
        side: "RIGHT",
        isResolved: false,
        isOutdated: false,
        comments: [{ id: `${THREAD}-c`, author: "marina-lima", body: "why here?", createdAt: "2026-11-30T11:00:00Z", reactions: [{ content: "EYES", count: 1, mine: true }] }],
        moreComments: false
      }]
    }
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, graphql(REVIEW_THREADS_QUERY, ...PR_ARGS));
});

test("the review threads are read page after page until GitHub says there is no more", async () => {
  const { call, calls } = harness([
    threadsPage([rawThread("PRRT_1", "a.js", 1), rawThread("PRRT_2", "a.js", 2)], "Y3Vyc29yOjEwMA=="),
    threadsPage([rawThread("PRRT_3", "b.js", 3)], "Y3Vyc29yOjIwMA=="),
    threadsPage([rawThread("PRRT_4", "c.js", 4)])
  ]);
  const answer = await call("GET", atKey("/api/prs/review-threads", "https://github.com/acme/hive/pull/1477"));
  assert.deepEqual(answer.said.threads.map((one) => one.id), ["PRRT_1", "PRRT_2", "PRRT_3", "PRRT_4"]);
  assert.deepEqual(calls.map((one) => one.args), [
    graphql(REVIEW_THREADS_QUERY, ...PR_ARGS),
    graphql(REVIEW_THREADS_QUERY, ...PR_ARGS, "-f", "after=Y3Vyc29yOjEwMA=="),
    graphql(REVIEW_THREADS_QUERY, ...PR_ARGS, "-f", "after=Y3Vyc29yOjIwMA==")
  ]);
});

test("a cursor GitHub repeats ends the paging instead of looping", async () => {
  const { call, calls } = harness([
    threadsPage([rawThread("PRRT_1", "a.js", 1)], "same"),
    threadsPage([rawThread("PRRT_2", "a.js", 2)], "same")
  ]);
  const answer = await call("GET", atKey("/api/prs/review-threads"));
  assert.deepEqual(answer.said.threads.map((one) => one.id), ["PRRT_1", "PRRT_2"]);
  assert.equal(calls.length, 2);
});

test("an unknown viewer login reads as empty, and the threads still come", async () => {
  const { call } = harness([threadsPage([])], { me: "" });
  assert.deepEqual(await call("GET", atKey("/api/prs/review-threads")), { said: { me: "", threads: [] }, code: 200 });
});

test("a missing or malformed key never reaches GitHub", async () => {
  const { call, calls } = harness();
  const wrongKey = { said: { error: "key should be a pull request, as owner/repo#number" }, code: 400 };
  assert.deepEqual(await call("GET", "/api/prs/review-threads"), wrongKey);
  assert.deepEqual(await call("GET", atKey("/api/prs/review-threads", "hive#1477")), wrongKey);
  assert.deepEqual(await call("GET", "/api/prs/review-threads?key=acme/hive#1477"), wrongKey, "an unencoded # is a fragment, so the number never arrives");
  assert.deepEqual(await call("GET", atKey("/api/prs/viewed", "")), wrongKey);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/reply", { key: 1477, thread: THREAD, body: "ok" }), wrongKey);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/resolve", { thread: THREAD, resolved: true }), wrongKey);
  assert.deepEqual(await call("POST", "/api/prs/reactions", { key: "nope", subject: COMMENT, content: "HEART", on: true }), wrongKey);
  assert.deepEqual(await call("POST", "/api/prs/viewed", null), wrongKey);
  assert.equal(calls.length, 0);
});

test("a reply goes as -f fields untouched, quotes and newlines included, and comes back as a comment", async () => {
  const body = "He said \"don't\" here.\nSecond line with `code`, $(whoami), {braces} and a = sign.\n\n- item\n";
  const { call, calls, forgotten } = harness([answered({ addPullRequestReviewThreadReply: { comment: { id: "PRRC_kwDOAbc7" } } })]);
  const answer = await call("POST", "/api/prs/review-threads/reply", { key: KEY, thread: THREAD, body });
  assert.deepEqual(answer, { code: 200, said: { ok: true, comment: { id: "PRRC_kwDOAbc7", author: ME, body, createdAt: "2026-11-30T12:00:00.000Z", reactions: [] } } });
  assert.deepEqual(calls[0].args, graphql(REPLY_MUTATION, "-f", `thread=${THREAD}`, "-f", `body=${body}`));
  assert.ok(!calls[0].args[3].includes("don't"), "the body never goes inside the query");
  assert.deepEqual(forgotten, [KEY]);
});

test("a reply needs a thread id and a body that is neither empty nor too long", async () => {
  const { call, calls } = harness();
  const ask = (over) => call("POST", "/api/prs/review-threads/reply", { key: KEY, thread: THREAD, body: "ok", ...over });
  const noThread = { said: { error: "thread should be the id of a review thread" }, code: 400 };
  assert.deepEqual(await ask({ thread: undefined }), noThread);
  assert.deepEqual(await ask({ thread: 12 }), noThread);
  assert.deepEqual(await ask({ thread: "" }), noThread);
  assert.deepEqual(await ask({ thread: "PRRT x\" }" }), noThread);
  assert.deepEqual(await ask({ thread: "P".repeat(257) }), noThread);
  const emptyBody = { said: { error: "body should not be empty" }, code: 400 };
  assert.deepEqual(await ask({ body: undefined }), emptyBody);
  assert.deepEqual(await ask({ body: "" }), emptyBody);
  assert.deepEqual(await ask({ body: " \n\t " }), emptyBody);
  assert.deepEqual(await ask({ body: ["ok"] }), emptyBody);
  assert.deepEqual(await ask({ body: "x".repeat(REVIEW_BODY_MAX + 1) }), { said: { error: "body should be at most 65536 characters" }, code: 400 });
  assert.deepEqual(await ask({ body: "ok\u0000" }), { said: { error: "body should not hold a null character" }, code: 400 });
  assert.equal(calls.length, 0);
});

test("a reply GitHub refuses says what GitHub said, in one line, and leaves the cache alone", async () => {
  const { call, forgotten } = harness([refused("Could not resolve to a node with the global id of 'PRRT_gone'")]);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/reply", { key: KEY, thread: "PRRT_gone", body: "ok" }), {
    said: { error: "Could not resolve to a node with the global id of 'PRRT_gone'" },
    code: 400
  });
  assert.deepEqual(forgotten, []);
});

test("a reply GitHub took without naming the comment is an unreadable answer", async () => {
  const { call } = harness([answered({ addPullRequestReviewThreadReply: { comment: null } })]);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/reply", { key: KEY, thread: THREAD, body: "ok" }), { said: { error: "GitHub answered something unreadable" }, code: 502 });
});

test("resolving and reopening a thread use GitHub's two mutations and answer the state it ended in", async () => {
  const { call, calls, forgotten } = harness([
    answered({ resolveReviewThread: { thread: { isResolved: true } } }),
    answered({ unresolveReviewThread: { thread: { isResolved: false } } })
  ]);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/resolve", { key: KEY, thread: THREAD, resolved: true }), { said: { ok: true, isResolved: true }, code: 200 });
  assert.deepEqual(await call("POST", "/api/prs/review-threads/resolve", { key: KEY, thread: THREAD, resolved: false }), { said: { ok: true, isResolved: false }, code: 200 });
  assert.deepEqual(calls.map((one) => one.args), [
    graphql(RESOLVE_MUTATION, "-f", `thread=${THREAD}`),
    graphql(UNRESOLVE_MUTATION, "-f", `thread=${THREAD}`)
  ]);
  assert.deepEqual(forgotten, [KEY, KEY]);
});

test("resolving needs a thread id and a true or false", async () => {
  const { call, calls } = harness();
  assert.deepEqual(await call("POST", "/api/prs/review-threads/resolve", { key: KEY, thread: THREAD, resolved: "yes" }), { said: { error: "resolved should be true or false" }, code: 400 });
  assert.deepEqual(await call("POST", "/api/prs/review-threads/resolve", { key: KEY, resolved: true }), { said: { error: "thread should be the id of a review thread" }, code: 400 });
  assert.equal(calls.length, 0);
});

test("a reaction is added or removed on its comment and answers the comment's reactions after it", async () => {
  const { call, calls, forgotten } = harness([
    answered({ addReaction: { subject: { reactionGroups: [group("THUMBS_UP", 0), group("HEART", 2, true)] } } }),
    answered({ removeReaction: { subject: { reactionGroups: [group("HEART", 1, false)] } } })
  ]);
  assert.deepEqual(await call("POST", "/api/prs/reactions", { key: KEY, subject: COMMENT, content: "HEART", on: true }), { said: { ok: true, reactions: [{ content: "HEART", count: 2, mine: true }] }, code: 200 });
  assert.deepEqual(await call("POST", "/api/prs/reactions", { key: KEY, subject: COMMENT, content: "HEART", on: false }), { said: { ok: true, reactions: [{ content: "HEART", count: 1, mine: false }] }, code: 200 });
  assert.deepEqual(calls.map((one) => one.args), [
    graphql(ADD_REACTION_MUTATION, "-f", `subject=${COMMENT}`, "-f", "content=HEART"),
    graphql(REMOVE_REACTION_MUTATION, "-f", `subject=${COMMENT}`, "-f", "content=HEART")
  ]);
  assert.deepEqual(forgotten, []);
});

test("a reaction needs a comment id, one of GitHub's reaction names and a true or false", async () => {
  const { call, calls } = harness();
  const ask = (over) => call("POST", "/api/prs/reactions", { key: KEY, subject: COMMENT, content: "HEART", on: true, ...over });
  const wrongContent = { said: { error: "content should be one of THUMBS_UP, THUMBS_DOWN, LAUGH, HOORAY, CONFUSED, HEART, ROCKET, EYES" }, code: 400 };
  assert.deepEqual(await ask({ content: "heart" }), wrongContent);
  assert.deepEqual(await ask({ content: "+1" }), wrongContent);
  assert.deepEqual(await ask({ content: undefined }), wrongContent);
  assert.deepEqual(await ask({ on: 1 }), { said: { error: "on should be true or false" }, code: 400 });
  assert.deepEqual(await ask({ subject: undefined }), { said: { error: "subject should be the id of a comment" }, code: 400 });
  assert.deepEqual(await ask({ subject: { id: COMMENT } }), { said: { error: "subject should be the id of a comment" }, code: 400 });
  assert.equal(calls.length, 0);
});

test("the viewed marks of every file are read page after page into one map", async () => {
  const { call, calls } = harness([
    filesPage([["app/server.mjs", "VIEWED"], ["app/lib/prs.mjs", "UNVIEWED"]], "MTAw"),
    filesPage([["README.md", "DISMISSED"], ["__proto__", "VIEWED"]])
  ]);
  const answer = await call("GET", atKey("/api/prs/viewed"));
  assert.equal(answer.code, 200);
  assert.deepEqual(Object.entries(answer.said.files), [["app/server.mjs", "VIEWED"], ["app/lib/prs.mjs", "UNVIEWED"], ["README.md", "DISMISSED"], ["__proto__", "VIEWED"]]);
  assert.deepEqual(calls.map((one) => one.args), [
    graphql(VIEWED_FILES_QUERY, ...PR_ARGS),
    graphql(VIEWED_FILES_QUERY, ...PR_ARGS, "-f", "after=MTAw")
  ]);
});

test("marking a file reuses the pull request id the viewed read already got", async () => {
  const { call, calls } = harness([
    filesPage([["app/server.mjs", "UNVIEWED"]]),
    answered({ markFileAsViewed: { pullRequest: { id: PR_ID } } }),
    answered({ unmarkFileAsViewed: { pullRequest: { id: PR_ID } } })
  ]);
  await call("GET", atKey("/api/prs/viewed"));
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "app/server.mjs", viewed: true }), { said: { ok: true, state: "VIEWED" }, code: 200 });
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "app/server.mjs", viewed: false }), { said: { ok: true, state: "UNVIEWED" }, code: 200 });
  assert.deepEqual(calls.slice(1).map((one) => one.args), [
    graphql(MARK_VIEWED_MUTATION, "-f", `pullRequest=${PR_ID}`, "-f", "path=app/server.mjs"),
    graphql(UNMARK_VIEWED_MUTATION, "-f", `pullRequest=${PR_ID}`, "-f", "path=app/server.mjs")
  ]);
});

test("marking a file before any read asks GitHub for the pull request id once", async () => {
  const { call, calls } = harness([
    answered({ repository: { pullRequest: { id: PR_ID } } }),
    answered({ markFileAsViewed: { pullRequest: { id: PR_ID } } }),
    answered({ markFileAsViewed: { pullRequest: { id: PR_ID } } })
  ]);
  const path = "app/src/app/pr side \"view\".js";
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path, viewed: true }), { said: { ok: true, state: "VIEWED" }, code: 200 });
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "app/server.mjs", viewed: true }), { said: { ok: true, state: "VIEWED" }, code: 200 });
  assert.deepEqual(calls.map((one) => one.args), [
    graphql(PULL_REQUEST_ID_QUERY, ...PR_ARGS),
    graphql(MARK_VIEWED_MUTATION, "-f", `pullRequest=${PR_ID}`, "-f", `path=${path}`),
    graphql(MARK_VIEWED_MUTATION, "-f", `pullRequest=${PR_ID}`, "-f", "path=app/server.mjs")
  ]);
});

test("marking a file needs a path and a true or false", async () => {
  const { call, calls } = harness();
  const wrongPath = { said: { error: "path should be the path of a file in the pull request" }, code: 400 };
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, viewed: true }), wrongPath);
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "  ", viewed: true }), wrongPath);
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "a".repeat(4097), viewed: true }), wrongPath);
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "a\u0000.js", viewed: true }), wrongPath);
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "a.js", viewed: "true" }), { said: { error: "viewed should be true or false" }, code: 400 });
  assert.equal(calls.length, 0);
});

test("a file GitHub will not mark says what GitHub said", async () => {
  const { call } = harness([
    answered({ repository: { pullRequest: { id: PR_ID } } }),
    refused("Path is not part of the pull request")
  ]);
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "nope.js", viewed: true }), { said: { error: "Path is not part of the pull request" }, code: 400 });
});

test("a pull request GitHub cannot find is a refusal on every read", async () => {
  const gone = "Could not resolve to a PullRequest with the number of 1477.";
  const { call } = harness([refused(gone), refused(gone), refused(gone)]);
  const said = { said: { error: gone }, code: 400 };
  assert.deepEqual(await call("GET", atKey("/api/prs/review-threads")), said);
  assert.deepEqual(await call("GET", atKey("/api/prs/viewed")), said);
  assert.deepEqual(await call("POST", "/api/prs/viewed", { key: KEY, path: "a.js", viewed: true }), said);
});

test("a rate limit answers 429 on reads and writes, even halfway through the pages", async () => {
  const { call, calls } = harness([
    threadsPage([rawThread("PRRT_1", "a.js", 1)], "Y3Vyc29yOjEwMA=="),
    rateLimited(),
    { ok: false, out: "", error: "gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)" },
    rateLimited(),
    rateLimited(),
    rateLimited()
  ]);
  assert.deepEqual(await call("GET", atKey("/api/prs/review-threads")), LIMITED);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/reply", { key: KEY, thread: THREAD, body: "ok" }), LIMITED);
  assert.deepEqual(await call("POST", "/api/prs/review-threads/resolve", { key: KEY, thread: THREAD, resolved: true }), LIMITED);
  assert.deepEqual(await call("POST", "/api/prs/reactions", { key: KEY, subject: COMMENT, content: "ROCKET", on: true }), LIMITED);
  assert.deepEqual(await call("GET", atKey("/api/prs/viewed")), LIMITED);
  assert.equal(calls.length, 6);
});

test("gh that breaks or answers garbage never leaves a route without an answer", async () => {
  const { call } = harness([{ ok: true, out: "<html>Bad gateway</html>", error: "" }]);
  assert.deepEqual(await call("GET", atKey("/api/prs/review-threads")), { said: { error: "GitHub answered something unreadable" }, code: 502 });
  assert.deepEqual(await call("GET", atKey("/api/prs/viewed")), { said: { error: "the fake gh has no answer left" }, code: 400 });
});
