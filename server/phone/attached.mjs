const AT_THE_END = /(?:(?:^|\s+)@(?:"\/[^"\n]+"|\/[\w./~-]+))+\s*$/;
const AT_THE_START = /^\s*(?:@(?:"\/[^"\n]+\.\w{1,8}"|\/[\w./~-]+\.\w{1,8})\s+)+/;
const ONE = /@(?:"([^"\n]+)"|(\/[\w./~-]+))/g;
const FROM_THE_PHONE = /^phone-[0-9a-f]{16}-/;

export const OLD_FOR_FILES = "the Hive on the computer is older than this page: update it there to send files";

const kept = (path) => path.split("/").pop();

export const plainNameOf = (path) => kept(String(path || "")).replace(FROM_THE_PHONE, "");

export const filesOf = (intent) => (Array.isArray(intent?.files) ? intent.files : []);

export function leftFilesBehind(value, intent) {
  if (value?.type !== "intent-done" || !value.ok || value.files || !filesOf(intent).length) return value;
  return { ...value, ok: false, error: OLD_FOR_FILES };
}

const papersIn = (run) => [...run.matchAll(ONE)].map(([, quoted, plain]) => ({ path: quoted || plain, name: plainNameOf(quoted || plain) }));

export function splitAttached(text) {
  const whole = String(text || "");
  const last = AT_THE_END.exec(whole);
  const before = last ? whole.slice(0, last.index) : whole;
  const first = AT_THE_START.exec(before)?.[0] || "";
  return { text: before.slice(first.length), papers: [...papersIn(first), ...papersIn(last?.[0] || "")] };
}

export const sentKeyOf = (file) => String(file?.pieces?.[0] || "");

export function papersOf(papers, sent = [], { arrived = false } = {}) {
  const typed = papers.map((one) => ({ ...one, key: kept(one.path) }));
  const going = sent.map((one) => ({ name: one.name, poster: one.poster, key: sentKeyOf(one) }));
  if (!arrived || papers.length < sent.length) return [...typed, ...going];
  const first = papers.length - sent.length;
  return typed.map((one, at) => (at < first ? one : { ...one, ...going[at - first] }));
}

export function cutName(name) {
  const whole = String(name || "");
  const at = whole.length - 9;
  return at < 9 ? [whole, ""] : [whole.slice(0, at), whole.slice(at)];
}
