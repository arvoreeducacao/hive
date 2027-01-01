export const FILE_CEILING = 100 << 20;
export const AT_ONCE = 3;
export const TRY_AGAIN_MS = [800, 2500];
export const HEAD_ONLY = new Set(["text", "markdown", "table"]);

const SETTLED = /does not answer that|not listening|only your own devices|no live device/;
const LINK_IN_TEXT = /!?\[([^\]\n]*)\]\((?:<[^>\n]*>|[^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)/g;
const LINE_SUFFIX = /:(\d+)(?::\d+)?$/;

const nap = (ms) => new Promise((done) => setTimeout(done, ms));

export function fileAsked(raw) {
  const said = String(raw || "").trim();
  return { path: said.replace(LINE_SUFFIX, ""), line: Number(LINE_SUFFIX.exec(said)?.[1]) || 0 };
}

export const labelsOnly = (text) => String(text || "").replace(LINK_IN_TEXT, "$1");

export const fileNameOf = (path) => String(path || "").split("/").pop() || String(path || "");

export function pathBeside(file, path) {
  if (/^[/~]/.test(path)) return path;
  const folder = String(file || "").split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === ".") continue;
    if (part === ".." && folder.at(-1) && folder.at(-1) !== "..") folder.pop();
    else folder.push(part);
  }
  return folder.join("/");
}

export function lineStart(text, line) {
  let at = 0;
  for (let left = line - 1; left > 0; left -= 1) {
    const next = text.indexOf("\n", at);
    if (next < 0) return at;
    at = next + 1;
  }
  return at;
}

export function createFiles({ ask, decode, ceiling = FILE_CEILING, atOnce = AT_ONCE, rests = TRY_AGAIN_MS, sleep = nap }) {
  let held = null;

  async function piece(asked, from, still) {
    for (let at = 0; ; at += 1) {
      try { return await ask({ ...asked, from }); }
      catch (wrong) {
        if (at >= rests.length || SETTLED.test(wrong.message) || !still()) throw wrong;
        await sleep(rests[at]);
      }
    }
  }

  return async function bring(asked, { headOnly = false, onShare = () => {}, still = () => true } = {}) {
    const first = await piece(asked, 0, still);
    if (first.gone) return { gone: first.gone };
    const { name, type, size, stamp } = first;
    const key = JSON.stringify([asked.seat, asked.where, asked.path, stamp]);
    if (held?.key === key) return held.file;
    const parts = [decode(first.data)];
    const step = parts[0].length;
    if (headOnly || step >= size) return { name, type, size, parts, whole: step >= size };
    if (size > ceiling) return { gone: "big" };
    if (!step) return { gone: "changed" };
    const froms = [];
    for (let from = step; from < size; from += step) froms.push(from);
    let got = step;
    let next = 0;
    let stopped = false;
    onShare(got / size, size);
    const carry = async () => {
      while (next < froms.length && !stopped && still()) {
        const at = next;
        next += 1;
        let one;
        try { one = await piece(asked, froms[at], still); }
        catch (wrong) { stopped = true; throw wrong; }
        if (one.gone || one.stamp !== stamp) { stopped = true; return; }
        parts[at + 1] = decode(one.data);
        got += parts[at + 1].length;
        if (still()) onShare(got / size, size);
      }
    };
    await Promise.all(Array.from({ length: Math.min(atOnce, froms.length) }, carry));
    if (!still()) return { gone: "left" };
    if (stopped || got !== size) return { gone: "changed" };
    const file = { name, type, size, parts, whole: true };
    held = { key, file };
    return file;
  };
}
