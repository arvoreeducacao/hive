import { prKey } from "./prs.mjs";

export const LABELS_LIMIT = 300;
export const LABEL_FIELDS = "name,color,description";
export const ASSIGNABLE_PAGE = 100;
export const ASSIGNABLE_PAGES_MAX = 10;

const STRICT_KEY = /^\w[\w.-]*\/[\w.-]+#[1-9]\d{0,9}$/;
const NODE_ID = /^[\w+/=-]{1,256}$/;
const RATE_LIMITED = /rate limit|\b429\b|secondary rate|abuse detection/i;
const GH_GAVE_UP = /^Command failed:/;
const GH_ICON = /^[X!✓✗]\s+(?=[A-Z])/;
const GH_PREFIX = /^(?:gh|GraphQL):\s*/;
const GRAPHQL_PATH = /\s\([\w.]+\)$/;
const ERROR_LINE_MAX = 300;
const RATE_LIMIT_LINE = "GitHub is rate limiting this account, try again in a few minutes";
const UNREADABLE_LINE = "GitHub answered something unreadable";
const NO_KEY = { error: "key should be a pull request, as owner/repo#number" };
const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true }).compare;

export const ASSIGNABLE_USERS_QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    assignableUsers(first: ${ASSIGNABLE_PAGE}, after: $after) {
      nodes { login }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

export const REVERT_MUTATION = "mutation($id: ID!) { revertPullRequest(input: { pullRequestId: $id }) { revertPullRequest { number url } } }";

function parsed(text) {
  try {
    return JSON.parse(String(text || ""));
  } catch {
    return null;
  }
}

export function oneLine(text) {
  const line = String(text || "").split("\n").map((one) => one.trim()).find(Boolean) || "";
  if (GH_GAVE_UP.test(line)) return "gh stopped before GitHub answered";
  return line.replace(GH_ICON, "").replace(GH_PREFIX, "").replace(GRAPHQL_PATH, "").replace(/\s+/g, " ").slice(0, ERROR_LINE_MAX);
}

export const unreadable = () => ({ status: 502, error: UNREADABLE_LINE });
const rateLimited = () => ({ status: 429, error: RATE_LIMIT_LINE });
const refusal = (told) => ({ status: 400, error: oneLine(told) || "GitHub refused without saying why" });

export function graphqlAnswerOf(said) {
  const answer = parsed(said?.out);
  const errors = Array.isArray(answer?.errors) ? answer.errors.filter(Boolean) : [];
  const told = errors.length ? String(errors[0].message || "") : String(said?.error || "");
  if (errors.some((one) => one.type === "RATE_LIMITED") || RATE_LIMITED.test(told) || (!said?.ok && RATE_LIMITED.test(String(said?.error || "")))) return rateLimited();
  if (errors.length || !said?.ok) return refusal(told);
  if (!answer?.data || typeof answer.data !== "object") return unreadable();
  return { data: answer.data };
}

export function ranOf(said) {
  if (said?.ok) return {};
  const told = String(said?.error || "");
  return RATE_LIMITED.test(told) ? rateLimited() : refusal(told);
}

export function cliAnswerOf(said) {
  const ran = ranOf(said);
  if (ran.error) return ran;
  const data = parsed(said.out);
  return data && typeof data === "object" ? { data } : unreadable();
}

export function partsOf(key) {
  const [repository, number] = key.split("#");
  const [owner, name] = repository.split("/");
  return { repository, owner, name, number };
}

export function keyAsk(raw) {
  const key = typeof raw === "string" ? prKey(raw) : "";
  return STRICT_KEY.test(key) ? { key } : NO_KEY;
}

export function updateBranchAsk(asked) {
  const { key, error } = keyAsk(asked?.key);
  if (error) return { error };
  if (typeof asked.rebase !== "boolean") return { error: "rebase should be true or false" };
  return { key, rebase: asked.rebase };
}

export function revertAsk(asked) {
  return keyAsk(asked?.key);
}

export function labelsOf(rows) {
  if (!Array.isArray(rows)) return null;
  return rows
    .filter((row) => row && typeof row.name === "string" && row.name)
    .map((row) => ({ name: row.name, color: String(row.color || ""), description: String(row.description || "") }))
    .sort((one, other) => byName(one.name, other.name));
}

export function assignablePageOf(data) {
  const page = data?.repository?.assignableUsers;
  if (!page || !Array.isArray(page.nodes)) return null;
  const logins = page.nodes.filter((node) => node && typeof node.login === "string" && node.login).map((node) => node.login);
  const next = page.pageInfo?.hasNextPage && page.pageInfo.endCursor ? String(page.pageInfo.endCursor) : null;
  return { logins, next };
}

export function authorOf(view) {
  const login = view?.author?.login;
  return typeof login === "string" ? login : "";
}

export function reviewersOf(logins, author = "") {
  const left = author.toLowerCase();
  return [...new Set(logins)]
    .filter((login) => login.toLowerCase() !== left)
    .sort(byName)
    .map((name) => ({ name }));
}

export function pullRequestStateOf(view) {
  const id = view?.id;
  const state = view?.state;
  if (typeof id !== "string" || !NODE_ID.test(id) || typeof state !== "string" || !state) return null;
  return { id, state };
}

export function notMergedRefusal(state) {
  return { status: 400, error: `only a merged pull request can be reverted, and this one is ${state.toLowerCase()}` };
}

export function revertedOf(data, repository) {
  const pull = data?.revertPullRequest?.revertPullRequest;
  if (!Number.isInteger(pull?.number) || pull.number < 1 || typeof pull.url !== "string" || !pull.url) return null;
  return { key: `${repository}#${pull.number}`, url: pull.url };
}
