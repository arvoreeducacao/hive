export const REVIEW_COMMENTS_MAX = 100;
export const REVIEW_COMMENT_BODY_MAX = 65536;

const SIDES = new Set(["LEFT", "RIGHT"]);

const wholeAtLeast = (value, low) => Number.isInteger(value) && value >= low;

function oneComment(raw, at) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: `review comment ${at + 1} is not an object` };
  const path = typeof raw.path === "string" ? raw.path : "";
  if (!path || path.length > 4096 || path.includes("\u0000")) return { error: `review comment ${at + 1} has no usable file path` };
  if (!wholeAtLeast(raw.line, 1)) return { error: `review comment ${at + 1} has no line` };
  const side = raw.side === undefined ? "RIGHT" : raw.side;
  if (!SIDES.has(side)) return { error: `review comment ${at + 1} has a side that is not LEFT or RIGHT` };
  const body = typeof raw.body === "string" ? raw.body.trim() : "";
  if (!body) return { error: `review comment ${at + 1} is empty` };
  if (body.length > REVIEW_COMMENT_BODY_MAX || body.includes("\u0000")) return { error: `review comment ${at + 1} is too long` };
  return { comment: { path, line: raw.line, side, body } };
}

export function reviewCommentsOf(raw) {
  if (raw === undefined || raw === null) return { comments: [] };
  if (!Array.isArray(raw)) return { error: "comments should be a list" };
  if (raw.length > REVIEW_COMMENTS_MAX) return { error: `a review takes at most ${REVIEW_COMMENTS_MAX} line comments` };
  const comments = [];
  for (const [at, one] of raw.entries()) {
    const read = oneComment(one, at);
    if (read.error) return read;
    comments.push(read.comment);
  }
  return { comments };
}

export function reviewPayload({ event, head, text, comments }) {
  const body = String(text || "").trim();
  return { event, commit_id: head, ...(body ? { body } : {}), comments };
}
