const { test } = require("node:test");
const assert = require("node:assert");
const { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { APPLE_GIT, bashOf, newEnough, placeTool, programOf, shipped, shippedAs, toolsToLend, withTools } = require("../main/bundled-tools.js");

const MAC = "/Applications/Hive.app/Contents/Resources/tools";
const WIN = "C:\\Users\\maria\\.hive\\tools\\0123456789ab";
const ships = ["node", "git", "gh", "tmux"];
const lent = (options) => toolsToLend({ ships, platform: "darwin", developerTools: true, ...options });

test("a computer with none of the programs borrows every one of them, after what it already has", () => {
  const missing = lent({ found: {} });
  assert.deepEqual(missing.map((one) => one.tool), ["git", "gh", "tmux"], "node is chosen apart, because the server runs on it");
  const path = withTools({ path: "/usr/bin:/bin", lent: missing.map((one) => ({ ...one, root: MAC })), platform: "darwin" });
  assert.equal(path, `/usr/bin:/bin:${MAC}/git/bin:${MAC}/gh/bin:${MAC}/tmux/bin`);
});

test("the person's own programs win, and only the missing one is lent", () => {
  const found = { git: "/opt/homebrew/bin/git", gh: "", tmux: "/opt/homebrew/bin/tmux" };
  assert.deepEqual(lent({ found }), [{ tool: "gh", first: false }]);
  assert.deepEqual(lent({ found: { ...found, gh: "/opt/homebrew/bin/gh" } }), []);
  assert.equal(withTools({ path: "/opt/homebrew/bin", lent: [], platform: "darwin" }), "/opt/homebrew/bin");
});

test("the git macOS keeps only to ask for an install gives its place to ours, and the real one keeps it", () => {
  const found = { git: APPLE_GIT, gh: "/opt/homebrew/bin/gh", tmux: "/opt/homebrew/bin/tmux" };
  assert.deepEqual(lent({ found }), []);
  const standIn = lent({ found, developerTools: false });
  assert.deepEqual(standIn, [{ tool: "git", first: true }]);
  assert.equal(withTools({ path: "/usr/bin:/bin", lent: [{ ...standIn[0], root: MAC }], platform: "darwin" }), `${MAC}/git/bin:/usr/bin:/bin`);
  assert.deepEqual(toolsToLend({ ships, found, platform: "linux", developerTools: false }), []);
});

test("each system finds the programs where its own builds keep them", () => {
  assert.equal(programOf({ root: MAC, tool: "node", platform: "darwin" }), `${MAC}/node/bin/node`);
  assert.equal(programOf({ root: WIN, tool: "node", platform: "win32" }), `${WIN}\\node\\node.exe`);
  assert.equal(programOf({ root: WIN, tool: "git", platform: "win32" }), `${WIN}\\git\\cmd\\git.exe`);
  assert.equal(programOf({ root: WIN, tool: "tmux", platform: "win32" }), "", "Windows runs the chats without tmux");
  assert.equal(bashOf(WIN), `${WIN}\\git\\bin\\bash.exe`);
  assert.equal(withTools({ path: "C:\\Windows", lent: [{ tool: "gh", first: false, root: WIN }], platform: "win32" }), `C:\\Windows;${WIN}\\gh\\bin`);
  assert.deepEqual(shipped({ root: WIN, platform: "win32", exists: (file) => !file.includes("gh") }), ["node", "git"]);
  assert.deepEqual(shipped({ root: "", platform: "darwin", exists: () => true }), []);
});

test("a node too old for the server is not used by it when the app carries a newer one", () => {
  assert.equal(newEnough("v22.24.0"), true);
  assert.equal(newEnough("v26.1.0"), true);
  assert.equal(newEnough("v18.20.4"), false);
  assert.equal(newEnough(""), false);
});

function carried(id = "0123456789ab") {
  const at = mkdtempSync(join(tmpdir(), "hive-carried-"));
  const root = join(at, "app", "tools");
  mkdirSync(join(root, "git", "bin"), { recursive: true });
  mkdirSync(join(root, "git", "libexec"), { recursive: true });
  writeFileSync(join(root, "git", "bin", "git"), "#!/bin/sh\necho ours\n");
  chmodSync(join(root, "git", "bin", "git"), 0o755);
  symlinkSync("../bin/git", join(root, "git", "libexec", "git-add"));
  writeFileSync(join(root, "id"), `${id}\n`);
  return { at, root, home: join(at, "hive", "tools") };
}

test("outside macOS a lent program is copied to the hive's own folder, because the app that carries it can leave while a chat still runs", { skip: process.platform === "win32" }, async () => {
  const { at, root, home } = carried();
  try {
    assert.equal(shippedAs(root), "0123456789ab");
    const placed = await placeTool({ root, home, tool: "git", platform: "linux" });
    assert.equal(placed, join(home, "0123456789ab"));
    assert.equal(readFileSync(join(placed, "git", "libexec", "git-add"), "utf8"), "#!/bin/sh\necho ours\n", "its links still point inside the copy");
    rmSync(join(at, "app"), { recursive: true });
    assert.ok(existsSync(programOf({ root: placed, tool: "git", platform: "linux" })));
    assert.deepEqual(readdirSync(home), ["0123456789ab"], "nothing half done stays behind");
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});

test("a new version of the programs is copied next to the last one, and one nobody took for a month leaves", { skip: process.platform === "win32" }, async () => {
  const { at, root, home } = carried();
  try {
    for (const [name, days] of [["aaaaaaaaaaaa", 2], ["bbbbbbbbbbbb", 45]]) {
      mkdirSync(join(home, name), { recursive: true });
      const when = new Date(Date.now() - days * 86400000);
      utimesSync(join(home, name), when, when);
    }
    await placeTool({ root, home, tool: "git", platform: "linux" });
    assert.deepEqual(readdirSync(home).sort(), ["0123456789ab", "aaaaaaaaaaaa"]);
    const long = new Date(Date.now() - 45 * 86400000);
    utimesSync(join(home, "0123456789ab"), long, long);
    await placeTool({ root, home, tool: "git", platform: "linux" });
    assert.ok(Date.now() - statSync(join(home, "0123456789ab")).mtimeMs < 86400000, "the month counts from the last time the app used it, so a chat that is still open keeps its copy");
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});

test("a copy that fails leaves the app's own in use, and macOS always runs them from the app", async () => {
  const { at, root } = carried();
  try {
    writeFileSync(join(at, "a-file"), "");
    assert.equal(await placeTool({ root, home: join(at, "a-file", "tools"), tool: "git", platform: "linux" }), root);
    assert.equal(await placeTool({ root, home: join(at, "nowhere"), tool: "git", platform: "darwin" }), root);
    assert.equal(existsSync(join(at, "nowhere")), false);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});

test("the build puts the programs where the app looks for them", () => {
  const { build } = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));
  assert.ok(build.extraResources.some((one) => one.from === ".tools/${os}-${arch}" && one.to === "tools"));
  assert.match(readFileSync(join(__dirname, "..", "main.js"), "utf8"), /process\.resourcesPath \|\| HERE, "tools"/);
});
