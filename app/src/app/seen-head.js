const MOVED_BEFORE_MERGE = "New commits arrived on this PR. See the changes before you merge.";
const MOVED_BEFORE_REVIEW = "New commits arrived on this PR. See the changes before you review.";
const STILL_ON = "A merge or review still applies to {sha}.";

const seenHeads = new Map();
const holders = new Map();

const openOrDraft = (p) => p.state === "open" || p.state === "draft";

function letGo(key) {
  if (![...holders.values()].includes(key)) seenHeads.delete(key);
}

function holdHead(view, p) {
  const before = holders.get(view);
  holders.set(view, p.key);
  if (before && before !== p.key) letGo(before);
  if (p.head && !seenHeads.has(p.key)) seenHeads.set(p.key, p.head);
}

function releaseHead(view) {
  const before = holders.get(view);
  holders.delete(view);
  if (before) letGo(before);
}

const forgetHead = (key) => seenHeads.delete(key);

const headOf = (p) => seenHeads.get(p.key) || p.head || "";

const headMoved = (p) => openOrDraft(p) && !!p.head && seenHeads.has(p.key) && seenHeads.get(p.key) !== p.head;

const shortHead = (p) => headOf(p).slice(0, 7);

export { MOVED_BEFORE_MERGE, MOVED_BEFORE_REVIEW, STILL_ON, forgetHead, headMoved, headOf, holdHead, releaseHead, shortHead };
