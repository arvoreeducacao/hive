import test from "node:test";
import assert from "node:assert/strict";
import { ASSIGNABLE_PAGES_MAX, ASSIGNABLE_USERS_QUERY, REVERT_MUTATION } from "../lib/pr-actions.mjs";
import { createPrActionsDomain } from "../routes/pr-actions.mjs";

const KEY = "acme/hive#1477";
const REPO = "acme/hive";
const PR_ID = "PR_kwDOT4XBNc8AAAABSz-lcQ";
const LIMITED = { said: { error: "GitHub is rate limiting this account, try again in a few minutes" }, code: 429 };
const UNREADABLE = { said: { error: "GitHub answered something unreadable" }, code: 502 };
const WRONG_KEY = { said: { error: "key should be a pull request, as owner/repo#number" }, code: 400 };
const LABEL_ARGS = ["label", "list", "-R", REPO, "--json", "name,color,description", "--limit", "300"];
const AUTHOR_ARGS = ["pr", "view", "1477", "-R", REPO, "--json", "author"];
const STATE_ARGS = ["pr", "view", "1477", "-R", REPO, "--json", "id,state"];
const OWNER_ARGS = ["-f", "owner=acme", "-f", "name=hive"];

const printed = (value) => ({ ok: true, out: `${JSON.stringify(value)}\n`, error: "" });
const answered = (data) => ({ ok: true, out: JSON.stringify({ data }), error: "" });
const failed = (error) => ({ ok: false, out: "", error });
const graphqlRefused = (message) => ({ ok: false, out: JSON.stringify({ data: null, errors: [{ message }] }), error: `gh: ${message}` });
const graphqlLimited = () => ({ ok: false, out: JSON.stringify({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user ID 1." }] }), error: "gh: API rate limit exceeded for user ID 1." });
const graphql = (query, ...fields) => ["api", "graphql", "-f", `query=${query}`, ...fields];
const people = (logins, endCursor = null) => answered({ repository: { assignableUsers: { nodes: logins.map((login) => ({ login })), pageInfo: { hasNextPage: !!endCursor, endCursor } } } });

function harness(answer = () => { throw new Error("the fake gh has no answer left"); }) {
  const calls = [];
  const forgotten = [];
  const domain = createPrActionsDomain({
    gh: async (args, options) => {
      calls.push({ args, options });
      return answer(args, calls.length);
    },
    forget: (key) => forgotten.push(key)
  });
  const handlers = new Map();
  let asked = null;
  domain.register((method, path, handler) => handlers.set(`${method} ${path}`, handler), async () => asked);
  const call = async (method, path, body) => {
    asked = body;
    const url = new URL(`http://localhost${path}`);
    let reply = null;
    await handlers.get(`${method} ${url.pathname}`)({}, {}, url, (said, code = 200) => { reply = { said, code }; });
    return reply;
  };
  return { call, calls, forgotten, routes: [...handlers.keys()] };
}

function queued(...answers) {
  const queue = [...answers];
  return () => {
    if (!queue.length) throw new Error("the fake gh has no answer left");
    return queue.shift();
  };
}

function byCommand(table) {
  return (args) => {
    const kind = args[0] === "api" ? "graphql" : `${args[0]} ${args[1]}`;
    const answer = table[kind];
    if (!answer) throw new Error(`the fake gh has no answer for ${kind}`);
    return typeof answer === "function" ? answer(args) : answer;
  };
}

const atKey = (path, key = KEY) => `${path}?key=${encodeURIComponent(key)}`;

test("the PR action routes are the four the PR tab calls", () => {
  assert.deepEqual(harness().routes, [
    "GET /api/prs/labels",
    "GET /api/prs/reviewers",
    "POST /api/prs/update-branch",
    "POST /api/prs/revert"
  ]);
});

test("the labels of the repository come sorted by name with color and description", async () => {
  const { call, calls } = harness(queued(printed([
    { color: "ededed", description: "", name: "needs-triage" },
    { color: "d73a4a", description: "Something isn't working", name: "bug" },
    { color: "0075ca", description: "Improvements or additions to documentation", name: "Documentation" }
  ])));
  assert.deepEqual(await call("GET", atKey("/api/prs/labels", "https://github.com/acme/hive/pull/1477")), {
    code: 200,
    said: {
      labels: [
        { name: "bug", color: "d73a4a", description: "Something isn't working" },
        { name: "Documentation", color: "0075ca", description: "Improvements or additions to documentation" },
        { name: "needs-triage", color: "ededed", description: "" }
      ]
    }
  });
  assert.deepEqual(calls.map((one) => one.args), [LABEL_ARGS]);
  assert.equal(calls[0].options.timeout, 30000);
});

test("the labels say what GitHub said when the repository is gone, and 502 when gh prints garbage", async () => {
  const { call } = harness(queued(
    failed("GraphQL: Could not resolve to a Repository with the name 'acme/hive'. (repository)"),
    { ok: true, out: "<html>Bad gateway</html>", error: "" },
    printed({ labels: [] })
  ));
  assert.deepEqual(await call("GET", atKey("/api/prs/labels")), { said: { error: "Could not resolve to a Repository with the name 'acme/hive'." }, code: 400 });
  assert.deepEqual(await call("GET", atKey("/api/prs/labels")), UNREADABLE);
  assert.deepEqual(await call("GET", atKey("/api/prs/labels")), UNREADABLE);
});

test("the reviewers are every assignable person across pages, sorted, without the author", async () => {
  const { call, calls } = harness(byCommand({
    graphql: (args) => {
      const after = args.find((one) => one.startsWith("after="));
      if (!after) return people(["zeca", "Jonas208", "anabela"], "Y3Vyc29yOjM=");
      if (after === "after=Y3Vyc29yOjM=") return people(["juno", "marina-souza"], "Y3Vyc29yOjU=");
      return people(["bruno"]);
    },
    "pr view": printed({ author: { id: "MDQ6VXNlcjE=", is_bot: false, login: "Jonas208", name: "Jonas Reis" } })
  }));
  assert.deepEqual(await call("GET", atKey("/api/prs/reviewers")), {
    code: 200,
    said: { reviewers: [{ name: "anabela" }, { name: "bruno" }, { name: "juno" }, { name: "marina-souza" }, { name: "zeca" }] }
  });
  const pages = calls.filter((one) => one.args[0] === "api").map((one) => one.args);
  assert.deepEqual(pages, [
    graphql(ASSIGNABLE_USERS_QUERY, ...OWNER_ARGS),
    graphql(ASSIGNABLE_USERS_QUERY, ...OWNER_ARGS, "-f", "after=Y3Vyc29yOjM="),
    graphql(ASSIGNABLE_USERS_QUERY, ...OWNER_ARGS, "-f", "after=Y3Vyc29yOjU=")
  ]);
  assert.deepEqual(calls.filter((one) => one.args[0] === "pr").map((one) => one.args), [AUTHOR_ARGS]);
});

test("the reviewers stop at the page cap and when GitHub repeats a cursor", async () => {
  let page = 0;
  const endless = harness(byCommand({
    graphql: () => people([`person-${String(++page).padStart(2, "0")}`], `cursor-${page}`),
    "pr view": printed({ author: { login: "someone-else" } })
  }));
  const answer = await endless.call("GET", atKey("/api/prs/reviewers"));
  assert.equal(answer.said.reviewers.length, ASSIGNABLE_PAGES_MAX);
  assert.equal(endless.calls.filter((one) => one.args[0] === "api").length, ASSIGNABLE_PAGES_MAX);

  const stuck = harness(byCommand({
    graphql: () => people(["juno"], "same"),
    "pr view": printed({ author: { login: "someone-else" } })
  }));
  assert.deepEqual(await stuck.call("GET", atKey("/api/prs/reviewers")), { said: { reviewers: [{ name: "juno" }] }, code: 200 });
  assert.equal(stuck.calls.filter((one) => one.args[0] === "api").length, 2);
});

test("the reviewers still come, author included, when the author lookup fails", async () => {
  const { call } = harness(byCommand({
    graphql: people(["Jonas208", "juno"]),
    "pr view": failed("GraphQL: Could not resolve to a PullRequest with the number of 1477. (repository.pullRequest)")
  }));
  assert.deepEqual(await call("GET", atKey("/api/prs/reviewers")), { said: { reviewers: [{ name: "Jonas208" }, { name: "juno" }] }, code: 200 });
});

test("the reviewers say what GitHub said when it refuses, and 502 on a page without users", async () => {
  const gone = harness(byCommand({
    graphql: graphqlRefused("Could not resolve to a Repository with the name 'acme/hive'."),
    "pr view": printed({ author: { login: "Jonas208" } })
  }));
  assert.deepEqual(await gone.call("GET", atKey("/api/prs/reviewers")), { said: { error: "Could not resolve to a Repository with the name 'acme/hive'." }, code: 400 });

  const odd = harness(byCommand({ graphql: answered({ repository: null }), "pr view": printed({ author: { login: "Jonas208" } }) }));
  assert.deepEqual(await odd.call("GET", atKey("/api/prs/reviewers")), UNREADABLE);
});

test("updating a branch merges the base in by default and rebases only when asked", async () => {
  const { call, calls, forgotten } = harness(queued(
    { ok: true, out: "✓ PR branch updated\n", error: "" },
    { ok: true, out: "✓ PR branch already up-to-date\n", error: "" }
  ));
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: KEY, rebase: false }), { said: { ok: true }, code: 200 });
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: "https://github.com/acme/hive/pull/1477", rebase: true }), { said: { ok: true }, code: 200 });
  assert.deepEqual(calls.map((one) => one.args), [
    ["pr", "update-branch", "1477", "-R", REPO],
    ["pr", "update-branch", "1477", "-R", REPO, "--rebase"]
  ]);
  assert.equal(calls[0].options.timeout, 60000);
  assert.deepEqual(forgotten, [KEY, KEY]);
});

