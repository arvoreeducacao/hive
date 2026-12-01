import { prKey } from "./prs.mjs";
import { THREADS_PAGE, THREAD_COMMENTS } from "./pr-tools.mjs";

export const REACTIONS = ["THUMBS_UP", "THUMBS_DOWN", "LAUGH", "HOORAY", "CONFUSED", "HEART", "ROCKET", "EYES"];
export const VIEWED_STATES = ["VIEWED", "UNVIEWED", "DISMISSED"];
export const REVIEW_BODY_MAX = 65536;
export const FILE_PATH_MAX = 4096;
export const FILES_PAGE = 100;

const SIDES = ["LEFT", "RIGHT"];
const NULL_CHARACTER = "\u0000";
const NODE_ID = /^[\w+/=-]{1,256}$/;
const RATE_LIMITED = /rate limit|\b429\b|secondary rate|abuse detection/i;
const GH_GAVE_UP = /^Command failed:/;
const ERROR_LINE_MAX = 300;
const RATE_LIMIT_LINE = "GitHub is rate limiting this account, try again in a few minutes";
const UNREADABLE_LINE = "GitHub answered something unreadable";

const REACTION_FIELDS = "reactionGroups { content viewerHasReacted reactors { totalCount } }";
const COMMENT_FIELDS = `id author { login } body createdAt ${REACTION_FIELDS}`;

export const REVIEW_THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: ${THREADS_PAGE}, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id path line startLine originalLine originalStartLine diffSide isResolved isOutdated
          comments(first: ${THREAD_COMMENTS}) { pageInfo { hasNextPage } nodes { ${COMMENT_FIELDS} } }
        }
      }
    }
  }
}`;

export const VIEWED_FILES_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      id
      files(first: ${FILES_PAGE}, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { path viewerViewedState }
      }
    }
  }
}`;

export const PULL_REQUEST_ID_QUERY = "query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { id } } }";
export const MARK_VIEWED_MUTATION = "mutation($pullRequest: ID!, $path: String!) { markFileAsViewed(input: { pullRequestId: $pullRequest, path: $path }) { pullRequest { id } } }";
export const UNMARK_VIEWED_MUTATION = "mutation($pullRequest: ID!, $path: String!) { unmarkFileAsViewed(input: { pullRequestId: $pullRequest, path: $path }) { pullRequest { id } } }";
export const ADD_REACTION_MUTATION = `mutation($subject: ID!, $content: ReactionContent!) { addReaction(input: { subjectId: $subject, content: $content }) { subject { ${REACTION_FIELDS} } } }`;
export const REMOVE_REACTION_MUTATION = `mutation($subject: ID!, $content: ReactionContent!) { removeReaction(input: { subjectId: $subject, content: $content }) { subject { ${REACTION_FIELDS} } } }`;

const wholeOrNull = (value) => (Number.isInteger(value) ? value : null);

function parsed(text) {
  try {
    return JSON.parse(String(text || ""));
  } catch {
    return null;
  }
}

function oneLine(text) {
  const line = String(text || "").split("\n").map((one) => one.trim()).find(Boolean) || "";
  if (GH_GAVE_UP.test(line)) return "gh stopped before GitHub answered";
  return line.replace(/\s+/g, " ").slice(0, ERROR_LINE_MAX);
}

export function githubAnswerOf(said) {
  const answer = parsed(said?.out);
  const errors = Array.isArray(answer?.errors) ? answer.errors.filter(Boolean) : [];
  const told = errors.length ? String(errors[0].message || "") : String(said?.error || "");
  const limited = errors.some((one) => one.type === "RATE_LIMITED") || RATE_LIMITED.test(told) || (!said?.ok && RATE_LIMITED.test(String(said?.error || "")));
  if (limited) return { status: 429, error: RATE_LIMIT_LINE };
  if (errors.length || !said?.ok) return { status: 400, error: oneLine(told) || "GitHub refused without saying why" };
  if (!answer?.data || typeof answer.data !== "object") return { status: 502, error: UNREADABLE_LINE };
  return { data: answer.data };
}

export const unreadable = () => ({ status: 502, error: UNREADABLE_LINE });

export function reactionsOf(groups) {
  return (Array.isArray(groups) ? groups : [])
    .filter((group) => group && REACTIONS.includes(group.content) && Number(group.reactors?.totalCount) > 0)
    .map((group) => ({ content: group.content, count: Number(group.reactors.totalCount), mine: !!group.viewerHasReacted }));
}

export function commentOf(raw) {
  return {
    id: String(raw?.id || ""),
    author: raw?.author?.login ?? null,
    body: String(raw?.body || ""),
    createdAt: String(raw?.createdAt || ""),
    reactions: reactionsOf(raw?.reactionGroups)
  };
}

