const { posix } = require("node:path");
const { existsSync } = require("node:fs");

const APP_HELPER = "Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS";

function rexCliCandidates(home) {
  return [
    posix.join(home, "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS"),
    posix.join("/Applications", APP_HELPER),
    posix.join(home, "Applications", APP_HELPER)
  ];
}

function rexCliDirs({ home, platform = process.platform, exists = existsSync }) {
  if (platform !== "darwin" || !home) return [];
  const found = rexCliCandidates(home).find((dir) => exists(posix.join(dir, "rex")));
  return found ? [found] : [];
}

module.exports = { rexCliDirs };
