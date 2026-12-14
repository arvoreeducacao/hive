const PLACE = /(r\d+): repository\(owner: \$(owner\d+), name: \$(name\d+)\)|(p\d+): pullRequest\(number: (\d+)\) \{([^}]*)\}/g;

export const isGraphql = (args) => args[0] === "api" && args[1] === "graphql";

export function askedOf(input) {
  const { query, variables } = JSON.parse(input);
  const places = [];
  let repo = null;
  for (const found of query.matchAll(PLACE)) {
    if (found[1]) repo = { alias: found[1], name: `${variables[found[2]]}/${variables[found[3]]}` };
    else places.push({ key: `${repo.name}#${found[5]}`, repo: repo.alias, pr: found[4], talk: found[6].includes("...PrTalk") });
  }
  return places;
}

export function prNode(over = {}) {
  return {
    number: 1,
    title: "a pull request",
    url: "https://github.com/o/r/pull/1",
    state: "OPEN",
    isDraft: false,
    author: { login: "jonas" },
    headRefName: "branch",
    headRefOid: "",
    headRef: { name: "branch" },
    baseRefName: "main",
    additions: 1,
    deletions: 0,
    changedFiles: 1,
    reviewDecision: null,
    mergeable: "MERGEABLE",
    autoMergeRequest: null,
    createdAt: "",
    updatedAt: new Date(Date.now() - 60000).toISOString(),
    body: "",
    isCrossRepository: false,
    labels: { nodes: [] },
    reviewRequests: { nodes: [] },
    commits: { nodes: [{ commit: { statusCheckRollup: null } }] },
    ...over
  };
}

export function githubAnswer(input, answerOf) {
  const data = {};
  const errors = [];
  for (const place of askedOf(input)) {
    const said = answerOf(place.key, place);
    if (said?.fail) return { ok: false, out: "", error: said.fail };
    if (said?.repoNotFound) {
      data[place.repo] = null;
      if (!errors.some((one) => one.path.length === 1 && one.path[0] === place.repo)) errors.push({ type: "NOT_FOUND", path: [place.repo], message: said.repoNotFound });
      continue;
    }
    data[place.repo] ||= {};
    if (said?.notFound) {
      data[place.repo][place.pr] = null;
      errors.push({ type: "NOT_FOUND", path: [place.repo, place.pr], message: said.notFound });
      continue;
    }
    data[place.repo][place.pr] = { ...said, number: Number(place.key.split("#")[1]) };
  }
  const out = JSON.stringify(errors.length ? { data, errors } : { data });
  return { ok: !errors.length, out, error: errors.map((one) => `gh: ${one.message}`).join("\n") };
}
