import { createRequire } from "node:module";

const { WORD_ENV } = createRequire(import.meta.url)("../main/shell-word.js");

const BEFORE_THE_WORD = {
  staged: (path) => `hive: update staged ${path}`,
  "js-applied": () => "hive: js update applied",
  applied: () => "hive: update applied — restart me"
};

export function createShellSignal({ env = process.env, log = console.log } = {}) {
  const word = String(env[WORD_ENV] || "");
  delete env[WORD_ENV];
  return (kind, path = "") => log(word ? `hive: shell ${word} ${kind}${path ? ` ${path}` : ""}` : BEFORE_THE_WORD[kind](path));
}

export const tellShell = createShellSignal();
