export const WORKTREE_STATS = [
  'for p in "$@"; do',
  '  if said=$(git -C "$p" status --porcelain=v2 --branch 2>/dev/null); then loose=$(printf "%s\\n" "$said" | grep -vc "^#"); else loose="?"; fi',
  '  tip=$(printf "%s\\n" "$said" | sed -n "s/^# branch.oid //p")',
  '  ahead=$(git -C "$p" rev-list --count HEAD --not --remotes 2>/dev/null) || ahead="?"',
  '  if [ "$ahead" != 0 ] && [ -z "$(git -C "$p" remote 2>/dev/null)" ]; then',
  '    ahead=$(git -C "$p" rev-list --count HEAD --not --exclude="$(git -C "$p" symbolic-ref --quiet --short HEAD)" --branches 2>/dev/null) || ahead="?"',
  '  fi',
  '  printf "%s\\t%s\\t%s\\t%s\\n" "$p" "$loose" "$ahead" "$tip"',
  'done',
  'true'
].join("\n");

export const UNREAD = Object.freeze({ loose: 0, ahead: 0, tip: "", unread: true });

const COUNT = /^\d+$/;

export function readWorktreeStats(raw) {
  const stats = new Map();
  for (const line of String(raw || "").split("\n")) {
    const fields = line.split("\t");
    if (fields.length < 4) continue;
    const [loose, ahead, tip] = fields.splice(-3);
    const path = fields.join("\t");
    if (!path) continue;
    stats.set(path, COUNT.test(loose) && COUNT.test(ahead)
      ? { loose: Number(loose), ahead: Number(ahead), tip, unread: false }
      : { ...UNREAD, loose: Number(loose) || 0, ahead: Number(ahead) || 0, tip });
  }
  return stats;
}

export const GONE_ARGS = (tree) => ["-C", tree.main, "rev-list", "--count", tree.tip, "--not", "--branches", "--remotes"];

export function createGoneReader({ git }) {
  return async function readGone(tree) {
    if (tree.branch || !tree.tip) return { loose: 0, ahead: 0 };
    const said = await git(GONE_ARGS(tree)).catch(() => null);
    const count = String(said?.ok ? said.out : "").trim();
    return COUNT.test(count) ? { loose: 0, ahead: Number(count) } : { loose: 0, ahead: 0, unread: true };
  };
}

export const PULL_HEADS_ARGS = (main) => ["-C", main, "ls-remote", "origin", "refs/pull/*/head"];

export function createPullHeads({ git, now = Date.now, askAgain = 10 * 60 * 1000 }) {
  const kept = new Set();
  const missing = new Map();

  async function headsOf(main) {
    const said = await git(PULL_HEADS_ARGS(main)).catch(() => null);
    return new Set(said?.ok ? said.out.split("\n").map((line) => line.split("\t")[0]).filter(Boolean) : []);
  }

  return async function countOutPullHeads(trees) {
    const waiting = trees.filter((tree) => tree.ahead && tree.tip);
    const unsure = waiting.filter((tree) => !kept.has(tree.tip) && now() - (missing.get(tree.tip) ?? -Infinity) >= askAgain);
    await Promise.all([...new Set(unsure.map((tree) => tree.main))].map(async (main) => {
      const heads = await headsOf(main);
      for (const tree of unsure) {
        if (tree.main !== main) continue;
        if (heads.has(tree.tip)) kept.add(tree.tip);
        else missing.set(tree.tip, now());
      }
    }));
    for (const tree of waiting) if (kept.has(tree.tip)) tree.ahead = 0;
    return trees;
  };
}