test("updating a branch needs a key and a rebase that is true or false, and never reaches gh without them", async () => {
  const { call, calls, forgotten } = harness();
  const wrongRebase = { said: { error: "rebase should be true or false" }, code: 400 };
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: KEY }), wrongRebase);
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: KEY, rebase: "true" }), wrongRebase);
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: KEY, rebase: 1 }), wrongRebase);
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: "hive#1477", rebase: true }), WRONG_KEY);
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: "acme/hive#1477 --admin", rebase: true }), WRONG_KEY);
  assert.deepEqual(await call("POST", "/api/prs/update-branch", null), WRONG_KEY);
  assert.equal(calls.length, 0);
  assert.deepEqual(forgotten, []);
});

test("an update GitHub refuses says so in one line and leaves the cache alone", async () => {
  const { call, forgotten } = harness(queued(
    failed("X Cannot update PR branch due to conflicts"),
    failed("GraphQL: Could not resolve to a PullRequest with the number of 1477. (repository.pullRequest)"),
    failed("Command failed: gh pr update-branch 1477 -R acme/hive")
  ));
  const ask = () => call("POST", "/api/prs/update-branch", { key: KEY, rebase: true });
  assert.deepEqual(await ask(), { said: { error: "Cannot update PR branch due to conflicts" }, code: 400 });
  assert.deepEqual(await ask(), { said: { error: "Could not resolve to a PullRequest with the number of 1477." }, code: 400 });
  assert.deepEqual(await ask(), { said: { error: "gh stopped before GitHub answered" }, code: 400 });
  assert.deepEqual(forgotten, []);
});

