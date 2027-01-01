const { randomBytes } = require("node:crypto");

const WORD_ENV = "HIVE_SHELL_WORD";

const mintWord = () => randomBytes(24).toString("hex");

function signalIn(text, word) {
  if (!/^[0-9a-f]{48}$/.test(String(word || ""))) return null;
  const said = new RegExp(`^hive: shell ${word} (staged|js-applied|applied)(?: (.+?))?\\r?$`, "m").exec(String(text));
  if (!said) return null;
  const [, kind, path = ""] = said;
  if (kind === "staged" && !path) return null;
  return { kind, path };
}

module.exports = { WORD_ENV, mintWord, signalIn };
