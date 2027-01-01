export const KINDS = ["hot", "run", "queue", "done"];

const WORDS_COMPARED = 120;
const LINK = /^https?:\/\/\S+$/i;
const PICTURE_PATH = /(?:\[Image[^\]]*\]|\/\S+\.(?:png|jpe?g|webp|gif|heic))/gi;
const NOW_MAX = 60;

const flat = (text) => String(text || "").replace(/\s+/g, " ").trim();

export function kindOf(item) {
  if (item.state === "waiting" || item.state === "refused" || item.alone) return "hot";
  if (item.state === "doing") return "run";
  return item.state === "done" ? "done" : "queue";
}

export const itemsOf = (board) => (board?.on ? board.items || [] : []).filter((one) => one.state !== "dropped");

export const nameOf = (item) => item.title || flat(item.words);

export const linkOf = (item) => (item.state === "done" && LINK.test(flat(item.proof)) ? flat(item.proof) : "");

export function lineOf(item) {
  if (item.state === "refused") return ["the AI does not want to do it: {why}", { why: item.note }];
  if (item.alone) return ["nobody took it"];
  if (item.state === "waiting") return ["", {}, item.note];
  if (item.state === "done") return linkOf(item) ? ["it is ready"] : ["", {}, item.proof];
  if (item.note) return ["", {}, item.note];
  return item.state === "doing" ? ["being done"] : ["in line"];
}

export function groupsOf(items) {
  return KINDS.map((kind) => ({ kind, items: items.filter((one) => kindOf(one) === kind).sort((a, b) => (kind === "done" ? b.id - a.id : a.id - b.id)) })).filter((one) => one.items.length);
}

export const asksOf = (board) => itemsOf(board).filter((one) => kindOf(one) === "hot").length;

const movedAt = (item) => item.log?.at(-1)?.at || item.at || 0;

const latest = (items) => items.reduce((last, one) => (last && movedAt(last) > movedAt(one) ? last : one), null);

function shortNameOf(item) {
  const name = flat(nameOf(item).replace(PICTURE_PATH, " "));
  return name.length > NOW_MAX ? `${name.slice(0, NOW_MAX - 1).trimEnd()}…` : name;
}

export function wallOf(board) {
  const items = itemsOf(board).filter(shortNameOf);
  const now = latest(items.filter((one) => one.raw || kindOf(one) === "run")) || latest(items);
  if (!now) return null;
  const count = (kind) => items.filter((one) => one !== now && !one.raw && kindOf(one) === kind).length;
  return { now: shortNameOf(now), ...(kindOf(now) === "hot" ? { asks: true } : {}), done: count("done"), hot: count("hot"), run: count("run"), queue: count("queue") };
}

export function marksFor(board, { cid = "", text = "" } = {}) {
  const words = flat(text).slice(0, WORDS_COMPARED);
  if (!cid && !words) return [];
  return itemsOf(board).filter((one) => (one.cid && cid ? one.cid === cid : !!words && flat(one.words).slice(0, WORDS_COMPARED) === words)).map((one) => ({ id: one.id, kind: kindOf(one) }));
}