test("reverting a merged pull request reads its node id, then opens the revert", async () => {
  const { call, calls, forgotten } = harness(queued(
    printed({ id: PR_ID, state: "MERGED" }),
    answered({ revertPullRequest: { revertPullRequest: { number: 1480, url: "https://github.com/acme/hive/pull/1480" } } })
  ));
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: KEY }), {
    code: 200,
    said: { ok: true, key: "acme/hive#1480", url: "https://github.com/acme/hive/pull/1480" }
  });
  assert.deepEqual(calls.map((one) => one.args), [STATE_ARGS, graphql(REVERT_MUTATION, "-f", `id=${PR_ID}`)]);
  assert.equal(calls[1].options.timeout, 60000);
  assert.ok(!calls[1].args[3].includes(PR_ID), "the node id never goes inside the mutation");
  assert.deepEqual(forgotten, []);
});

test("reverting refuses in one line a pull request that is not merged, before any write", async () => {
  const { call, calls } = harness(queued(printed({ id: PR_ID, state: "OPEN" }), printed({ id: PR_ID, state: "CLOSED" })));
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: KEY }), { said: { error: "only a merged pull request can be reverted, and this one is open" }, code: 400 });
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: KEY }), { said: { error: "only a merged pull request can be reverted, and this one is closed" }, code: 400 });
  assert.deepEqual(calls.map((one) => one.args), [STATE_ARGS, STATE_ARGS]);
});

