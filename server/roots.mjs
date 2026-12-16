import { realpathSync } from "node:fs";
import * as paths from "node:path";

export function grounded(path) {
  if (!path) return "";
  try { return realpathSync(path); } catch { return ""; }
}

const driveUp = (path) => path.replace(/^[a-z]:/, (drive) => drive.toUpperCase());

export function holds(ground, real, { normalize, sep } = paths) {
  let root = driveUp(normalize(ground));
  while (root.endsWith(sep)) root = root.slice(0, -1);
  const file = driveUp(normalize(real));
  return file === root || file.startsWith(`${root}${sep}`);
}

export function withinRoots(file, roots) {
  const real = grounded(file);
  if (!real) return false;
  return roots.some((root) => {
    const ground = grounded(root);
    return ground && holds(ground, real);
  });
}
