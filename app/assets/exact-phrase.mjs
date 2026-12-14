const QUOTED = /^\s*["“”„]([\s\S]*)["“”]\s*$/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const SPECIAL = /[.*+?^${}()|[\]\\]/g;

export const PHRASE_GAP = 16;

export function quotedPhrase(query) {
  const inside = String(query ?? "").match(QUOTED)?.[1] || "";
  return inside.split(/\s+/).filter(Boolean).join(" ");
}

const opensWord = (text, at) => at <= 0 || !WORD_CHAR.test(text[at - 1]);

const closesWord = (text, end) => end >= text.length || !WORD_CHAR.test(text[end]);

export function phraseRanges(text, phrase) {
  const words = String(phrase || "").split(" ").filter(Boolean);
  if (!words.length) return [];
  const finder = new RegExp(words.map((word) => word.replace(SPECIAL, "\\$&")).join(`\\s{1,${PHRASE_GAP}}`), "gu");
  const wordFirst = WORD_CHAR.test(words[0][0]);
  const wordLast = WORD_CHAR.test(words.at(-1).at(-1));
  const ranges = [];
  for (const hit of String(text ?? "").matchAll(finder)) {
    const at = hit.index;
    const end = at + hit[0].length;
    if ((!wordFirst || opensWord(text, at)) && (!wordLast || closesWord(text, end))) ranges.push([at, end]);
  }
  return ranges;
}
