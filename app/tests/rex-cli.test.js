const { test } = require("node:test");
const assert = require("node:assert");
const { rexCliDirs } = require("../main/rex-cli.js");
const { uniquePath } = require("../main/node-lookup.js");

const HOME = "/Users/someone";
const SERVER_DIR = "/Users/someone/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS";
const APP_DIR = "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS";

function installed(...dirs) {
  const files = new Set(dirs.map((dir) => `${dir}/rex`));
  return (file) => files.has(file);
}

test("a mac without rex adds nothing to the path", () => {
  assert.deepEqual(rexCliDirs({ home: HOME, platform: "darwin", exists: installed() }), []);
});

test("the server copy rex keeps up to date wins over the one inside the app", () => {
  assert.deepEqual(rexCliDirs({ home: HOME, platform: "darwin", exists: installed(SERVER_DIR, APP_DIR) }), [SERVER_DIR]);
});

test("the copy inside the app is used when the server copy is missing", () => {
  assert.deepEqual(rexCliDirs({ home: HOME, platform: "darwin", exists: installed(APP_DIR) }), [APP_DIR]);
});

test("rex in the user's own Applications folder is found", () => {
  const userApp = "/Users/someone/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS";
  assert.deepEqual(rexCliDirs({ home: HOME, platform: "darwin", exists: installed(userApp) }), [userApp]);
});

test("linux and windows never look for rex", () => {
  const everywhere = () => true;
  assert.deepEqual(rexCliDirs({ home: HOME, platform: "linux", exists: everywhere }), []);
  assert.deepEqual(rexCliDirs({ home: HOME, platform: "win32", exists: everywhere }), []);
});

test("the rex folder survives the path join, spaces included, after the login shell", () => {
  const path = uniquePath(["/opt/homebrew/bin:/usr/bin", "/usr/bin:/bin", ...rexCliDirs({ home: HOME, platform: "darwin", exists: installed(SERVER_DIR) })], "darwin");
  assert.deepEqual(path.split(":"), ["/opt/homebrew/bin", "/usr/bin", "/bin", SERVER_DIR]);
});

test("a login shell that already has rex keeps its own folder first and no duplicate", () => {
  const path = uniquePath([`${SERVER_DIR}:/usr/bin`, ...rexCliDirs({ home: HOME, platform: "darwin", exists: installed(SERVER_DIR) })], "darwin");
  assert.deepEqual(path.split(":"), [SERVER_DIR, "/usr/bin"]);
});
