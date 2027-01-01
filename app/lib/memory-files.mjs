export const MEMORY_INDEX = "MEMORY.md";

const FENCE = "---";
const TOP_FIELD = /^([A-Za-z_][\w-]*):\s?(.*)$/;
const NESTED_FIELD = /^(\s+)([A-Za-z_][\w-]*):\s?(.*)$/;
const INDEX_LINE = /^\s*[-*]\s+\[([^\]]*)\]\(<?(?:\.\/)?([^()\s<>]+?\.md)>?\)\s*(?:[—–-]\s*(.*))?$/;
const MEMORY_FILE = /^[^./\\][^/\\]*\.md$/;

export const isMemoryFile = (name) => MEMORY_FILE.test(String(name || "")) && name !== MEMORY_INDEX;

function splitMemory(raw) {
  const lines = String(raw ?? "").replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== FENCE) return null;
  const closing = lines.indexOf(FENCE, 1);
  if (closing === -1) return null;
  return { frontmatter: lines.slice(1, closing), body: lines.slice(closing + 1).join("\n") };
}

function unquote(value) {
  const trimmed = String(value).trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replaceAll("''", "'");
  return trimmed;
}

function readFields(frontmatter) {
  const fields = new Map();
  let parent = null;
  for (const line of frontmatter) {
    const nested = NESTED_FIELD.exec(line);
    if (nested) {
      if (parent) fields.set(`${parent}.${nested[2]}`, unquote(nested[3]));
      continue;
    }
    const top = TOP_FIELD.exec(line);
    if (!top) continue;
    parent = top[2].trim() === "" ? top[1] : null;
    fields.set(top[1], unquote(top[2]));
  }
  return fields;
}

export function readMemory(file, raw) {
  const fallback = String(file).replace(/\.md$/, "");
  const parts = splitMemory(raw);
  if (!parts) return { file, name: fallback, description: "", type: "", origin: "", body: String(raw ?? ""), broken: true };
  const fields = readFields(parts.frontmatter);
  return {
    file,
    name: fields.get("name") || fallback,
    description: fields.get("description") ?? "",
    type: fields.get("metadata.type") ?? fields.get("type") ?? "",
    origin: fields.get("metadata.originSessionId") ?? "",
    body: parts.body.replace(/^\n+/, ""),
    broken: false
  };
}

export function indexEntries(index) {
  const out = [];
  for (const line of String(index ?? "").split("\n")) {
    const found = INDEX_LINE.exec(line);
    if (found) out.push({ line, title: found[1].trim(), file: found[2], hook: (found[3] || "").trim() });
  }
  return out;
}

export const indexEntryOf = (index, file) => indexEntries(index).find((one) => one.file === file) || null;

export function withoutIndexLine(index, file) {
  return String(index ?? "").split("\n").filter((line) => INDEX_LINE.exec(line)?.[2] !== file).join("\n");
}
