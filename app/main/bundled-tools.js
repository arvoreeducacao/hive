const { existsSync, readFileSync } = require("node:fs");
const { cp, mkdir, readdir, rename, rm, stat, utimes } = require("node:fs/promises");
const { posix, win32 } = require("node:path");
const { uniquePath } = require("./node-lookup.js");

const TOOLS = ["node", "git", "gh", "tmux"];
const WINDOWS_BINS = { node: "", git: "cmd", gh: "bin" };
const APPLE_GIT = "/usr/bin/git";
const OLDEST_NODE = 22;
const OLD_COPY_MS = 30 * 24 * 60 * 60 * 1000;
const SHIPS_AS = /^[0-9a-f]{12}$/;

const pathsOf = (platform) => (platform === "win32" ? win32 : posix);

const binIn = (tool, platform) => (platform === "win32" ? WINDOWS_BINS[tool] : "bin");

function binOf({ root, tool, platform = process.platform }) {
  const inside = binIn(tool, platform);
  return inside === undefined ? "" : pathsOf(platform).join(root, tool, inside);
}

function programOf({ root, tool, platform = process.platform }) {
  const bin = binOf({ root, tool, platform });
  return bin ? pathsOf(platform).join(bin, platform === "win32" ? `${tool}.exe` : tool) : "";
}

function shipped({ root, platform = process.platform, exists = existsSync }) {
  if (!root) return [];
  return TOOLS.filter((tool) => {
    const file = programOf({ root, tool, platform });
    return !!file && exists(file);
  });
}

const isAppleStandIn = ({ tool, at, platform, developerTools }) => tool === "git" && platform === "darwin" && at === APPLE_GIT && !developerTools;

function toolsToLend({ ships, found, platform = process.platform, developerTools = true }) {
  return ships
    .filter((tool) => tool !== "node")
    .map((tool) => ({ tool, first: isAppleStandIn({ tool, at: found[tool], platform, developerTools }) }))
    .filter(({ tool, first }) => first || !found[tool]);
}

function withTools({ path, lent, platform = process.platform }) {
  const bins = (wanted) => lent.filter((one) => one.first === wanted).map((one) => binOf({ root: one.root, tool: one.tool, platform }));
  return uniquePath([...bins(true), path, ...bins(false)], platform);
}

const bashOf = (root) => win32.join(root, "git", "bin", "bash.exe");

const newEnough = (version) => Number((/^v?(\d+)\./.exec(String(version || "").trim()) || ["", 0])[1]) >= OLDEST_NODE;

function shippedAs(root, read = readFileSync) {
  try {
    const said = String(read(posix.join(root, "id"), "utf8")).trim();
    return SHIPS_AS.test(said) ? said : "";
  } catch { return ""; }
}

async function sweepOldCopies({ home, keep, now }) {
  const names = await readdir(home).catch(() => []);
  await Promise.all(names.filter((name) => name !== keep).map(async (name) => {
    const folder = `${home}/${name}`;
    const known = await stat(folder).catch(() => null);
    if (known && now - known.mtimeMs > OLD_COPY_MS) await rm(folder, { recursive: true, force: true }).catch(() => {});
  }));
}

async function placeTool({ root, home, tool, platform = process.platform, pid = process.pid, now = Date.now() }) {
  if (platform === "darwin") return root;
  const id = shippedAs(root);
  if (!id) return root;
  const { join } = pathsOf(platform);
  const placed = join(home, id);
  if (existsSync(programOf({ root: placed, tool, platform }))) {
    await utimes(placed, new Date(now), new Date(now)).catch(() => {});
    return placed;
  }
  const half = join(home, `${id}-${pid}-${tool}`);
  try {
    await mkdir(placed, { recursive: true });
    await cp(join(root, tool), half, { recursive: true, verbatimSymlinks: true });
    await rm(join(placed, tool), { recursive: true, force: true });
    await rename(half, join(placed, tool));
    await sweepOldCopies({ home, keep: id, now });
    return placed;
  } catch {
    await rm(half, { recursive: true, force: true }).catch(() => {});
    return root;
  }
}

module.exports = { TOOLS, APPLE_GIT, OLDEST_NODE, binOf, programOf, shipped, toolsToLend, withTools, bashOf, newEnough, shippedAs, placeTool };
