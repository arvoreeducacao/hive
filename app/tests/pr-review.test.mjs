import test from "node:test";
import assert from "node:assert/strict";
import {
  REACTIONS,
  REVIEW_THREADS_QUERY,
  VIEWED_FILES_QUERY,
  githubAnswerOf,
  keyAsk,
  newCommentIdOf,
  pullRequestIdOf,
  reactedOf,
  reactionsOf,
  resolvedOf,
  threadsPageOf,
  viewedPageOf,
  viewedSetOf
} from "../lib/pr-review.mjs";

const group = (content, count, mine = false) => ({ content, viewerHasReacted: mine, reactors: { totalCount: count } });

const rawComment = (over = {}) => ({
  id: "PRRC_kwDOAbc1",
  author: { login: "marina-lima" },
  body: "this loop reads the file twice",
  createdAt: "2026-11-30T12:00:00Z",
  reactionGroups: [],
  ...over
});

const rawThread = (over = {}) => ({
  id: "PRRT_kwDOAbc1",
  path: "app/lib/prs.mjs",
  line: 42,
  startLine: 40,
  originalLine: 41,
  originalStartLine: 39,
  diffSide: "RIGHT",
  isResolved: false,
  isOutdated: false,
  comments: { nodes: [rawComment()] },
  ...over
});

const threadsData = (nodes, pageInfo = { hasNextPage: false, endCursor: "Y3Vyc29yOjE=" }) => ({ repository: { pullRequest: { reviewThreads: { pageInfo, nodes } } } });

test("a review thread keeps its node ids, both line pairs, its side and its comments in order", () => {
  const reply = rawComment({ id: "PRRC_kwDOAbc2", author: { login: "jonasc" }, body: "fixed in the next commit", createdAt: "2026-11-30T12:05:00Z" });
  const page = threadsPageOf(threadsData([rawThread({ comments: { nodes: [rawComment(), reply] } })]));
  assert.deepEqual(page, {
    next: null,
    threads: [{
      id: "PRRT_kwDOAbc1",
      path: "app/lib/prs.mjs",
      line: 42,
      startLine: 40,
      originalLine: 41,
      originalStartLine: 39,
      side: "RIGHT",
      isResolved: false,
      isOutdated: false,
      comments: [
        { id: "PRRC_kwDOAbc1", author: "marina-lima", body: "this loop reads the file twice", createdAt: "2026-11-30T12:00:00Z", reactions: [] },
        { id: "PRRC_kwDOAbc2", author: "jonasc", body: "fixed in the next commit", createdAt: "2026-11-30T12:05:00Z", reactions: [] }
      ],
      moreComments: false
    }]
  });
});

test("an outdated thread has no line on the current diff but keeps the original one to be placed", () => {
  const [thread] = threadsPageOf(threadsData([rawThread({ line: null, startLine: null, originalLine: 17, originalStartLine: null, diffSide: "LEFT", isOutdated: true, isResolved: true })])).threads;
  assert.equal(thread.line, null);
  assert.equal(thread.startLine, null);
  assert.equal(thread.originalLine, 17);
  assert.equal(thread.originalStartLine, null);
  assert.equal(thread.side, "LEFT");
  assert.equal(thread.isOutdated, true);
  assert.equal(thread.isResolved, true);
});

test("a thread of a deleted account or with odd fields still reads, with null where GitHub gave nothing", () => {
  const [thread] = threadsPageOf(threadsData([rawThread({ diffSide: "MIDDLE", line: "7", comments: { nodes: [null, rawComment({ author: null, body: null, reactionGroups: null })] } })])).threads;
  assert.equal(thread.side, null);
  assert.equal(thread.line, null);
  assert.deepEqual(thread.comments, [{ id: "PRRC_kwDOAbc1", author: null, body: "", createdAt: "2026-11-30T12:00:00Z", reactions: [] }]);
});

