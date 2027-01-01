import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanPatch } from "../lib/config.mjs";
import { MULTIPLEXER_DEFAULT, cleanMultiplexer } from "../lib/multiplexer.mjs";
import { PT_BR } from "../assets/i18n.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");
const html = readFileSync(join(HERE, "app.html"), "utf8");
const helpers = readFileSync(join(HERE, "src", "app", "pure-helpers.js"), "utf8");
const themes = readFileSync(join(HERE, "src", "app", "themes.js"), "utf8");
const brandFace = readFileSync(join(HERE, "src", "app", "brand-face.js"), "utf8");

test("rex is off until the person turns it on, and the setting takes only tmux or rex", () => {
  assert.equal(MULTIPLEXER_DEFAULT, "tmux");
  const problems = [];
  assert.equal(cleanMultiplexer(undefined, "config", problems), "tmux");
  assert.equal(cleanMultiplexer("rex", "config", problems), "rex");
  assert.equal(cleanMultiplexer("TMUX", "config", problems), "tmux");
  assert.deepEqual(problems, []);
  assert.equal(cleanMultiplexer("auto", "config", problems), "tmux");
  assert.match(problems[0], /multiplexer should be "tmux" or "rex"/);
  assert.equal(cleanPatch({ multiplexer: "rex" }).clean.multiplexer, "rex");
  assert.ok(cleanPatch({ multiplexer: true }).problems.some((one) => /multiplexer should be/.test(one)));
});

test("the server reads the setting and tells the settings what runs now and whether rex is there", () => {
  assert.match(server, /multiplexer: cleanMultiplexer\(raw\.multiplexer, tilde\(CONFIG_FILE\), problems\)/);
  assert.match(server, /multiplexer: raw\.multiplexer !== undefined/);
  assert.match(server, /multiplexer: multiplexerNow\(\)/);
  assert.match(server, /function multiplexerNow\(\) \{\n {2}return \{ running: MULTIPLEXER\.kind, rex: !IS_WINDOWS && Boolean\(findOnPath\("rex", process\.env\.PATH\)\), held: MULTIPLEXER\.held \|\| 0 \};/);
  assert.match(server, /const held = asked === "rex" \? 0 : rexSeatsHeld\(\{ rex: rexFound, session: process\.env\.HIVE_LOCAL_SESSION \|\| "hive-local", env: rexCliEnv\(process\.env\) \}\);/);
});

test("the Experimental tab holds the rex switch and Code Mode, each in its own group", () => {
  assert.match(html, /<button type="button" data-pane="devices">Devices<\/button>\n {6}<button type="button" data-pane="labs">Experimental<\/button>/);
  const start = html.indexOf('<section class="pref-pane" data-pane="labs" hidden>');
  assert.ok(start > 0, "no Experimental tab");
  const pane = html.slice(start, html.indexOf("</section>", start));
  assert.match(pane, /<h3 class="set-head">Rex<\/h3>[\s\S]*data-control="t-rex"/);
  assert.match(pane, /<button class="ghost flip" id="t-rex" type="button"><\/button>/);
  assert.match(pane, /<p class="set-says" id="s-rex-note" role="status" hidden><\/p>/);
  assert.match(pane, /<h3 class="set-head">Code Mode<\/h3>[\s\S]*data-control="t-code-mode"/);
  assert.equal(html.match(/data-control="t-code-mode"/g).length, 1, "Code Mode moved, it is not in two places");
  assert.match(themes, /devices: "Devices", labs: "Experimental" \};/, "the settings menu of the current look has no Experimental entry");
  assert.match(themes, /devices: "i-phone", labs: "i-flask" \};/);
  assert.match(html, /<symbol id="i-flask" viewBox="0 0 16 16">/);
});

test("the switch saves the setting, shows a note only when a restart is due or rex is missing, and stays off without rex", () => {
  assert.match(themes, /\$\("t-rex"\)\.addEventListener\("click", \(\) => setRex\(st\.multiplexer !== "rex"\)\);/);
  assert.match(brandFace, /adoptRex\(r\);/);
  assert.match(helpers, /saveConfig\(\{ multiplexer: st\.multiplexer \}\)/);
  assert.match(helpers, /flip\.disabled = !installed && !on;/);
  assert.match(helpers, /if \(!installed\) return phrase\("Rex is not installed on this machine\."\);/);
  assert.match(helpers, /if \(on && running !== "rex"\) return phrase\("Restart the hive to open chats in Rex\."\);/);
  assert.match(helpers, /if \(!on && running === "rex" && held\) return phrase\("Rex still has chats of this hive open, so the hive stays on Rex\. Close them and restart the hive to go back to tmux\."\);/);
  assert.match(helpers, /if \(!on && running === "rex"\) return phrase\("Restart the hive to go back to tmux\."\);/);
  assert.match(helpers, /note\.hidden = !note\.textContent;/);
});

test("every phrase of the rex switch has portuguese", () => {
  for (const phrase of [
    "Experimental",
    "run chats and terminals in Rex",
    "Chats and terminals on this computer open in the Rex app instead of tmux. Experimental.",
    "On, the Hive opens the chats and terminals of this computer in Rex, so you also see them in the Rex app. It needs the Rex app on a Mac.",
    "A change takes effect the next time the Hive starts. The terminal panel reads the screen a few times a second, because Rex does not stream it yet. Off unless you turn it on.",
    "Rex is not installed on this machine.",
    "Restart the hive to open chats in Rex.",
    "Restart the hive to go back to tmux.",
    "Rex still has chats of this hive open, so the hive stays on Rex. Close them and restart the hive to go back to tmux."
  ]) {
    assert.ok(PT_BR[phrase], `no portuguese for: ${phrase}`);
    assert.ok(html.includes(phrase) || helpers.includes(phrase), `the screen never shows: ${phrase}`);
  }
});
