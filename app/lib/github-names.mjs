const SLUG = /^[\w.-]+\/[\w.-]+$/;

const NAMES_WAIT = 15000;

function answered(out) {
  try { return JSON.parse(String(out || ""))?.data || {}; } catch { return {}; }
}

export async function currentNames(gh, repos) {
  const asked = [...new Set(repos.map((repo) => String(repo || "").toLowerCase()))].filter((repo) => SLUG.test(repo));
  if (!asked.length) return new Map();
  const variables = {};
  const declared = [];
  const blocks = asked.map((repo, index) => {
    [variables[`owner${index}`], variables[`name${index}`]] = repo.split("/");
    declared.push(`$owner${index}: String!`, `$name${index}: String!`);
    return `r${index}: repository(owner: $owner${index}, name: $name${index}) { nameWithOwner }`;
  });
  const query = `query(${declared.join(", ")}) { ${blocks.join(" ")} }`;
  const said = await gh(["api", "graphql", "--input", "-"], { timeout: NAMES_WAIT, input: JSON.stringify({ query, variables }) });
  const data = answered(said?.out);
  const names = new Map();
  asked.forEach((repo, index) => {
    const now = data[`r${index}`]?.nameWithOwner;
    if (now) names.set(repo, String(now).toLowerCase());
  });
  return names;
}
