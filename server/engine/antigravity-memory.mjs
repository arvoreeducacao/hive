import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { claudeProjectSlug } from "./claude-projects.mjs";

const DEFAULT_MAX_LINES = 200;
const DEFAULT_MAX_BYTES = 25_000;
const MEMORY_INDEX = "MEMORY.md";
const PLUGIN_NAME = "claude-memories";
const PLUGIN_ROOTS = [".agents", ".agent", "_agents", "_agent"];

export function safeRealpath(targetPath) {
  try {
    return realpathSync(targetPath);
  } catch {
    return resolve(targetPath);
  }
}

export function encodeProjectSlug(dirPath) {
  const resolved = resolve(String(dirPath || ""));
  const normalized = resolved.length > 1 ? resolved.replace(/[\\/]+$/, "") || resolved : resolved;
  return claudeProjectSlug(normalized);
}

export function resolveWorktreeMainRoot(startDir) {
  let current = safeRealpath(startDir);
  while (true) {
    const gitPath = join(current, ".git");
    if (existsSync(gitPath)) {
      try {
        const st = statSync(gitPath);
        if (st.isFile()) {
          const content = readFileSync(gitPath, "utf-8");
          const match = content.match(/^gitdir:\s*(.+)$/m);
          if (match) {
            const rawGitDir = match[1].trim();
            const resolvedGitDir = isAbsolute(rawGitDir) ? rawGitDir : resolve(current, rawGitDir);
            const marker = join(".git", "worktrees");
            const idx = resolvedGitDir.indexOf(marker);
            if (idx > 0) return safeRealpath(resolvedGitDir.slice(0, idx));
          }
        }
        return "";
      } catch {
        return "";
      }
    }
    const parent = dirname(current);
    if (parent === current) return "";
    current = parent;
  }
}

export function resolveGitRoot(startDir) {
  const worktreeMain = resolveWorktreeMainRoot(startDir);
  if (worktreeMain) return worktreeMain;
  let current = safeRealpath(startDir);
  while (true) {
    if (existsSync(join(current, ".git"))) return current;
    const parent = dirname(current);
    if (parent === current) return "";
    current = parent;
  }
}

export function collectCandidateDirs(startDir, homeDir = homedir()) {
  const resolvedStart = safeRealpath(startDir);
  const resolvedHome = safeRealpath(homeDir);
  const candidates = [];
  const seen = new Set();

  const pushUnique = (dir) => {
    const normalized = safeRealpath(dir);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      candidates.push(normalized);
    }
  };

  let current = resolvedStart;
  while (true) {
    pushUnique(current);
    if (current === resolvedHome) break;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }

  const worktreeMain = resolveWorktreeMainRoot(resolvedStart);
  if (worktreeMain && !seen.has(worktreeMain)) {
    candidates.splice(1, 0, worktreeMain);
    seen.add(worktreeMain);
  }

  return candidates;
}

export function hasClaudeMemoriesPlugin(startDir, homeDir = homedir()) {
  const resolvedHome = safeRealpath(homeDir);
  if (existsSync(join(resolvedHome, ".gemini", "config", "plugins", PLUGIN_NAME, "plugin.json"))) {
    return true;
  }
  if (!startDir) return false;
  for (const dir of collectCandidateDirs(startDir, resolvedHome)) {
    for (const root of PLUGIN_ROOTS) {
      if (existsSync(join(dir, root, "plugins", PLUGIN_NAME, "plugin.json"))) {
        return true;
      }
    }
  }
  return false;
}

