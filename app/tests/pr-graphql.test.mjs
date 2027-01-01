import { test } from "node:test";
import assert from "node:assert/strict";
import { PR_BATCH_SIZE, prChunks, prQuery, rawOfPr, readPrAnswer } from "../lib/pr-graphql.mjs";
import { askedOf, prNode } from "./github-graphql-fake.mjs";

test("the pull requests of one repository go in one block, each under its own alias, and the names travel as variables", () => {
  const { query, variables, places } = prQuery(["o/r#1", "o/r#2", "x/y#3"]);
  assert.match(query, /r0: repository\(owner: \$owner0, name: \$name0\) \{ p1: pullRequest\(number: 1\) \{ \.\.\.PrFields \} p2: pullRequest\(number: 2\) \{ \.\.\.PrFields \} \}/);
  assert.match(query, /r1: repository\(owner: \$owner1, name: \$name1\) \{ p3: pullRequest\(number: 3\) \{ \.\.\.PrFields \} \}/);
  assert.match(query, /^query\(\$owner0: String!, \$name0: String!, \$owner1: String!, \$name1: String!\)/);
  assert.deepEqual(variables, { owner0: "o", name0: "r", owner1: "x", name1: "y" });
  assert.deepEqual(places, [{ key: "o/r#1", repo: "r0", pr: "p1" }, { key: "o/r#2", repo: "r0", pr: "p2" }, { key: "x/y#3", repo: "r1", pr: "p3" }]);
  assert.ok(!query.includes("PrTalk"), "an unused fragment would make GitHub refuse the query");
  for (const field of ["headRefOid", "statusCheckRollup", "reviewRequests", "autoMergeRequest", "isCrossRepository", "headRef { name }", "workflow { name }"]) assert.ok(query.includes(field), `${field} is missing`);
});

test("the conversation is asked only for the pull requests the watch needs", () => {
  const { query } = prQuery(["o/r#1", "o/r#2"], new Set(["o/r#2"]));
  assert.match(query, /p1: pullRequest\(number: 1\) \{ \.\.\.PrFields \}/);
  assert.match(query, /p2: pullRequest\(number: 2\) \{ \.\.\.PrFields \.\.\.PrTalk \}/);
  assert.match(query, /fragment PrTalk on PullRequest \{ comments\(last: 30\)/);
  assert.deepEqual(askedOf(JSON.stringify(prQuery(["o/r#1", "o/r#2"], new Set(["o/r#2"])))).map((place) => place.talk), [false, true]);
});

test("a long list is cut into batches of ten, and a key that is not a pull request never reaches GitHub", () => {
  const keys = [...Array.from({ length: 23 }, (_, i) => `o/r#${i + 1}`), "not-a-key", 'o/r"){evil}#1', "o/r#1"];
  const chunks = prChunks(keys);
  assert.equal(PR_BATCH_SIZE, 10);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [10, 10, 3]);
  assert.ok(chunks.flat().every((key) => /^o\/r#\d+$/.test(key)));
  assert.deepEqual(prQuery(['o/r"){evil}#1']).places, []);
});

test("one pull request GitHub cannot find does not hide the others in the same call", () => {
  const places = [{ key: "o/r#1", repo: "r0", pr: "p1" }, { key: "o/r#2", repo: "r0", pr: "p2" }, { key: "x/y#3", repo: "r1", pr: "p3" }];
  const out = JSON.stringify({
    data: { r0: { p1: prNode(), p2: null }, r1: null },
    errors: [
      { type: "NOT_FOUND", path: ["r0", "p2"], message: "Could not resolve to a PullRequest with the number of 2." },
      { type: "NOT_FOUND", path: ["r1"], message: "Could not resolve to a Repository with the name 'x/y'." }
    ]
  });
  const read = readPrAnswer({ ok: false, out, error: "gh: Could not resolve to a PullRequest with the number of 2." }, places);
  assert.equal(read.get("o/r#1").raw.state, "OPEN");
  assert.deepEqual(read.get("o/r#2"), { error: "Could not resolve to a PullRequest with the number of 2.", missing: true });
  assert.deepEqual(read.get("x/y#3"), { error: "Could not resolve to a Repository with the name 'x/y'.", missing: true });
});

test("a rate limit on the whole call is told apart from a failure", () => {
  const places = [{ key: "o/r#1", repo: "r0", pr: "p1" }];
  const limited = readPrAnswer({ ok: false, out: JSON.stringify({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] }), error: "gh: API rate limit exceeded for user ID 1." }, places);
  assert.equal(limited.get("o/r#1").rateLimited, true);
  const secondary = readPrAnswer({ ok: false, out: "", error: "HTTP 403: You have exceeded a secondary rate limit" }, places);
  assert.equal(secondary.get("o/r#1").rateLimited, true);
  const down = readPrAnswer({ ok: false, out: "", error: "HTTP 502" }, places);
  assert.deepEqual(down.get("o/r#1"), { error: "HTTP 502" });
  const garbled = readPrAnswer({ ok: true, out: "not json", error: "" }, places);
  assert.match(garbled.get("o/r#1").error, /unreadable/);
});

test("a read keeps the shape gh pr view gave, so the panel and the watch read it as before", () => {
  const raw = rawOfPr(prNode({
    reviewDecision: null,
    headRef: null,
    labels: { nodes: [{ name: "perf", color: "ededed" }] },
    reviewRequests: { nodes: [{ requestedReviewer: { __typename: "User", login: "vini" } }, { requestedReviewer: { __typename: "Team", name: "Core", slug: "core" } }, { requestedReviewer: null }] },
    commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { nodes: [
      { __typename: "CheckRun", name: "tests", status: "IN_PROGRESS", conclusion: null, startedAt: "2026-12-01T19:01:40Z", completedAt: null, detailsUrl: "https://github.com/o/r/actions/runs/1/job/2", checkSuite: { workflowRun: { workflow: { name: "ci" } } } },
      { __typename: "StatusContext", context: "Reviewer", state: "SUCCESS", targetUrl: "https://reviewer", createdAt: "2026-12-01T19:00:00Z" },
      null
    ] } } } }] }
  }));
  assert.equal(raw.reviewDecision, "");
  assert.equal(raw.headRefExists, false);
  assert.deepEqual(raw.labels, [{ name: "perf", color: "ededed" }]);
  assert.deepEqual(raw.reviewRequests, [{ __typename: "User", login: "vini" }, { __typename: "Team", name: "Core", slug: "core" }]);
  assert.deepEqual(raw.statusCheckRollup, [
    { __typename: "CheckRun", name: "tests", workflowName: "ci", status: "IN_PROGRESS", conclusion: "", startedAt: "2026-12-01T19:01:40Z", completedAt: "", detailsUrl: "https://github.com/o/r/actions/runs/1/job/2" },
    { __typename: "StatusContext", context: "Reviewer", state: "SUCCESS", targetUrl: "https://reviewer", startedAt: "2026-12-01T19:00:00Z" }
  ]);
  assert.equal("comments" in raw, false, "a panel read carries no conversation");
  assert.deepEqual(rawOfPr(prNode({ comments: { nodes: [{ body: "hi" }] }, reviews: { nodes: [] } })).comments, [{ body: "hi" }]);
});
