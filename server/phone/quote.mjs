export const QUOTE_LONGEST = 240;

const PORTUGUESE = /[ãõçáéíóúâêô]|\b(que|não|uma|para|com|está|isso|você|mais|como|foi|já)\b/gi;
const ENGLISH = /\b(the|and|is|of|to|that|this|with|for|you|are|it|was)\b/gi;

export const plainOf = (text) => String(text || "")
  .replace(/```[\s\S]*?(```|$)/g, " ")
  .replace(/!\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/g, "$1")
  .replace(/\[([^\]]*)\]\((?:<[^>]*>|[^)]*)\)/g, "$1")
  .replace(/^[ \t]{0,3}(#{1,6}|>|[-*+]|\d+[.)])[ \t]+/gm, "")
  .replace(/^[ \t]*\|?[ \t:|-]+\|[ \t:|-]*$/gm, "")
  .replace(/(\*\*|__|~~|`)/g, "")
  .replace(/\|/g, " ")
  .replace(/[ \t]+/g, " ")
  .replace(/\n{3,}/g, "\n\n")
  .trim();

export function quoteOf(text, longest = QUOTE_LONGEST) {
  const line = plainOf(text).replace(/\s+/g, " ");
  return line.length <= longest ? line : `${line.slice(0, longest - 1).trimEnd()}…`;
}

export const withQuote = (quote, text) => (quote ? [`> ${quote}`, text].filter(Boolean).join("\n\n") : text);

export function splitQuote(text) {
  const [, quote, rest = ""] = /^> ([^\n]+)(?:\n\n([\s\S]*))?$/.exec(String(text || "")) || [];
  return quote ? { quote, text: rest } : { quote: "", text: String(text || "") };
}

export function tongueOf(text, fallback = "en-US") {
  const portuguese = (String(text).match(PORTUGUESE) || []).length;
  const english = (String(text).match(ENGLISH) || []).length;
  if (portuguese === english) return fallback;
  return portuguese > english ? "pt-BR" : "en-US";
}
