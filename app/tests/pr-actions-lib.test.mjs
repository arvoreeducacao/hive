import test from "node:test";
import assert from "node:assert/strict";
import {
  ASSIGNABLE_USERS_QUERY,
  REVERT_MUTATION,
  assignablePageOf,
  authorOf,
  cliAnswerOf,
  graphqlAnswerOf,
  keyAsk,
  labelsOf,
  notMergedRefusal,
  oneLine,
  partsOf,
  pullRequestStateOf,
  ranOf,
  revertAsk,
  revertedOf,
  reviewersOf,
  updateBranchAsk
} from "../lib/pr-actions.mjs";

const KEY = "acme/hive#1477";
const NO_KEY = { error: "key should be a pull request, as owner/repo#number" };
const LIMITED = { status: 429, error: "GitHub is rate limiting this account, try again in a few minutes" };
const UNREADABLE = { status: 502, error: "GitHub answered something unreadable" };

test("a key is an owner/repo#number or a pull request link, and nothing else", () => {
  assert.deepEqual(keyAsk(KEY), { key: KEY });
  assert.deepEqual(keyAsk("https://github.com/acme/hive/pull/1477"), { key: KEY });
  assert.deepEqual(keyAsk("https://github.com/acme/hive/pull/1477/files"), { key: KEY });
  for (const wrong of [null, undefined, "", 1477, "hive#1477", "acme/hive", "a/b#c", "a/b#0", "-R/evil#1", "--repo/x#1","https://github.com/acme;rm/x/pull/1", "https://github.com/a/b?x/pull/1"]) {
    assert.deepEqual(keyAsk(wrong), NO_KEY, String(wrong));
  }
});

test("a key splits into the repository, its owner and name, and the number", () => {
  assert.deepEqual(partsOf(KEY), { repository: "acme/hive", owner: "acme", name: "hive", number: "1477" });
});

test("updating a branch needs a key and a rebase that is true or false", () => {
  assert.deepEqual(updateBranchAsk({ key: KEY, rebase: true }), { key: KEY, rebase: true });
  assert.deepEqual(updateBranchAsk({ key: KEY, rebase: false }), { key: KEY, rebase: false });
  assert.deepEqual(updateBranchAsk({ key: KEY }), { error: "rebase should be true or false" });
  assert.deepEqual(updateBranchAsk({ key: KEY, rebase: "true" }), { error: "rebase should be true or false" });
  assert.deepEqual(updateBranchAsk({ key: KEY, rebase: 1 }), { error: "rebase should be true or false" });
  assert.deepEqual(updateBranchAsk({ rebase: true }), NO_KEY);
  assert.deepEqual(updateBranchAsk(null), NO_KEY);
});

test("reverting needs only a key", () => {
  assert.deepEqual(revertAsk({ key: KEY }), { key: KEY });
  assert.deepEqual(revertAsk({ key: 1477 }), NO_KEY);
  assert.deepEqual(revertAsk(null), NO_KEY);
});

test("the labels keep name, color and description, sorted by name whatever the case", () => {
  const rows = [
    { name: "needs-triage", color: "ededed", description: "" },
    { name: "Bug", color: "d73a4a", description: "Something isn't working" },
    { name: "area 10", color: null },
    { name: "area 9", color: "0075ca", description: null },
    { name: "" },
    null,
    { color: "ffffff" }
  ];
  assert.deepEqual(labelsOf(rows), [
    { name: "area 9", color: "0075ca", description: "" },
    { name: "area 10", color: "", description: "" },
    { name: "Bug", color: "d73a4a", description: "Something isn't working" },
    { name: "needs-triage", color: "ededed", description: "" }
  ]);
  assert.deepEqual(labelsOf([]), []);
  assert.equal(labelsOf({ labels: [] }), null);
  assert.equal(labelsOf(null), null);
});