export function threadOf(raw) {
  return {
    id: String(raw?.id || ""),
    path: String(raw?.path || ""),
    line: wholeOrNull(raw?.line),
    startLine: wholeOrNull(raw?.startLine),
    originalLine: wholeOrNull(raw?.originalLine),
    originalStartLine: wholeOrNull(raw?.originalStartLine),
    side: SIDES.includes(raw?.diffSide) ? raw.diffSide : null,
    isResolved: !!raw?.isResolved,
    isOutdated: !!raw?.isOutdated,
    comments: (raw?.comments?.nodes || []).filter(Boolean).map(commentOf),
    moreComments: !!raw?.comments?.pageInfo?.hasNextPage
  };
}

function nextOf(pageInfo) {
  return pageInfo?.hasNextPage && pageInfo.endCursor ? String(pageInfo.endCursor) : null;
}

export function threadsPageOf(data) {
  const page = data?.repository?.pullRequest?.reviewThreads;
  if (!page || !Array.isArray(page.nodes)) return null;
  return { threads: page.nodes.filter(Boolean).map(threadOf), next: nextOf(page.pageInfo) };
}

export function viewedPageOf(data) {
  const pullRequest = data?.repository?.pullRequest;
  const page = pullRequest?.files;
  if (!pullRequest?.id || !page || !Array.isArray(page.nodes)) return null;
  const files = page.nodes
    .filter((file) => file && typeof file.path === "string" && VIEWED_STATES.includes(file.viewerViewedState))
    .map((file) => [file.path, file.viewerViewedState]);
  return { pullRequestId: String(pullRequest.id), files, next: nextOf(page.pageInfo) };
}

export function pullRequestIdOf(data) {
  const id = data?.repository?.pullRequest?.id;
  return id ? String(id) : "";
}

export function newCommentIdOf(data) {
  const id = data?.addPullRequestReviewThreadReply?.comment?.id;
  return id ? String(id) : "";
}

export function resolvedOf(data) {
  const thread = (data?.resolveReviewThread || data?.unresolveReviewThread)?.thread;
  return typeof thread?.isResolved === "boolean" ? thread.isResolved : null;
}

export function reactedOf(data) {
  const subject = (data?.addReaction || data?.removeReaction)?.subject;
  return subject ? reactionsOf(subject.reactionGroups) : null;
}

export function viewedSetOf(data) {
  return !!(data?.markFileAsViewed || data?.unmarkFileAsViewed);
}

const nodeIdOf = (value) => (typeof value === "string" && NODE_ID.test(value) ? value : "");
const keyFrom = (asked) => (typeof asked?.key === "string" ? prKey(asked.key) : "");
const NO_KEY = { error: "key should be a pull request, as owner/repo#number" };

export function keyAsk(raw) {
  const key = typeof raw === "string" ? prKey(raw) : "";
  return key ? { key } : NO_KEY;
}

export function replyAsk(asked) {
  const key = keyFrom(asked);
  if (!key) return NO_KEY;
  const thread = nodeIdOf(asked.thread);
  if (!thread) return { error: "thread should be the id of a review thread" };
  if (typeof asked.body !== "string" || !asked.body.trim()) return { error: "body should not be empty" };
  if (asked.body.length > REVIEW_BODY_MAX) return { error: `body should be at most ${REVIEW_BODY_MAX} characters` };
  if (asked.body.includes(NULL_CHARACTER)) return { error: "body should not hold a null character" };
  return { key, thread, body: asked.body };
}

export function resolveAsk(asked) {
  const key = keyFrom(asked);
  if (!key) return NO_KEY;
  const thread = nodeIdOf(asked.thread);
  if (!thread) return { error: "thread should be the id of a review thread" };
  if (typeof asked.resolved !== "boolean") return { error: "resolved should be true or false" };
  return { key, thread, resolved: asked.resolved };
}

export function reactionAsk(asked) {
  const key = keyFrom(asked);
  if (!key) return NO_KEY;
  const subject = nodeIdOf(asked.subject);
  if (!subject) return { error: "subject should be the id of a comment" };
  if (!REACTIONS.includes(asked.content)) return { error: `content should be one of ${REACTIONS.join(", ")}` };
  if (typeof asked.on !== "boolean") return { error: "on should be true or false" };
  return { key, subject, content: asked.content, on: asked.on };
}

export function viewedAsk(asked) {
  const key = keyFrom(asked);
  if (!key) return NO_KEY;
  if (typeof asked.path !== "string" || !asked.path.trim() || asked.path.length > FILE_PATH_MAX || asked.path.includes(NULL_CHARACTER)) return { error: "path should be the path of a file in the pull request" };
  if (typeof asked.viewed !== "boolean") return { error: "viewed should be true or false" };
  return { key, path: asked.path, viewed: asked.viewed };
}
