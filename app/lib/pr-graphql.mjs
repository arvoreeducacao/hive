export const PR_BATCH_SIZE = 10;
export const PR_TALK_LAST = 30;

const PR_KEY_SHAPE = /^([\w.-]+)\/([\w.-]+)#(\d+)$/;
const RATE_LIMITED = /rate limit|\b429\b|secondary rate|abuse detection/i;

const PR_FIELDS = `fragment PrFields on PullRequest { number title url state isDraft author { login } headRefName headRefOid baseRefName additions deletions changedFiles reviewDecision mergeable autoMergeRequest { enabledAt } createdAt updatedAt body isCrossRepository headRef { name } labels(first: 100) { nodes { name color } } reviewRequests(first: 100) { nodes { requestedReviewer { __typename ... on User { login } ... on Bot { login } ... on Mannequin { login } ... on Team { name slug } } } } commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { nodes { __typename ... on CheckRun { name status conclusion startedAt completedAt detailsUrl checkSuite { workflowRun { workflow { name } } } } ... on StatusContext { context state targetUrl createdAt } } } } } } } }`;

const PR_TALK = `fragment PrTalk on PullRequest { comments(last: ${PR_TALK_LAST}) { nodes { author { login } createdAt body } } reviews(last: ${PR_TALK_LAST}) { nodes { author { login } submittedAt body state } } }`;

export const isPrKey = (key) => PR_KEY_SHAPE.test(String(key || ""));

export function prChunks(keys, size = PR_BATCH_SIZE) {
  const sorted = [...new Set(keys)].filter(isPrKey).sort();
  const chunks = [];
  for (let at = 0; at < sorted.length; at += size) chunks.push(sorted.slice(at, at + size));
  return chunks;
}

export function prQuery(keys, talk = new Set()) {
  const repos = new Map();
  for (const key of new Set(keys)) {
    const [, owner, name, number] = String(key).match(PR_KEY_SHAPE) || [];
    if (!owner) continue;
    const repo = `${owner}/${name}`;
    if (!repos.has(repo)) repos.set(repo, { owner, name, numbers: [] });
    repos.get(repo).numbers.push(Number(number));
  }
  const variables = {};
  const declared = [];
  const blocks = [];
  const places = [];
  let talks = false;
  [...repos.entries()].forEach(([repo, { owner, name, numbers }], index) => {
    variables[`owner${index}`] = owner;
    variables[`name${index}`] = name;
    declared.push(`$owner${index}: String!`, `$name${index}: String!`);
    const prs = numbers.map((number) => {
      const key = `${repo}#${number}`;
      const withTalk = talk.has(key);
      talks ||= withTalk;
      places.push({ key, repo: `r${index}`, pr: `p${number}` });
      return `p${number}: pullRequest(number: ${number}) { ...PrFields${withTalk ? " ...PrTalk" : ""} }`;
    });
    blocks.push(`r${index}: repository(owner: $owner${index}, name: $name${index}) { ${prs.join(" ")} }`);
  });
  const query = `query(${declared.join(", ")}) { ${blocks.join(" ")} } ${PR_FIELDS}${talks ? ` ${PR_TALK}` : ""}`;
  return { query, variables, places };
}

function checkOf(node) {
  if (node.__typename === "StatusContext") {
    return { __typename: "StatusContext", context: node.context || "", state: node.state || "", targetUrl: node.targetUrl || "", startedAt: node.createdAt || "" };
  }
  return {
    __typename: node.__typename || "CheckRun",
    name: node.name || "",
    workflowName: node.checkSuite?.workflowRun?.workflow?.name || "",
    status: node.status || "",
    conclusion: node.conclusion || "",
    startedAt: node.startedAt || "",
    completedAt: node.completedAt || "",
    detailsUrl: node.detailsUrl || ""
  };
}

const nodesOf = (connection) => (Array.isArray(connection?.nodes) ? connection.nodes.filter(Boolean) : []);

export function rawOfPr(node) {
  return {
    number: node.number,
    title: node.title || "",
    url: node.url || "",
    state: node.state || "",
    isDraft: !!node.isDraft,
    author: node.author ? { login: node.author.login || "" } : null,
    headRefName: node.headRefName || "",
    headRefOid: node.headRefOid || "",
    headRefExists: !!node.headRef,
    baseRefName: node.baseRefName || "",
    additions: node.additions || 0,
    deletions: node.deletions || 0,
    changedFiles: node.changedFiles || 0,
    reviewDecision: node.reviewDecision || "",
    mergeable: node.mergeable || "",
    autoMergeRequest: node.autoMergeRequest || null,
    statusCheckRollup: nodesOf(node.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts).map(checkOf),
    createdAt: node.createdAt || "",
    updatedAt: node.updatedAt || "",
    body: node.body || "",
    isCrossRepository: !!node.isCrossRepository,
    labels: nodesOf(node.labels).map((label) => ({ name: label.name || "", color: label.color || "" })),
    reviewRequests: nodesOf(node.reviewRequests).map((asked) => asked.requestedReviewer).filter(Boolean),
    ...(node.comments ? { comments: nodesOf(node.comments) } : {}),
    ...(node.reviews ? { reviews: nodesOf(node.reviews) } : {})
  };
}

function parsed(out) {
  try {
    return JSON.parse(out);
  } catch {
    return null;
  }
}

const whyOf = (said, errors) => [...errors.map((one) => one?.message), said.error].filter(Boolean).join("\n") || "gh answered something unreadable";

const errorAt = (errors, place) => errors.find((one) => Array.isArray(one?.path) && one.path[0] === place.repo && (one.path.length === 1 || one.path[1] === place.pr));

export function readPrAnswer(said, places) {
  const answer = parsed(said.out);
  const errors = Array.isArray(answer?.errors) ? answer.errors : [];
  const read = new Map();
  if (!answer?.data) {
    const error = whyOf(said, errors);
    const outcome = errors.some((one) => one?.type === "RATE_LIMITED") || RATE_LIMITED.test(error) ? { rateLimited: true, error } : { error };
    for (const place of places) read.set(place.key, outcome);
    return read;
  }
  for (const place of places) {
    const node = answer.data[place.repo]?.[place.pr];
    if (node) {
      read.set(place.key, { raw: rawOfPr(node) });
      continue;
    }
    const wrong = errorAt(errors, place);
    if (wrong?.type === "RATE_LIMITED") read.set(place.key, { rateLimited: true, error: wrong.message || "GitHub rate limit" });
    else read.set(place.key, { error: wrong?.message || "gh did not return this PR", missing: wrong?.type === "NOT_FOUND" });
  }
  return read;
}