test("a page of assignable users gives its logins and the next cursor only while GitHub says there is more", () => {
  const page = (nodes, pageInfo) => ({ repository: { assignableUsers: { nodes, pageInfo } } });
  assert.deepEqual(assignablePageOf(page([{ login: "juno" }, null, { login: "" }, { login: 7 }, { login: "marina-souza" }], { hasNextPage: true, endCursor: "Y3Vyc29yOjI=" })), { logins: ["juno", "marina-souza"], next: "Y3Vyc29yOjI=" });
  assert.deepEqual(assignablePageOf(page([], { hasNextPage: false, endCursor: "Y3Vyc29yOjI=" })), { logins: [], next: null });
  assert.deepEqual(assignablePageOf(page([{ login: "juno" }], { hasNextPage: true, endCursor: null })), { logins: ["juno"], next: null });
  assert.deepEqual(assignablePageOf(page([{ login: "juno" }])), { logins: ["juno"], next: null });
  assert.equal(assignablePageOf({ repository: null }), null);
  assert.equal(assignablePageOf({ repository: { assignableUsers: { nodes: null } } }), null);
  assert.equal(assignablePageOf(undefined), null);
});

test("the reviewers are every assignable login once, sorted, without the author", () => {
  assert.deepEqual(reviewersOf(["zeca", "Jonas208", "anabela", "juno", "anabela"], "jonas208"), [{ name: "anabela" }, { name: "juno" }, { name: "zeca" }]);
  assert.deepEqual(reviewersOf(["zeca", "juno"], ""), [{ name: "juno" }, { name: "zeca" }]);
  assert.deepEqual(reviewersOf([]), []);
  assert.equal(authorOf({ author: { login: "Jonas208", is_bot: false } }), "Jonas208");
  assert.equal(authorOf({ author: null }), "");
  assert.equal(authorOf(null), "");
});

test("the state of a pull request is its node id and state, or nothing if either is odd", () => {
  assert.deepEqual(pullRequestStateOf({ id: "PR_kwDOT4XBNc8AAAABSz-lcQ", state: "MERGED" }), { id: "PR_kwDOT4XBNc8AAAABSz-lcQ", state: "MERGED" });
  assert.equal(pullRequestStateOf({ id: "PR x\" }", state: "MERGED" }), null);
  assert.equal(pullRequestStateOf({ id: "PR_1" }), null);
  assert.equal(pullRequestStateOf({ state: "MERGED" }), null);
  assert.equal(pullRequestStateOf(null), null);
  assert.deepEqual(notMergedRefusal("OPEN"), { status: 400, error: "only a merged pull request can be reverted, and this one is open" });
  assert.deepEqual(notMergedRefusal("CLOSED"), { status: 400, error: "only a merged pull request can be reverted, and this one is closed" });
});

test("the revert answer is the new pull request's key and link in the same repository", () => {
  const data = (revertPullRequest) => ({ revertPullRequest: { revertPullRequest } });
  assert.deepEqual(revertedOf(data({ number: 1480, url: "https://github.com/acme/hive/pull/1480" }), "acme/hive"), {
    key: "acme/hive#1480",
    url: "https://github.com/acme/hive/pull/1480"
  });
  assert.equal(revertedOf(data(null), "acme/hive"), null);
  assert.equal(revertedOf(data({ number: "1480", url: "https://github.com/x" }), "acme/hive"), null);
  assert.equal(revertedOf(data({ number: 1480, url: "" }), "acme/hive"), null);
  assert.equal(revertedOf({}, "acme/hive"), null);
});

test("the queries page assignable users at 100 from a cursor and take the revert's node id as a variable", () => {
  assert.match(ASSIGNABLE_USERS_QUERY, /repository\(owner: \$owner, name: \$name\)/);
  assert.match(ASSIGNABLE_USERS_QUERY, /assignableUsers\(first: 100, after: \$after\)/);
  assert.match(ASSIGNABLE_USERS_QUERY, /pageInfo \{ hasNextPage endCursor \}/);
  assert.match(REVERT_MUTATION, /^mutation\(\$id: ID!\) \{ revertPullRequest\(input: \{ pullRequestId: \$id \}\) \{ revertPullRequest \{ number url \} \} \}$/);
});

