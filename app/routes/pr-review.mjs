import { REPLY_MUTATION, RESOLVE_MUTATION, UNRESOLVE_MUTATION } from "../lib/pr-tools.mjs";
import {
  ADD_REACTION_MUTATION,
  MARK_VIEWED_MUTATION,
  PULL_REQUEST_ID_QUERY,
  REMOVE_REACTION_MUTATION,
  REVIEW_THREADS_QUERY,
  UNMARK_VIEWED_MUTATION,
  VIEWED_FILES_QUERY,
  githubAnswerOf,
  keyAsk,
  newCommentIdOf,
  pullRequestIdOf,
  reactedOf,
  reactionAsk,
  replyAsk,
  resolveAsk,
  resolvedOf,
  threadsPageOf,
  unreadable,
  viewedAsk,
  viewedPageOf,
  viewedSetOf
} from "../lib/pr-review.mjs";

const GH_WAIT = 30000;
const PAGES_MAX = 30;
const PULL_REQUEST_IDS_KEPT = 256;

const field = (name, value) => ["-f", `${name}=${value}`];

function pullRequestFields(key) {
  const [repository, number] = key.split("#");
  const [owner, name] = repository.split("/");
  return [...field("owner", owner), ...field("name", name), "-F", `number=${number}`];
}

export function createPrReviewDomain({ gh, me = async () => "", forget = () => {}, now = Date.now }) {
  const pullRequestIds = new Map();

  async function ask(query, fields) {
    let said;
    try {
      said = await gh(["api", "graphql", ...field("query", query), ...fields], { timeout: GH_WAIT });
    } catch (wrong) {
      said = { ok: false, out: "", error: String(wrong?.message || wrong) };
    }
    return githubAnswerOf(said);
  }

  async function login() {
    try {
      return String((await me()) || "");
    } catch {
      return "";
    }
  }

  function keepPullRequestId(key, id) {
    if (!id || pullRequestIds.get(key) === id) return;
    if (pullRequestIds.size >= PULL_REQUEST_IDS_KEPT) pullRequestIds.delete(pullRequestIds.keys().next().value);
    pullRequestIds.set(key, id);
  }

  async function pagesOf(query, key, pageOf) {
    const pages = [];
    let after = "";
    while (pages.length < PAGES_MAX) {
      const answer = await ask(query, [...pullRequestFields(key), ...(after ? field("after", after) : [])]);
      if (answer.error) return answer;
      const page = pageOf(answer.data);
      if (!page) return unreadable();
      pages.push(page);
      if (!page.next || page.next === after) break;
      after = page.next;
    }
    return { pages };
  }

  async function threads(key) {
    const [viewer, read] = await Promise.all([login(), pagesOf(REVIEW_THREADS_QUERY, key, threadsPageOf)]);
    if (read.error) return read;
    return { answer: { me: viewer, threads: read.pages.flatMap((page) => page.threads) } };
  }

  async function reply({ key, thread, body }) {
    const answer = await ask(REPLY_MUTATION, [...field("thread", thread), ...field("body", body)]);
    if (answer.error) return answer;
    const id = newCommentIdOf(answer.data);
    if (!id) return unreadable();
    forget(key);
    const comment = { id, author: (await login()) || null, body, createdAt: new Date(now()).toISOString(), reactions: [] };
    return { answer: { ok: true, comment } };
  }

  async function resolve({ key, thread, resolved }) {
    const answer = await ask(resolved ? RESOLVE_MUTATION : UNRESOLVE_MUTATION, field("thread", thread));
    if (answer.error) return answer;
    const isResolved = resolvedOf(answer.data);
    if (isResolved === null) return unreadable();
    forget(key);
    return { answer: { ok: true, isResolved } };
  }

  async function react({ subject, content, on: adding }) {
    const answer = await ask(adding ? ADD_REACTION_MUTATION : REMOVE_REACTION_MUTATION, [...field("subject", subject), ...field("content", content)]);
    if (answer.error) return answer;
    const reactions = reactedOf(answer.data);
    if (!reactions) return unreadable();
    return { answer: { ok: true, reactions } };
  }

  async function viewedFiles(key) {
    const read = await pagesOf(VIEWED_FILES_QUERY, key, viewedPageOf);
    if (read.error) return read;
    keepPullRequestId(key, read.pages[0].pullRequestId);
    return { answer: { files: Object.fromEntries(read.pages.flatMap((page) => page.files)) } };
  }

  async function pullRequestIdFor(key) {
    const kept = pullRequestIds.get(key);
    if (kept) return { id: kept };
    const answer = await ask(PULL_REQUEST_ID_QUERY, pullRequestFields(key));
    if (answer.error) return answer;
    const id = pullRequestIdOf(answer.data);
    if (!id) return unreadable();
    keepPullRequestId(key, id);
    return { id };
  }

  async function setViewed({ key, path, viewed }) {
    const pullRequest = await pullRequestIdFor(key);
    if (pullRequest.error) return pullRequest;
    const answer = await ask(viewed ? MARK_VIEWED_MUTATION : UNMARK_VIEWED_MUTATION, [...field("pullRequest", pullRequest.id), ...field("path", path)]);
    if (answer.error) return answer;
    if (!viewedSetOf(answer.data)) return unreadable();
    return { answer: { ok: true, state: viewed ? "VIEWED" : "UNVIEWED" } };
  }

  function register(on, bodyOf) {
    const send = (json, done) => (done.error ? json({ error: done.error }, done.status || 400) : json(done.answer));
    const run = async (json, asked, work) => send(json, asked.error ? asked : await work(asked));

    on("GET", "/api/prs/review-threads", async (req, res, url, json) => run(json, keyAsk(url.searchParams.get("key")), ({ key }) => threads(key)));

    on("POST", "/api/prs/review-threads/reply", async (req, res, url, json) => run(json, replyAsk(await bodyOf(req)), reply));

    on("POST", "/api/prs/review-threads/resolve", async (req, res, url, json) => run(json, resolveAsk(await bodyOf(req)), resolve));

    on("POST", "/api/prs/reactions", async (req, res, url, json) => run(json, reactionAsk(await bodyOf(req)), react));

    on("GET", "/api/prs/viewed", async (req, res, url, json) => run(json, keyAsk(url.searchParams.get("key")), ({ key }) => viewedFiles(key)));

    on("POST", "/api/prs/viewed", async (req, res, url, json) => run(json, viewedAsk(await bodyOf(req)), setViewed));
  }

  return { threads, reply, resolve, react, viewedFiles, setViewed, register };
}

export function registerPrReviewRoutes(on, context) {
  const domain = createPrReviewDomain(context);
  domain.register(on, context.bodyOf);
  return domain;
}
