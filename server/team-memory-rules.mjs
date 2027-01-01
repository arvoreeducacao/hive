import { MEMORY_INDEX, MEMORY_TYPES, readFields, splitMemory } from "./memory-files.mjs";

export const TEAM_MEMORY_DIR = ".claude/team-memory";

export const INDEX_MAX_LINES = 200;

export const INDEX_MAX_BYTES = 25_000;

export const LINE_ROOM = { title: 200, hook: 300, section: 120 };

const TEAM_FILE = /^[a-z0-9][a-z0-9-]*\.md$/;

const SUB_INDEX = /^[a-z0-9][a-z0-9-]*-index\.md$/;

const BROKEN_LINE = /[\u0000-\u001f\u007f]/;

export const SECRET_PATTERNS = [
  ["AWS key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["API key", /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["user secret", /\b(?:api_token|reset_password_token|encrypted_password)\s*[:=]\s*\S{8,}/]
];

export const isTeamFile = (file) => TEAM_FILE.test(String(file ?? ""));

export const isSubIndex = (file) => SUB_INDEX.test(String(file ?? ""));

export function findSecrets(file, text) {
  return SECRET_PATTERNS.filter(([, pattern]) => pattern.test(String(text ?? ""))).map(([what]) => ({ file, kind: "secret", what }));
}

export function checkTeamFile(file, raw) {
  const problems = [];
  const stem = String(file).replace(/\.md$/, "");
  if (!isTeamFile(file)) problems.push({ file, kind: "file-name" });
  if (isSubIndex(file)) return String(raw ?? "").trim() ? problems : [...problems, { file, kind: "empty" }];
  const parts = splitMemory(raw);
  if (!parts) return [...problems, { file, kind: "no-frontmatter" }];
  const fields = readFields(parts.frontmatter);
  const type = fields.get("metadata.type") ?? fields.get("type") ?? "";
  if (fields.get("name") !== stem) problems.push({ file, kind: "name", want: stem });
  if (!fields.get("description")) problems.push({ file, kind: "no-description" });
  if (!MEMORY_TYPES.includes(type)) problems.push({ file, kind: "type", what: type });
  if (!parts.body.trim()) problems.push({ file, kind: "empty" });
  return problems;
}

export function checkIndexLine(file, line) {
  const problems = [];
  for (const [field, room] of Object.entries(LINE_ROOM)) {
    const value = String(line?.[field] ?? "");
    if (value.length > room || BROKEN_LINE.test(value)) problems.push({ file, kind: "index-line", what: field });
  }
  return [...problems, ...findSecrets(file, [line?.title, line?.hook, line?.section].join("\n"))];
}

export function checkTeamEntry({ file, raw, title, hook, section }) {
  return [...checkTeamFile(file, raw), ...findSecrets(file, raw), ...checkIndexLine(file, { title, hook, section })];
}

export function checkIndexSize(index) {
  const problems = [];
  const text = String(index ?? "");
  const lines = text.trimEnd().split("\n").length;
  if (lines > INDEX_MAX_LINES) problems.push({ file: MEMORY_INDEX, kind: "index-lines", what: String(lines) });
  const bytes = Buffer.byteLength(text);
  if (bytes > INDEX_MAX_BYTES) problems.push({ file: MEMORY_INDEX, kind: "index-bytes", what: String(bytes) });
  return problems;
}