test("what gh says on failure becomes GitHub's first line, without gh's icon, prefix or GraphQL path", () => {
  assert.equal(oneLine("GraphQL: Could not resolve to a PullRequest with the number of 99999. (repository.pullRequest)"), "Could not resolve to a PullRequest with the number of 99999.");
  assert.equal(oneLine("X Cannot update PR branch due to conflicts"), "Cannot update PR branch due to conflicts");
  assert.equal(oneLine("gh: Could not resolve to a Repository with the name 'a/b'.\nmore"), "Could not resolve to a Repository with the name 'a/b'.");
  assert.equal(oneLine("\n\n  To get started with GitHub CLI, please run:  gh auth login\nAlternatively"), "To get started with GitHub CLI, please run: gh auth login");
  assert.equal(oneLine("Command failed: gh pr update-branch 1477 -R acme/hive"), "gh stopped before GitHub answered");
  assert.equal(oneLine("x".repeat(900)).length, 300);
  assert.equal(oneLine(""), "");
});

test("a command gh ran is fine, refused in one line, or rate limited", () => {
  assert.deepEqual(ranOf({ ok: true, out: "✓ PR branch updated\n", error: "" }), {});
  assert.deepEqual(ranOf({ ok: false, out: "", error: "X Cannot update PR branch due to conflicts" }), { status: 400, error: "Cannot update PR branch due to conflicts" });
  assert.deepEqual(ranOf({ ok: false, out: "", error: "" }), { status: 400, error: "GitHub refused without saying why" });
  assert.deepEqual(ranOf({ ok: false, out: "", error: "GraphQL: API rate limit exceeded for user ID 1." }), LIMITED);
  assert.deepEqual(ranOf({ ok: false, out: "", error: "HTTP 403: You have exceeded a secondary rate limit." }), LIMITED);
  assert.deepEqual(ranOf(undefined), { status: 400, error: "GitHub refused without saying why" });
});

test("a JSON answer from gh is its data, or unreadable when it is not JSON", () => {
  assert.deepEqual(cliAnswerOf({ ok: true, out: "[{\"name\":\"bug\"}]", error: "" }), { data: [{ name: "bug" }] });
  assert.deepEqual(cliAnswerOf({ ok: true, out: "{\"id\":\"PR_1\",\"state\":\"MERGED\"}", error: "" }), { data: { id: "PR_1", state: "MERGED" } });
  assert.deepEqual(cliAnswerOf({ ok: true, out: "<html>Bad gateway</html>", error: "" }), UNREADABLE);
  assert.deepEqual(cliAnswerOf({ ok: true, out: "null", error: "" }), UNREADABLE);
  assert.deepEqual(cliAnswerOf({ ok: false, out: "", error: "GraphQL: Could not resolve to a Repository with the name 'a/b'. (repository)" }), { status: 400, error: "Could not resolve to a Repository with the name 'a/b'." });
});

test("a GraphQL answer is its data, GitHub's first error in one line, or a rate limit", () => {
  const data = { repository: { assignableUsers: { nodes: [] } } };
  assert.deepEqual(graphqlAnswerOf({ ok: true, out: JSON.stringify({ data }), error: "" }), { data });
  assert.deepEqual(
    graphqlAnswerOf({ ok: false, out: JSON.stringify({ data: { repository: null }, errors: [{ type: "NOT_FOUND", message: "Could not resolve to a Repository with the name 'a/nope'." }, { message: "second" }] }), error: "gh: Could not resolve to a Repository with the name 'a/nope'." }),
    { status: 400, error: "Could not resolve to a Repository with the name 'a/nope'." }
  );
  assert.deepEqual(graphqlAnswerOf({ ok: false, out: JSON.stringify({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] }), error: "" }), LIMITED);
  assert.deepEqual(graphqlAnswerOf({ ok: false, out: "", error: "gh: HTTP 429: Too Many Requests" }), LIMITED);
  assert.deepEqual(graphqlAnswerOf({ ok: false, out: JSON.stringify({ errors: [{ message: "Something went wrong" }] }), error: "warning\nAPI rate limit exceeded for user ID 1." }), LIMITED);
  assert.deepEqual(graphqlAnswerOf({ ok: false, out: "", error: "" }), { status: 400, error: "GitHub refused without saying why" });
  assert.deepEqual(graphqlAnswerOf({ ok: true, out: "<html>", error: "" }), UNREADABLE);
  assert.deepEqual(graphqlAnswerOf({ ok: true, out: JSON.stringify({ data: null }), error: "" }), UNREADABLE);
});
