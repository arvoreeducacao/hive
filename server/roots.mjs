import { realpathSync } from "node:fs";
import * as paths from "node:path";

export function grounded(path) {
  if (!path) return "";
  try { return realpathSync(path); } catch { return ""; }
}

export function holds(ground, real, { relative, isAbsolute, sep } = paths) {
  const between = relative(ground, real);
  return between === "" || (!isAbsolute(between) && between !== ".." && !between.startsWith(`..${sep}`));
}

export function withinRoots(file, roots) {
  const real = grounded(file);
  if (!real) return false;
  return roots.some((root) => {
    const ground = grounded(root);
    return ground && holds(ground, real);
  });
}
