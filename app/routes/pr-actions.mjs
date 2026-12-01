import {
  ASSIGNABLE_PAGES_MAX,
  ASSIGNABLE_USERS_QUERY,
  LABELS_LIMIT,
  LABEL_FIELDS,
  REVERT_MUTATION,
  assignablePageOf,
  authorOf,
  cliAnswerOf,
  graphqlAnswerOf,
  keyAsk,
  labelsOf,
  notMergedRefusal,
  partsOf,
  pullRequestStateOf,
  ranOf,
  revertAsk,
  revertedOf,
  reviewersOf,
  unreadable,
  updateBranchAsk
} from "../lib/pr-actions.mjs";

const GH_WAIT = 30000;
const GH_WRITE_WAIT = 60000;

const field = (name, value) => ["-f", `${name}=${value}`];

export function createPrActionsDomain({ gh, forget = () => {} }) {
  async function run(args, timeout = GH_WAIT) {
    try {
      return await gh(args, { timeout });
    } catch (wrong) {
      return { ok: false, out: "", error: String(wrong?.message || wrong) };
    }
  }

  const graphql = async (query, fields, timeout) => graphqlAnswerOf(await run(["api", "graphql", ...field("query", query), ...fields], timeout));
  const readJson = async (args) => cliAnswerOf(await run(args));

  async function labels(key) {
    const { repository } = partsOf(key);
    const read = await readJson(["label", "list", "-R", repository, "--json", LABEL_FIELDS, "--limit", String(LABELS_LIMIT)]);
    if (read.error) return read;
    const list = labelsOf(read.data);
    if (!list) return unreadable();
    return { answer: { labels: list } };
  }

  async function assignableLogins(owner, name) {
    const logins = [];
    let after = "";
    for (let page = 0; page < ASSIGNABLE_PAGES_MAX; page++) {
      const answer = await graphql(ASSIGNABLE_USERS_QUERY, [...field("owner", owner), ...field("name", name), ...(after ? field("after", after) : [])]);
      if (answer.error) return answer;
      const read = assignablePageOf(answer.data);
      if (!read) return unreadable();
      logins.push(...read.logins);
      if (!read.next || read.next === after) break;
      after = read.next;
    }
    return { logins };
  }

  async function reviewers(key) {
    const { repository, owner, name, number } = partsOf(key);
    const [people, view] = await Promise.all([
      assignableLogins(owner, name),
      readJson(["pr", "view", number, "-R", repository, "--json", "author"])
    ]);
    if (people.error) return people;
    return { answer: { reviewers: reviewersOf(people.logins, view.error ? "" : authorOf(view.data)) } };
  }

  async function updateBranch({ key, rebase }) {
    const { repository, number } = partsOf(key);
    const done = ranOf(await run(["pr", "update-branch", number, "-R", repository, ...(rebase ? ["--rebase"] : [])], GH_WRITE_WAIT));
    if (done.error) return done;
    forget(key);
    return { answer: { ok: true } };
  }

  async function revert({ key }) {
    const { repository, number } = partsOf(key);
    const view = await readJson(["pr", "view", number, "-R", repository, "--json", "id,state"]);
    if (view.error) return view;
    const pull = pullRequestStateOf(view.data);
    if (!pull) return unreadable();
    if (pull.state !== "MERGED") return notMergedRefusal(pull.state);
    const answer = await graphql(REVERT_MUTATION, field("id", pull.id), GH_WRITE_WAIT);
    if (answer.error) return answer;
    const reverted = revertedOf(answer.data, repository);
    if (!reverted) return unreadable();
    return { answer: { ok: true, ...reverted } };
  }

  function register(on, bodyOf) {
    const send = (json, done) => (done.error ? json({ error: done.error }, done.status || 400) : json(done.answer));
    const respond = async (json, asked, work) => send(json, asked.error ? asked : await work(asked));

    on("GET", "/api/prs/labels", async (req, res, url, json) => respond(json, keyAsk(url.searchParams.get("key")), ({ key }) => labels(key)));

    on("GET", "/api/prs/reviewers", async (req, res, url, json) => respond(json, keyAsk(url.searchParams.get("key")), ({ key }) => reviewers(key)));

    on("POST", "/api/prs/update-branch", async (req, res, url, json) => respond(json, updateBranchAsk(await bodyOf(req)), updateBranch));

    on("POST", "/api/prs/revert", async (req, res, url, json) => respond(json, revertAsk(await bodyOf(req)), revert));
  }

  return { labels, reviewers, updateBranch, revert, register };
}

export function registerPrActionRoutes(on, context) {
  const domain = createPrActionsDomain(context);
  domain.register(on, context.bodyOf);
  return domain;
}