test("reactions keep only those someone gave, in GitHub's order, and say which ones are mine", () => {
  const groups = [group("THUMBS_UP", 2, true), group("THUMBS_DOWN", 0), group("LAUGH", 0, false), group("HEART", 1), group("ROCKET", 3, true), group("SPARKLES", 4), null, { content: "EYES" }];
  assert.deepEqual(reactionsOf(groups), [
    { content: "THUMBS_UP", count: 2, mine: true },
    { content: "HEART", count: 1, mine: false },
    { content: "ROCKET", count: 3, mine: true }
  ]);
  assert.deepEqual(reactionsOf(undefined), []);
  assert.deepEqual(REACTIONS, ["THUMBS_UP", "THUMBS_DOWN", "LAUGH", "HOORAY", "CONFUSED", "HEART", "ROCKET", "EYES"]);
});

test("a page of threads points to the next one only while GitHub says there is more", () => {
  assert.equal(threadsPageOf(threadsData([rawThread()], { hasNextPage: true, endCursor: "Y3Vyc29yOjEwMA==" })).next, "Y3Vyc29yOjEwMA==");
  assert.equal(threadsPageOf(threadsData([rawThread()], { hasNextPage: false, endCursor: "Y3Vyc29yOjEwMA==" })).next, null);
  assert.equal(threadsPageOf(threadsData([rawThread()], { hasNextPage: true, endCursor: null })).next, null);
  assert.equal(threadsPageOf({ repository: { pullRequest: null } }), null);
  assert.equal(threadsPageOf(undefined), null);
});

test("the queries page threads at 100 with 50 comments each, and files at 100, from a cursor", () => {
  assert.match(REVIEW_THREADS_QUERY, /reviewThreads\(first: 100, after: \$after\)/);
  assert.match(REVIEW_THREADS_QUERY, /comments\(first: 50\)/);
  assert.match(REVIEW_THREADS_QUERY, /reactionGroups \{ content viewerHasReacted reactors \{ totalCount \} \}/);
  assert.match(VIEWED_FILES_QUERY, /files\(first: 100, after: \$after\)/);
});

test("a page of files gives each path its viewed state, the pull request node id and the next cursor", () => {
  const data = {
    repository: {
      pullRequest: {
        id: "PR_kwDOAbc9",
        files: {
          pageInfo: { hasNextPage: true, endCursor: "MTAw" },
          nodes: [
            { path: "app/lib/prs.mjs", viewerViewedState: "VIEWED" },
            { path: "app/server.mjs", viewerViewedState: "UNVIEWED" },
            { path: "README.md", viewerViewedState: "DISMISSED" },
            { path: "odd.txt", viewerViewedState: "SOMETHING_NEW" },
            null
          ]
        }
      }
    }
  };
  assert.deepEqual(viewedPageOf(data), {
    pullRequestId: "PR_kwDOAbc9",
    files: [["app/lib/prs.mjs", "VIEWED"], ["app/server.mjs", "UNVIEWED"], ["README.md", "DISMISSED"]],
    next: "MTAw"
  });
  assert.equal(viewedPageOf({ repository: { pullRequest: { id: "PR_kwDOAbc9" } } }), null);
  assert.equal(viewedPageOf({ repository: { pullRequest: { files: { nodes: [] } } } }), null);
});

test("the write answers give the new comment id, the thread state, the reactions and whether the file mark took", () => {
  assert.equal(newCommentIdOf({ addPullRequestReviewThreadReply: { comment: { id: "PRRC_kwDOAbc3" } } }), "PRRC_kwDOAbc3");
  assert.equal(newCommentIdOf({ addPullRequestReviewThreadReply: null }), "");
  assert.equal(resolvedOf({ resolveReviewThread: { thread: { isResolved: true } } }), true);
  assert.equal(resolvedOf({ unresolveReviewThread: { thread: { isResolved: false } } }), false);
  assert.equal(resolvedOf({ resolveReviewThread: null }), null);
  assert.deepEqual(reactedOf({ addReaction: { subject: { reactionGroups: [group("HEART", 1, true), group("EYES", 0)] } } }), [{ content: "HEART", count: 1, mine: true }]);
  assert.deepEqual(reactedOf({ removeReaction: { subject: { reactionGroups: [group("HEART", 0)] } } }), []);
  assert.equal(reactedOf({ addReaction: null }), null);
  assert.equal(pullRequestIdOf({ repository: { pullRequest: { id: "PR_kwDOAbc9" } } }), "PR_kwDOAbc9");
  assert.equal(pullRequestIdOf({ repository: { pullRequest: null } }), "");
  assert.equal(viewedSetOf({ markFileAsViewed: { pullRequest: { id: "PR_kwDOAbc9" } } }), true);
  assert.equal(viewedSetOf({ unmarkFileAsViewed: { pullRequest: { id: "PR_kwDOAbc9" } } }), true);
  assert.equal(viewedSetOf({ markFileAsViewed: null }), false);
});

