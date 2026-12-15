import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { collectCandidateDirs, encodeProjectSlug, safeRealpath } from "./antigravity-memory.mjs";

const MEMORY_PATH = /[\\/]\.claude[\\/]projects[\\/]([^\\/]+)[\\/]memory[\\/]([^\\/]+\.md)$/;
const WRITE_TOOLS = new Set(["write", "Write", "write_file", "write_to_file", "edit", "Edit"]);
const SCOPES = ["team", "personal"];
const FENCE = "---";

export function memoryPathOf(filePath) {
  const path = String(filePath || "").trim();
  const found = MEMORY_PATH.exec(path);
  if (!found || found[2] === "MEMORY.md" || found[2].startsWith(".")) return null;
  return {
    id: `${found[1]}/${found[2]}`,
    project: found[1],
    file: found[2],
    dir: dirname(path),
    path,
  };
}

function unquote(value) {
  const text = String(value || "").trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try { return JSON.parse(text); } catch { return text.slice(1, -1); }
  }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replaceAll("''", "'");
  }
  return text;
}

export function readMemoryFrontmatter(raw, file) {
  const fallback = String(file || "").replace(/\.md$/, "");
  const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== FENCE) return { file, name: fallback, description: "", scope: "" };
  const closing = lines.indexOf(FENCE, 1);
  if (closing < 0) return { file, name: fallback, description: "", scope: "" };
  const fields = new Map();
  let parent = null;
  for (const line of lines.slice(1, closing)) {
    const nested = /^\s+([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
    if (nested) {
      if (parent) fields.set(`${parent}.${nested[1]}`, unquote(nested[2]));
      continue;
    }
    const top = /^([A-Za-z_][\w-]*):\s?(.*)$/.exec(line);
    if (!top) continue;
    parent = top[2].trim() === "" ? top[1] : null;
    fields.set(top[1], unquote(top[2]));
  }
  const scope = fields.get("metadata.scope") ?? fields.get("scope") ?? "";
  return {
    file,
    name: String(fields.get("name") || fallback).slice(0, 200),
    description: String(fields.get("description") || "").replace(/\s+/g, " ").slice(0, 300),
    scope: SCOPES.includes(scope) ? scope : "",
  };
}

function safeListMd(dir, listDir) {
  try {
    return new Set(listDir(dir).filter((name) => !name.startsWith(".") && name.endsWith(".md")));
  } catch {
    return new Set();
  }
}

function filePathFromInput(input) {
  if (!input || typeof input !== "object") return "";
  return String(input.file_path || input.path || input.Path || input.TargetFile || "").trim();
}

export function createMemoryWriteTracker({
  cwd = "",
  home = homedir(),
  projectsRoot = join(home, ".claude", "projects"),
  exists = existsSync,
  listDir = readdirSync,
  readText = readFileSync,
  real = safeRealpath,
} = {}) {
  const pending = new Map();
  const known = new Map();

  function startTurn() {
    pending.clear();
    known.clear();
    if (!cwd) return;
    for (const dir of collectCandidateDirs(cwd, home)) {
      const memDir = join(projectsRoot, encodeProjectSlug(dir), "memory");
      const realDir = real(memDir);
      if (known.has(realDir)) continue;
      known.set(realDir, exists(memDir) ? safeListMd(realDir, listDir) : new Set());
    }
  }

  function observe(event) {
    if (!event || event.replayed) return event;
    if (event.type === "assistant") {
      const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
      for (const block of blocks) {
        if (block?.type !== "tool_use" || !WRITE_TOOLS.has(block.name)) continue;
        const info = memoryPathOf(filePathFromInput(block.input));
        if (!info) continue;
        const realDir = real(info.dir);
        if (!known.has(realDir)) known.set(realDir, exists(info.dir) ? safeListMd(realDir, listDir) : new Set());
        pending.set(block.id, { ...info, realDir });
      }
      return event;
    }
    if (event.type === "user") {
      const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
      let created = null;
      for (const block of blocks) {
        if (block?.type !== "tool_result" || !pending.has(block.tool_use_id)) continue;
        const held = pending.get(block.tool_use_id);
        pending.delete(block.tool_use_id);
        if (block.is_error) continue;
        const files = known.get(held.realDir) || new Set();
        if (files.has(held.file) || !exists(held.path)) continue;
        known.set(held.realDir, files.add(held.file));
        let raw = "";
        try { raw = readText(held.path, "utf8"); } catch {}
        created = readMemoryFrontmatter(raw, held.file);
      }
      if (created) {
        const prior = event.tool_use_result && typeof event.tool_use_result === "object" ? event.tool_use_result : {};
        return { ...event, tool_use_result: { ...prior, type: "create", memory: created } };
      }
      return event;
    }
    return event;
  }

  return { startTurn, observe };
}