function listReadableMemoryFiles(memoryDir) {
  try {
    return readdirSync(memoryDir)
      .filter((name) => !name.startsWith(".") && name.endsWith(".md"))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function unquote(value) {
  const trimmed = String(value || "").trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  return trimmed;
}

function extractFrontmatterSummary(filePath, fileName) {
  const fallbackName = fileName.replace(/\.md$/, "");
  try {
    const raw = readFileSync(filePath, "utf-8").replace(/\r\n/g, "\n");
    if (!raw.startsWith("---\n")) return { title: fallbackName, description: "" };
    const closing = raw.indexOf("\n---\n", 4);
    if (closing === -1) return { title: fallbackName, description: "" };
    const header = raw.slice(4, closing).split("\n");
    let title = fallbackName;
    let description = "";
    for (const line of header) {
      const nameMatch = line.match(/^name:\s*(.+)$/);
      if (nameMatch) title = unquote(nameMatch[1]);
      const descMatch = line.match(/^description:\s*(.+)$/);
      if (descMatch) description = unquote(descMatch[1]);
    }
    return { title: title || fallbackName, description };
  } catch {
    return { title: fallbackName, description: "" };
  }
}

function truncateUtf8(str, maxBytes) {
  if (maxBytes <= 0) return "";
  let low = 0;
  let high = str.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (Buffer.byteLength(str.slice(0, mid), "utf-8") <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  let end = low;
  if (end > 0 && end < str.length) {
    const prev = str.charCodeAt(end - 1);
    if (prev >= 0xd800 && prev <= 0xdbff) end -= 1;
  }
  return str.slice(0, end);
}

export function truncateByLimits(text, { maxLines = DEFAULT_MAX_LINES, maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const kept = [];
  let bytes = 0;
  let truncated = false;

  for (const line of lines) {
    if (kept.length >= maxLines) {
      truncated = true;
      break;
    }
    const lineBytes = Buffer.byteLength(`${line}\n`, "utf-8");
    if (bytes + lineBytes > maxBytes) {
      truncated = true;
      if (kept.length === 0) {
        const partial = truncateUtf8(line, maxBytes);
        if (partial) kept.push(partial);
      }
      break;
    }
    kept.push(line);
    bytes += lineBytes;
  }

  return { text: kept.join("\n").trim(), truncated, totalLines: lines.length };
}

function readMemoryIndex(memoryDir, limits = {}) {
  const files = listReadableMemoryFiles(memoryDir);
  if (files.length === 0) return { content: "", fileCount: 0, truncated: false };

  const indexPath = join(memoryDir, MEMORY_INDEX);
  if (existsSync(indexPath)) {
    try {
      const raw = readFileSync(indexPath, "utf-8").trim();
      if (raw) {
        const result = truncateByLimits(raw, limits);
        const suffix = result.truncated
          ? `\n\n(Index truncated at ${limits.maxLines ?? DEFAULT_MAX_LINES} lines / ${limits.maxBytes ?? DEFAULT_MAX_BYTES} bytes. List ${memoryDir} to inspect remaining memory files.)`
          : "";
        return {
          content: `${result.text}${suffix}`,
          fileCount: files.filter((name) => name !== MEMORY_INDEX).length,
          truncated: result.truncated,
        };
      }
    } catch {}
  }

  const topicFiles = files.filter((name) => name !== MEMORY_INDEX);
  const synthesized = topicFiles.map((file) => {
    const { title, description } = extractFrontmatterSummary(join(memoryDir, file), file);
    return description ? `- [${title}](${file}) — ${description}` : `- [${title}](${file})`;
  });
  const result = truncateByLimits(synthesized.join("\n"), limits);
  return { content: result.text, fileCount: topicFiles.length, truncated: result.truncated };
}

export function discoverMemoryDirs(
  startDir,
  { projectsRoot = join(homedir(), ".claude", "projects"), homeDir = homedir() } = {},
) {
  if (!startDir || !existsSync(projectsRoot)) return [];
  const candidates = collectCandidateDirs(startDir, homeDir);
  const discovered = [];
  const seenRealDirs = new Set();

  for (const sourceDir of candidates) {
    const slug = encodeProjectSlug(sourceDir);
    const memoryDir = join(projectsRoot, slug, "memory");
    if (!existsSync(memoryDir)) continue;
    try {
      if (!statSync(memoryDir).isDirectory()) continue;
    } catch {
      continue;
    }
    const realDir = safeRealpath(memoryDir);
    if (seenRealDirs.has(realDir)) continue;
    if (listReadableMemoryFiles(realDir).length === 0) continue;
    seenRealDirs.add(realDir);
    discovered.push({ sourceDir, memoryDir, realDir });
  }

  return discovered;
}

function isWithinDir(targetPath, baseDir) {
  return targetPath === baseDir || targetPath.startsWith(`${baseDir}${sep}`);
}

function formatDisplayPath(targetPath, homeDir) {
  const resolvedHome = safeRealpath(homeDir);
  if (targetPath === resolvedHome) return "~";
  if (targetPath.startsWith(`${resolvedHome}${sep}`)) {
    return `~${targetPath.slice(resolvedHome.length).replace(/\\/g, "/")}`;
  }
  return targetPath;
}

export function buildAntigravityMemoryPrompt(
  startDir,
  {
    home = homedir(),
    projectsRoot = join(home, ".claude", "projects"),
    maxLines = DEFAULT_MAX_LINES,
    maxBytes = DEFAULT_MAX_BYTES,
    skipWhenPluginPresent = true,
  } = {},
) {
  if (!startDir) return "";
  if (skipWhenPluginPresent && hasClaudeMemoriesPlugin(startDir, home)) return "";

  const resolvedHome = safeRealpath(home);
  const resolvedStart = safeRealpath(startDir);
  const discovered = discoverMemoryDirs(startDir, { projectsRoot, homeDir: resolvedHome });
  const insideHome = isWithinDir(resolvedStart, resolvedHome);
  if (discovered.length === 0 && !insideHome) return "";

  const nonHomeMatch = discovered.find((entry) => entry.sourceDir !== resolvedHome);
  const gitRoot = resolveGitRoot(resolvedStart);
  const targetRoot = gitRoot && isWithinDir(gitRoot, resolvedHome) ? gitRoot : resolvedStart;
  const primaryWriteDir = nonHomeMatch
    ? nonHomeMatch.realDir
    : resolvedStart === resolvedHome && discovered.length > 0
      ? discovered[0].realDir
      : join(projectsRoot, encodeProjectSlug(targetRoot), "memory");
  const indexPath = join(primaryWriteDir, MEMORY_INDEX);

  const sections = [];
  for (const entry of discovered) {
    const index = readMemoryIndex(entry.realDir, { maxLines, maxBytes });
    if (!index.content) continue;
    const label = formatDisplayPath(entry.sourceDir, resolvedHome);
    sections.push([`## Memories for ${label}`, `Directory: ${entry.realDir}`, "", index.content].join("\n"));
  }

  const header = [
    "# Personal Memories (Claude Code)",
    "",
    "You share a persistent file-based auto-memory system with Claude Code and Hive on this machine.",
    "",
    "## How to use memories",
    "- When an index entry below is relevant to the current task, read the referenced Markdown file inside its section's `Directory` (`[Title](file.md)` and `[[file]]` resolve there; if file reading tools restrict paths outside the workspace, use a shell command).",
    "- Treat memory claims as a snapshot in time: verify against current files or live state before acting on them.",
    "- Keep both these personal memories and any workspace team memories (such as `.claude/team-memory/`) in mind.",
    "",
    "## When to save memories proactively",
    "Save or update a memory on your own — without waiting to be asked — whenever you learn something durable across sessions:",
    "- `user`: role, expertise, preferences, or how the user likes to work and communicate.",
    "- `feedback`: user corrections (\"don't do X\", \"always do Y\") and confirmed non-obvious approaches; include **Why:** and **How to apply:**.",
    "- `project`: ongoing decisions, constraints, deadlines, or non-derivable incidents (use absolute dates).",
    "- `reference`: pointers to external systems, dashboards, channels, or tools.",
    "Do NOT save code structure or patterns derivable from reading files, git history, ephemeral task state, or secrets/credentials.",
    "",
    "## How to write a memory (two steps)",
    `Target directory: \`${primaryWriteDir}\` (create it if missing).`,
    "1. Check whether an existing file covers the topic; update it instead of creating duplicates. Otherwise create `<slug>.md` with YAML frontmatter (`name`, `description`, `metadata.type: user|feedback|project|reference`, `metadata.scope: personal|team`).",
    "   Set `metadata.scope` to `team` for facts about systems, code, architecture, process, domain, or product; use `personal` for user preferences, machine setup, accounts, or personal projects (default `personal` when unsure).",
    `2. Add or update its one-line entry \`- [Title](<slug>.md) — short summary\` in \`${indexPath}\` (keep the index under 200 lines).`,
  ].join("\n");

  if (sections.length === 0) {
    const label = formatDisplayPath(resolvedStart, resolvedHome);
    return `${header}\n\n## Memories for ${label}\nDirectory: ${primaryWriteDir}\n\nNo personal memories saved yet for this workspace.`;
  }

  return `${header}\n\n${sections.join("\n\n")}`;
}

export function combineSystemPrompts(...parts) {
  return parts.map((one) => String(one || "").trim()).filter(Boolean).join("\n\n");
}
