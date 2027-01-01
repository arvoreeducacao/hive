import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { collectCandidateDirs, encodeProjectSlug, safeRealpath } from "./antigravity-memory.mjs";

const MEMORY_PATH = /[\\/]\.claude[\\/]projects[\\/]([^\\/]+)[\\/]memory[\\/]([^\\/]+\.md)$/;
const WRITE_TOOLS = new Set(["write", "Write", "write_file", "write_to_file", "edit", "Edit"]);
const SHELL_TOOLS = new Set(["shell", "Bash", "bash"]);
const CHANGE_PREFIX = /^(?:add|update|delete|create)\s+/;
const SHELL_MEMORY_HINT = /\.claude[\\/]projects|[\\/]memory(?:[\\/\s"'`]|$)|MEMORY\.md/i;
const SHELL_MEMORY_DIR = /(?:~|\$\{?HOME\}?|\/[^\s"'`]*)[\\/]\.claude[\\/]projects[\\/]([^\\/\s"'`]+)[\\/]memory\b/g;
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
  const text = String(value).trim();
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

function memoryTargetsFromInput(input) {
  const raw = filePathFromInput(input);
  if (!raw) return { targets: [], multi: false };
  if (!CHANGE_PREFIX.test(raw)) {
    const single = memoryPathOf(raw);
    return { targets: single ? [single] : [], multi: false };
  }
  const targets = [];
  const seen = new Set();
  for (const part of raw.split(", ")) {
    const stripped = part.trim().replace(CHANGE_PREFIX, "");
    const target = stripped.includes(" → ") ? stripped.split(" → ").pop().trim() : stripped;
    const info = memoryPathOf(target);
    if (!info || seen.has(info.id)) continue;
    seen.add(info.id);
    targets.push(info);
  }
  return { targets, multi: true };
}

function expandShellDir(raw, home) {
  if (raw.startsWith("~")) return join(home, raw.slice(1));
  if (raw.startsWith("${HOME}")) return join(home, raw.slice(7));
  if (raw.startsWith("$HOME")) return join(home, raw.slice(5));
  return raw;
}

function commandMemoryDirs(command, home, projectsRoot) {
  const dirs = [];
  const seen = new Set();
  for (const match of String(command || "").matchAll(SHELL_MEMORY_DIR)) {
    const project = match[1];
    if (!project || seen.has(project)) continue;
    seen.add(project);
    const expanded = expandShellDir(match[0], home);
    dirs.push({ project, memDir: expanded || join(projectsRoot, project, "memory") });
  }
  return dirs;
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
  const watched = new Map();

  function watchDir(project, memDir) {
    const realDir = real(memDir);
    if (!known.has(realDir)) known.set(realDir, exists(memDir) ? safeListMd(realDir, listDir) : new Set());
    if (!watched.has(realDir)) watched.set(realDir, { project, memDir });
    return realDir;
  }

  function startTurn() {
    pending.clear();
    known.clear();
    watched.clear();
    if (!cwd) return;
    for (const dir of collectCandidateDirs(cwd, home)) {
      const project = encodeProjectSlug(dir);
      watchDir(project, join(projectsRoot, project, "memory"));
    }
  }

  function readCreated(info, realDir) {
    const files = known.get(realDir) || new Set();
    if (files.has(info.file) || !exists(info.path)) return null;
    files.add(info.file);
    known.set(realDir, files);
    let raw = "";
    try { raw = readText(info.path, "utf8"); } catch {}
    return { id: info.id, meta: readMemoryFrontmatter(raw, info.file) };
  }

  function scanWatched(extraDirs = []) {
    const found = [];
    for (const { project, memDir } of extraDirs) watchDir(project, memDir);
    for (const [key, { project, memDir }] of [...watched.entries()]) {
      if (!exists(memDir)) continue;
      const realDir = real(memDir);
      const files = known.get(realDir) || known.get(key) || new Set();
      if (realDir !== key) known.set(realDir, files);
      for (const file of [...safeListMd(realDir, listDir)].sort()) {
        if (file === "MEMORY.md" || files.has(file)) continue;
        const info = { id: `${project}/${file}`, project, file, dir: realDir, path: join(realDir, file) };
        const entry = readCreated(info, realDir);
        if (entry) found.push(entry);
      }
    }
    return found;
  }

  function observe(event) {
    if (!event || event.replayed) return event;
    if (event.type === "assistant") {
      const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
      for (const block of blocks) {
        if (block?.type !== "tool_use") continue;
        if (WRITE_TOOLS.has(block.name)) {
          const { targets, multi } = memoryTargetsFromInput(block.input);
          if (!targets.length) continue;
          const entries = targets.map((info) => ({ info, realDir: watchDir(info.project, info.dir) }));
          pending.set(block.id, { kind: "targets", entries, multi });
          continue;
        }
        if (SHELL_TOOLS.has(block.name)) {
          const command = String(block.input?.command || "");
          if (!SHELL_MEMORY_HINT.test(command)) continue;
          const extraDirs = commandMemoryDirs(command, home, projectsRoot);
          for (const { project, memDir } of extraDirs) watchDir(project, memDir);
          pending.set(block.id, { kind: "scan", extraDirs });
        }
      }
      return event;
    }
    if (event.type === "user") {
      const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
      const created = [];
      let emitList = false;
      for (const block of blocks) {
        if (block?.type !== "tool_result" || !pending.has(block.tool_use_id)) continue;
        const held = pending.get(block.tool_use_id);
        pending.delete(block.tool_use_id);
        if (block.is_error) continue;
        if (held.kind === "scan") {
          emitList = true;
          created.push(...scanWatched(held.extraDirs));
          continue;
        }
        if (held.multi) emitList = true;
        for (const { info, realDir } of held.entries) {
          const entry = readCreated(info, realDir);
          if (entry) created.push(entry);
        }
      }
      if (created.length) {
        const prior = event.tool_use_result && typeof event.tool_use_result === "object" ? event.tool_use_result : {};
        const next = { ...prior, type: "create", memory: created.at(-1).meta };
        if (emitList || created.length > 1) {
          next.memories = created.map(({ id, meta }) => ({ id, ...meta }));
        }
        return { ...event, tool_use_result: next };
      }
      return event;
    }
    return event;
  }

  return { startTurn, observe };
}