test("a GitHub answer is its data, a refusal in one line, or a rate limit", () => {
  const data = { repository: { pullRequest: { id: "PR_kwDOAbc9" } } };
  assert.deepEqual(githubAnswerOf({ ok: true, out: JSON.stringify({ data }), error: "" }), { data });
  assert.deepEqual(
    githubAnswerOf({ ok: false, out: JSON.stringify({ data: null, errors: [{ message: "Could not resolve to a node with the global id of 'PRRT_gone'" }, { message: "second" }] }), error: "GraphQL: Could not resolve..." }),
    { status: 400, error: "Could not resolve to a node with the global id of 'PRRT_gone'" }
  );
  assert.deepEqual(githubAnswerOf({ ok: false, out: "", error: "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable" }), { status: 400, error: "To get started with GitHub CLI, please run: gh auth login" });
  assert.deepEqual(githubAnswerOf({ ok: false, out: "", error: "Command failed: gh api graphql -f query=mutation {\n -f body=secret words" }), { status: 400, error: "gh stopped before GitHub answered" });
  assert.deepEqual(githubAnswerOf({ ok: false, out: "", error: "" }), { status: 400, error: "GitHub refused without saying why" });
  assert.equal(githubAnswerOf({ ok: false, out: "", error: "x".repeat(900) }).error.length, 300);
  assert.deepEqual(githubAnswerOf({ ok: true, out: "<html>", error: "" }), { status: 502, error: "GitHub answered something unreadable" });
  assert.deepEqual(githubAnswerOf({ ok: true, out: JSON.stringify({ data: null }), error: "" }), { status: 502, error: "GitHub answered something unreadable" });
});

test("a rate limit is told apart however GitHub says it", () => {
  const limited = { status: 429, error: "GitHub is rate limiting this account, try again in a few minutes" };
  assert.deepEqual(githubAnswerOf({ ok: false, out: JSON.stringify({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] }), error: "GraphQL: API rate limit exceeded for user ID 1." }), limited);
  assert.deepEqual(githubAnswerOf({ ok: false, out: "", error: "gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)" }), limited);
  assert.deepEqual(githubAnswerOf({ ok: false, out: "", error: "gh: HTTP 429: Too Many Requests" }), limited);
  assert.deepEqual(githubAnswerOf({ ok: false, out: JSON.stringify({ errors: [{ message: "Something went wrong" }] }), error: "warning\nAPI rate limit exceeded for user ID 1." }), limited);
});

test("a key is an owner/repo#number or a pull request link, and nothing else", () => {
  assert.deepEqual(keyAsk("acme/hive#1477"), { key: "acme/hive#1477" });
  assert.deepEqual(keyAsk("https://github.com/acme/hive/pull/1477"), { key: "acme/hive#1477" });
  for (const wrong of [null, "", "hive#1477", "acme/hive", "a/b#c", 1477]) {
    assert.deepEqual(keyAsk(wrong), { error: "key should be a pull request, as owner/repo#number" });
  }
});

test("a thread with more comments than one page says so, so the screen can point to GitHub", () => {
  const raw = rawThread();
  raw.comments.pageInfo = { hasNextPage: true };
  const [thread] = threadsPageOf(threadsData([raw])).threads;
  assert.equal(thread.moreComments, true);
});
