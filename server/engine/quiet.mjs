export const QUIET_MARK = "[quiet]";
export const EDIT_MARK = "[edit]";
export const DELETE_MARK = "[delete]";

const ALONE = /^\s*[`*_]*\[quiet\][`*_]*\.?\s*$/i;
const AT_THE_END = /(?:\n\s*[`*_]*|[ \t]+)\[quiet\][`*_]*\.?\s*$/i;

const EDIT_FIRST = /^\s*[`*_]*\[edit\][`*_]*[.:]?\s+(?=\S)/i;
const DELETE_FIRST = /^\s*[`*_]*\[delete\][`*_]*[.:]?\s+(?=\S)/i;
const DELETE_ALONE = /^\s*[`*_]*\[delete\][`*_]*\.?\s*$/i;

export const isQuiet = (text) => ALONE.test(String(text ?? ""));

export const withoutQuiet = (text) => (isQuiet(text) ? "" : String(text ?? "").replace(AT_THE_END, ""));

export function revised(written) {
  const said = String(written ?? "");
  if (DELETE_ALONE.test(said)) return { edits: false, unsays: true, text: "" };
  const text = said.replace(EDIT_FIRST, "").replace(DELETE_FIRST, "");
  return { edits: text !== said, unsays: false, text };
}

function quietAssistant(event) {
  const content = event.message?.content;
  if (event.parent_tool_use_id || !Array.isArray(content)) return event;
  let touched = false;
  const marks = {};
  const kept = [];
  for (const block of content) {
    const said = block?.type === "text" && typeof block.text === "string" ? revised(withoutQuiet(block.text)) : null;
    if (said?.edits) marks.edits = true;
    if (said?.unsays) marks.unsays = true;
    if (!said || said.text === block.text) { kept.push(block); continue; }
    touched = true;
    if (said.text.trim()) kept.push({ ...block, text: said.text });
  }
  return touched ? { ...event, ...marks, message: { ...event.message, content: kept } } : event;
}

export function hushed(event) {
  if (event?.type === "assistant") return quietAssistant(event);
  if (event?.type !== "result" || typeof event.result !== "string") return event;
  if (isQuiet(event.result)) return { ...event, result: "", quiet: true };
  const said = revised(withoutQuiet(event.result));
  if (said.unsays) return { ...event, result: "", quiet: true };
  return said.text === event.result ? event : { ...event, result: said.text };
}
