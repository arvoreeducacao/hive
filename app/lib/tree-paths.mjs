import * as nodePath from "node:path";

export function inTree(path, tree, { relative, isAbsolute, sep } = nodePath) {
  if (!path || !tree) return false;
  const between = relative(tree, path);
  return between === "" || (!isAbsolute(between) && between !== ".." && !between.startsWith(`..${sep}`));
}

export function sameTree(one, other, { relative } = nodePath) {
  return !!one && !!other && relative(one, other) === "";
}