test("reverting needs a key and never reaches gh without one", async () => {
  const { call, calls } = harness();
  assert.deepEqual(await call("POST", "/api/prs/revert", {}), WRONG_KEY);
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: 1477 }), WRONG_KEY);
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: "https://github.com/acme;rm/x/pull/1" }), WRONG_KEY);
  assert.equal(calls.length, 0);
});

test("a revert GitHub refuses says what GitHub said, and an odd answer is unreadable", async () => {
  const { call } = harness(queued(
    failed("GraphQL: Could not resolve to a PullRequest with the number of 1477. (repository.pullRequest)"),
    printed({ id: PR_ID, state: "MERGED" }),
    graphqlRefused("Resource not accessible by integration"),
    printed({ id: "PR x\" }", state: "MERGED" }),
    printed({ id: PR_ID, state: "MERGED" }),
    answered({ revertPullRequest: { revertPullRequest: null } })
  ));
  const ask = () => call("POST", "/api/prs/revert", { key: KEY });
  assert.deepEqual(await ask(), { said: { error: "Could not resolve to a PullRequest with the number of 1477." }, code: 400 });
  assert.deepEqual(await ask(), { said: { error: "Resource not accessible by integration" }, code: 400 });
  assert.deepEqual(await ask(), UNREADABLE);
  assert.deepEqual(await ask(), UNREADABLE);
});

test("a missing or malformed key on the reads never reaches gh", async () => {
  const { call, calls } = harness();
  assert.deepEqual(await call("GET", "/api/prs/labels"), WRONG_KEY);
  assert.deepEqual(await call("GET", atKey("/api/prs/labels", "hive#1477")), WRONG_KEY);
  assert.deepEqual(await call("GET", "/api/prs/labels?key=acme/hive#1477"), WRONG_KEY, "an unencoded # is a fragment, so the number never arrives");
  assert.deepEqual(await call("GET", atKey("/api/prs/reviewers", "")), WRONG_KEY);
  assert.deepEqual(await call("GET", atKey("/api/prs/reviewers", "--repo/evil#1")), WRONG_KEY);
  assert.deepEqual(await call("GET", atKey("/api/prs/reviewers", "a/b#x")), WRONG_KEY);
  assert.equal(calls.length, 0);
});

test("a rate limit answers 429 on every route, even halfway through the pages", async () => {
  const { call } = harness(queued(
    failed("GraphQL: API rate limit exceeded for user ID 1."),
    failed("gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)"),
    failed("HTTP 429: Too Many Requests")
  ));
  assert.deepEqual(await call("GET", atKey("/api/prs/labels")), LIMITED);
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: KEY, rebase: false }), LIMITED);
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: KEY }), LIMITED);

  const merged = harness(queued(printed({ id: PR_ID, state: "MERGED" }), graphqlLimited()));
  assert.deepEqual(await merged.call("POST", "/api/prs/revert", { key: KEY }), LIMITED);

  const paging = harness(byCommand({
    graphql: (args) => (args.some((one) => one.startsWith("after=")) ? graphqlLimited() : people(["juno"], "Y3Vyc29yOjE=")),
    "pr view": printed({ author: { login: "Jonas208" } })
  }));
  assert.deepEqual(await paging.call("GET", atKey("/api/prs/reviewers")), LIMITED);
});

test("gh that throws never leaves a route without an answer", async () => {
  const { call } = harness(() => { throw new Error("spawn gh ENOENT"); });
  assert.deepEqual(await call("GET", atKey("/api/prs/labels")), { said: { error: "spawn gh ENOENT" }, code: 400 });
  assert.deepEqual(await call("GET", atKey("/api/prs/reviewers")), { said: { error: "spawn gh ENOENT" }, code: 400 });
  assert.deepEqual(await call("POST", "/api/prs/update-branch", { key: KEY, rebase: true }), { said: { error: "spawn gh ENOENT" }, code: 400 });
  assert.deepEqual(await call("POST", "/api/prs/revert", { key: KEY }), { said: { error: "spawn gh ENOENT" }, code: 400 });
});
