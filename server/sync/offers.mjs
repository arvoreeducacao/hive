import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { replaceFile } from "./replace-file.mjs";

export const OFFER_CEILING = 256 * 1024;

export function createOffers(dir) {
  mkdirSync(dir, { recursive: true });
  const fileOf = (from) => join(dir, `${Buffer.from(from).toString("base64url")}.json`);
  const held = new Map();
  for (const name of readdirSync(dir).filter((one) => one.endsWith(".json"))) {
    try {
      const one = JSON.parse(readFileSync(join(dir, name), "utf8"));
      if (one?.from && one.boxes) held.set(one.from, one);
    } catch {}
  }

  const keep = (one) => {
    held.set(one.from, one);
    replaceFile(fileOf(one.from), JSON.stringify(one));
  };

  return {
    keep,

    readBy(reader, { since = 0, from = () => true } = {}) {
      return [...held.values()]
        .filter((one) => one.boxes[reader] && one.at > since && from(one.from))
        .map((one) => ({ from: one.from, at: one.at, box: one.boxes[reader] }));
    },

    drop(fingerprint) {
      if (held.delete(fingerprint)) rmSync(fileOf(fingerprint), { force: true });
      for (const one of [...held.values()].filter((each) => each.boxes[fingerprint])) {
        const { [fingerprint]: gone, ...boxes } = one.boxes;
        keep({ ...one, boxes });
      }
    }
  };
}
