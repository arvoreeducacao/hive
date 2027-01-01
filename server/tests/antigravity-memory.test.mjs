import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAntigravityMemoryPrompt, buildCodexMemoryPrompt, encodeProjectSlug, hasClaudeMemoriesPlugin, truncateByLimits } from "../engine/antigravity-memory.mjs";
import { createMemoryWriteTracker, memoryPathOf, readMemoryFrontmatter } from "../engine/memory-writes.mjs";

function claudeSlug(dir) {
  return encodeProjectSlug(realpathSync(dir));
}

function makeTempHome() {
  const root = mkdtempSync(join(tmpdir(), "hive-agy-mem-"));
  const home = join(root, "home");
  const projectsRoot = join(home, ".claude", "projects");
  mkdirSync(projectsRoot, { recursive: true });
  return { root, home, projectsRoot };
}

test("antigravity memory: loads workspace and ancestor memories, bootstraps empty repos, and skips when plugin exists", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Projects", "demo");
    const sub = join(repo, "src");
    mkdirSync(join(repo, ".git"), { recursive: true });
    mkdirSync(sub, { recursive: true });

    const bootstrap = buildAntigravityMemoryPrompt(sub, { home, projectsRoot });
    assert.match(bootstrap, /## When to save memories proactively/);
    assert.match(bootstrap, /No personal memories saved yet for this workspace\./);
    assert.match(bootstrap, new RegExp(claudeSlug(repo)));

    const memDir = join(projectsRoot, claudeSlug(repo), "memory");
    mkdirSync(memDir, { recursive: true });
    writeFileSync(join(memDir, "MEMORY.md"), "- [Deploy](deploy.md) — run migrations first\n");

    const loaded = buildAntigravityMemoryPrompt(sub, { home, projectsRoot });
    assert.match(loaded, /- \[Deploy\]\(deploy\.md\) — run migrations first/);

    const wsPlugin = join(repo, ".agents", "plugins", "claude-memories");
    mkdirSync(wsPlugin, { recursive: true });
    writeFileSync(join(wsPlugin, "plugin.json"), '{"name":"claude-memories"}');
    assert.equal(hasClaudeMemoriesPlugin(sub, home), true);
    assert.equal(buildAntigravityMemoryPrompt(sub, { home, projectsRoot }), "");

    rmSync(wsPlugin, { recursive: true, force: true });
    assert.equal(hasClaudeMemoriesPlugin(sub, home), false);

    const globalPlugin = join(home, ".gemini", "config", "plugins", "claude-memories");
    mkdirSync(globalPlugin, { recursive: true });
    writeFileSync(join(globalPlugin, "plugin.json"), '{"name":"claude-memories"}');
    assert.equal(hasClaudeMemoriesPlugin(sub, home), true);
    assert.equal(buildAntigravityMemoryPrompt(sub, { home, projectsRoot }), "");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("antigravity memory: truncates oversized first lines safely without splitting UTF-8 characters", () => {
  const ascii = truncateByLimits("x".repeat(40), { maxLines: 10, maxBytes: 12 });
  assert.equal(ascii.truncated, true);
  assert.equal(ascii.text, "x".repeat(12));

  const emoji = truncateByLimits("🚀".repeat(5), { maxLines: 10, maxBytes: 6 });
  assert.equal(emoji.truncated, true);
  assert.equal(emoji.text, "🚀");
});

test("memory writes tracker: marks newly created memories across agy and gemini without flagging edits or replays", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Work", "hub");
    mkdirSync(repo, { recursive: true });
    const memDir = join(projectsRoot, claudeSlug(repo), "memory");
    mkdirSync(memDir, { recursive: true });
    const existing = join(memDir, "old.md");
    writeFileSync(existing, "---\nname: old\ndescription: \"existing\"\nmetadata:\n  scope: personal\n---\n\nBody.\n");

    assert.equal(memoryPathOf(join(memDir, "MEMORY.md")), null);
    assert.equal(memoryPathOf(join(memDir, ".tmp.md")), null);
    assert.equal(memoryPathOf(existing).file, "old.md");
    assert.deepEqual(readMemoryFrontmatter(
      "---\nname: fresh\ndescription: \"about fresh\"\nmetadata:\n  scope: team\n---\n\nBody.\n",
      "fresh.md",
    ), { file: "fresh.md", name: "fresh", description: "about fresh", scope: "team" });

    const tracker = createMemoryWriteTracker({ cwd: repo, home, projectsRoot });
    tracker.startTurn();

    const freshPath = join(memDir, "fresh.md");
    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "c1", name: "write", input: { file_path: freshPath } }] } });
    writeFileSync(freshPath, "---\nname: fresh\ndescription: \"about fresh\"\nmetadata:\n  scope: team\n---\n\nBody.\n");
    const created = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c1", content: "{}", is_error: false }] } });
    assert.deepEqual(created.tool_use_result, {
      type: "create",
      memory: { file: "fresh.md", name: "fresh", description: "about fresh", scope: "team" },
    });

    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "c2", name: "write", input: { file_path: freshPath } }] } });
    const secondWrite = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c2", content: "{}", is_error: false }] } });
    assert.equal(secondWrite.tool_use_result, undefined, "a second write to the same new file in the same turn does not double-count");

    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "c3", name: "write", input: { file_path: existing } }] } });
    const edited = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c3", content: "{}", is_error: false }] } });
    assert.equal(edited.tool_use_result, undefined, "overwriting an existing memory is not a new creation");

    const geminiFile = join(memDir, "from-gemini.md");
    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "c4", name: "edit", input: { file_path: geminiFile } }] } });
    writeFileSync(geminiFile, "---\nname: from-gemini\ndescription: \"saved by gemini\"\nmetadata:\n  scope: personal\n---\n\nBody.\n");
    const geminiCreated = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c4", content: "", is_error: false }] } });
    assert.equal(geminiCreated.tool_use_result?.type, "create");
    assert.equal(geminiCreated.tool_use_result?.memory?.scope, "personal");

    const failedFile = join(memDir, "failed.md");
    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "c5", name: "write", input: { file_path: failedFile } }] } });
    const failed = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "c5", content: "denied", is_error: true }] } });
    assert.equal(failed.tool_use_result, undefined);

    const replayFile = join(memDir, "replay.md");
    tracker.observe({ type: "assistant", replayed: true, message: { content: [{ type: "tool_use", id: "c6", name: "write", input: { file_path: replayFile } }] } });
    writeFileSync(replayFile, "---\nname: replay\n---\n");
    const replayed = tracker.observe({ type: "user", replayed: true, message: { content: [{ type: "tool_result", tool_use_id: "c6", content: "{}", is_error: false }] } });
    assert.equal(replayed.tool_use_result, undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("memory writes tracker: does not flag edits in a memory folder outside the workspace after a new file lands there", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Work", "hub");
    mkdirSync(repo, { recursive: true });
    const otherDir = join(projectsRoot, "-elsewhere-other", "memory");
    mkdirSync(otherDir, { recursive: true });
    const existing = join(otherDir, "old.md");
    writeFileSync(existing, "---\nname: old\n---\n");

    const tracker = createMemoryWriteTracker({ cwd: repo, home, projectsRoot });
    tracker.startTurn();

    const freshPath = join(otherDir, "fresh.md");
    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "o1", name: "write", input: { file_path: freshPath } }] } });
    writeFileSync(freshPath, "---\nname: fresh\n---\n");
    const created = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "o1", content: "{}", is_error: false }] } });
    assert.equal(created.tool_use_result?.type, "create");

    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "o2", name: "write", input: { file_path: existing } }] } });
    const edited = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "o2", content: "{}", is_error: false }] } });
    assert.equal(edited.tool_use_result, undefined, "an existing memory in a folder first seen mid-turn is not a new creation");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("memory writes tracker: detects the very first memory in a previously nonexistent memory folder", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Work", "fresh-repo");
    mkdirSync(repo, { recursive: true });
    const tracker = createMemoryWriteTracker({ cwd: repo, home, projectsRoot });
    tracker.startTurn();

    const memDir = join(projectsRoot, claudeSlug(repo), "memory");
    const firstFile = join(memDir, "first.md");
    tracker.observe({ type: "assistant", message: { content: [{ type: "tool_use", id: "w1", name: "write", input: { file_path: firstFile } }] } });
    mkdirSync(memDir, { recursive: true });
    writeFileSync(firstFile, "---\nname: first\ndescription: \"first fact\"\nmetadata:\n  scope: personal\n---\n\nBody.\n");
    const result = tracker.observe({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", content: "{}", is_error: false }] } });
    assert.equal(result.tool_use_result?.type, "create");
    assert.equal(result.tool_use_result?.memory?.name, "first");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("antigravity memory: points at the team memory folder the Hive writes, and only when it has an index", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Projects", "team");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const teamMemoryDir = join(root, "state", "team-memory");
    const before = buildAntigravityMemoryPrompt(repo, { home, projectsRoot, teamMemoryDir });
    assert.doesNotMatch(before, /team memory is in/);
    assert.doesNotMatch(before, /\.claude\/team-memory/);
    mkdirSync(teamMemoryDir, { recursive: true });
    writeFileSync(join(teamMemoryDir, "MEMORY.md"), "## Infra\n- [Deploy](deploy.md) — preview\n");
    const after = buildAntigravityMemoryPrompt(repo, { home, projectsRoot, teamMemoryDir });
    assert.ok(after.includes(`The team memory is in \`${teamMemoryDir}\``));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("codex memory: loads personal and team memory indices even when the claude-memories plugin is present", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Projects", "hub");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const wsPlugin = join(repo, ".agents", "plugins", "claude-memories");
    mkdirSync(wsPlugin, { recursive: true });
    writeFileSync(join(wsPlugin, "plugin.json"), '{"name":"claude-memories"}');

    const memDir = join(projectsRoot, claudeSlug(repo), "memory");
    mkdirSync(memDir, { recursive: true });
    writeFileSync(join(memDir, "MEMORY.md"), "- [Local note](local.md) — personal fact\n");

    const legacyTeamDir = join(repo, ".claude", "team-memory");
    mkdirSync(legacyTeamDir, { recursive: true });
    writeFileSync(join(legacyTeamDir, "MEMORY.md"), "## Legacy\n- [Hub rule](hub-rule.md) — from git\n");

    const hiveTeamDir = join(root, "state", "team-memory");
    const withFallback = buildCodexMemoryPrompt(repo, { home, projectsRoot, teamMemoryDir: hiveTeamDir });
    assert.match(withFallback, /- \[Local note\]\(local\.md\) — personal fact/);
    assert.match(withFallback, /# Team Memories/);
    assert.match(withFallback, /- \[Hub rule\]\(hub-rule\.md\) — from git/);
    assert.match(withFallback, /Never write there by hand/);

    mkdirSync(hiveTeamDir, { recursive: true });
    writeFileSync(join(hiveTeamDir, "MEMORY.md"), "## Server\n- [Live rule](live-rule.md) — from server\n");
    const withServerTeam = buildCodexMemoryPrompt(repo, { home, projectsRoot, teamMemoryDir: hiveTeamDir });
    assert.match(withServerTeam, /- \[Live rule\]\(live-rule\.md\) — from server/);
    assert.doesNotMatch(withServerTeam, /- \[Hub rule\]\(hub-rule\.md\) — from git/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("memory writes tracker: tracks codex fileChange edits and shell memory creations", () => {
  const { root, home, projectsRoot } = makeTempHome();
  try {
    const repo = join(home, "Work", "hub");
    mkdirSync(repo, { recursive: true });
    const slug = claudeSlug(repo);
    const memDir = join(projectsRoot, slug, "memory");
    mkdirSync(memDir, { recursive: true });
    const existing = join(memDir, "existing.md");
    writeFileSync(existing, "---\nname: existing\n---\n\nOld.\n");

    const tracker = createMemoryWriteTracker({ cwd: repo, home, projectsRoot });
    tracker.startTurn();

    const patchFile = join(memDir, "codex-patch.md");
    tracker.observe({
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "fc1", name: "edit", input: { file_path: `add ${patchFile}, update ${join(memDir, "MEMORY.md")}` } }] },
    });
    writeFileSync(patchFile, "---\nname: codex-patch\ndescription: \"from apply_patch\"\nmetadata:\n  scope: team\n---\n\nBody.\n");
    writeFileSync(join(memDir, "MEMORY.md"), "- [Codex patch](codex-patch.md) — from apply_patch\n");
    const patched = tracker.observe({
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "fc1", content: "diff", is_error: false }] },
    });
    assert.equal(patched.tool_use_result?.type, "create");
    assert.deepEqual(patched.tool_use_result?.memories, [
      { id: `${slug}/codex-patch.md`, file: "codex-patch.md", name: "codex-patch", description: "from apply_patch", scope: "team" },
    ]);

    const shellFile = join(memDir, "codex-shell.md");
    tracker.observe({
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "sh1", name: "shell", input: { command: `cat <<'EOF' > "${shellFile}"` } }] },
    });
    writeFileSync(shellFile, "---\nname: codex-shell\ndescription: \"from shell\"\nmetadata:\n  scope: personal\n---\n\nBody.\n");
    const shelled = tracker.observe({
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "sh1", content: "", is_error: false }] },
    });
    assert.equal(shelled.tool_use_result?.type, "create");
    assert.deepEqual(shelled.tool_use_result?.memories, [
      { id: `${slug}/codex-shell.md`, file: "codex-shell.md", name: "codex-shell", description: "from shell", scope: "personal" },
    ]);

    tracker.observe({
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "sh2", name: "shell", input: { command: `echo update >> "${existing}"` } }] },
    });
    const editedExisting = tracker.observe({
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "sh2", content: "", is_error: false }] },
    });
    assert.equal(editedExisting.tool_use_result, undefined);

    tracker.observe({
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "sh3", name: "shell", input: { command: "git status" } }] },
    });
    const unrelated = tracker.observe({
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "sh3", content: "", is_error: false }] },
    });
    assert.equal(unrelated.tool_use_result, undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
