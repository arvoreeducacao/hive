import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const main = readFileSync(join(HERE, "main.js"), "utf8");

function between(from, to) {
  const start = main.indexOf(from);
  assert.ok(start >= 0, `main.js no longer has ${from}`);
  return main.slice(start, main.indexOf(to, start) + to.length);
}

const page = (name) => ({ isDestroyed: () => false, webContents: { name } });

function handlerWith(home, chats) {
  const mine = between("const isHiveWindow =", ";\n");
  const asked = between("window_.webContents.session.setPermissionRequestHandler(", "\n  });");
  let handler = null;
  home.webContents.session = { setPermissionRequestHandler: (fn) => { handler = fn; } };
  new Function("window_", "seatWindows", `${mine}\n${asked}`)(home, new Map(chats.map((one) => [one.webContents.name, one])));
  return (wc, permission, details) => {
    let answer = null;
    handler(wc, permission, (said) => { answer = said; }, details);
    return answer;
  };
}

test("a video fills the screen in the hive window and in the window of a chat", () => {
  const home = page("home");
  const chat = page("chat");
  const allowed = handlerWith(home, [chat]);
  assert.equal(allowed(home.webContents, "fullscreen", { isMainFrame: true }), true);
  assert.equal(allowed(chat.webContents, "fullscreen", { isMainFrame: true }), true);
});

test("a page a chat drew cannot take the whole screen, and neither can a window that is not of the hive", () => {
  const home = page("home");
  const allowed = handlerWith(home, []);
  assert.equal(allowed(home.webContents, "fullscreen", { isMainFrame: false }), false);
  assert.equal(allowed({ name: "stranger" }, "fullscreen", { isMainFrame: true }), false);
});

test("filling the screen opens no other door: a chat window still gets no microphone", () => {
  const home = page("home");
  const chat = page("chat");
  const allowed = handlerWith(home, [chat]);
  assert.equal(allowed(chat.webContents, "media", { isMainFrame: true }), false);
  assert.equal(allowed(home.webContents, "media", { isMainFrame: true }), true);
  assert.equal(allowed(home.webContents, "geolocation", { isMainFrame: true }), false);
});
