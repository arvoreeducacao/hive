import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const assets = join(app, "assets");
const sheets = [
  ["app.html", [...readFileSync(join(app, "app.html"), "utf8").matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n")],
  ...readdirSync(assets).filter((f) => f.endsWith(".css")).map((f) => [f, readFileSync(join(assets, f), "utf8")]),
  ...readdirSync(assets, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => readdirSync(join(assets, d.name)).filter((f) => f.endsWith(".css")).map((f) => [`${d.name}/${f}`, readFileSync(join(assets, d.name, f), "utf8")]))
];

function rules(css) {
  const out = [];
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (selector.trim().startsWith("@")) continue;
    for (const one of split(selector)) out.push([one, body]);
  }
  return out;
}

function split(selector) {
  const out = [];
  let depth = 0;
  let now = "";
  for (const c of selector) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === "," && depth === 0) { out.push(now.trim()); now = ""; }
    else now += c;
  }
  if (now.trim()) out.push(now.trim());
  return out;
}

function subjectOf(selector) {
  let depth = 0;
  let last = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && (c === " " || c === ">" || c === "+" || c === "~")) last = i + 1;
  }
  return selector.slice(last).trim();
}

const CHANGES_OFTEN = /\.(focused|typing|open|composer-ready|on)(?![\w-])|\[data-state/;
const ANY_ELEMENT = (subject) => {
  const bare = subject.replace(/::?(before|after)$/, "");
  return bare === "*" || /^(:not\([^()]*\))+$/.test(bare);
};

test("no rule reaches every element under a chat whose focus, typing or state keeps changing", () => {
  const found = [];
  for (const [file, css] of sheets) {
    for (const [selector] of rules(css)) {
      const subject = subjectOf(selector);
      if (!ANY_ELEMENT(subject)) continue;
      if (CHANGES_OFTEN.test(selector.slice(0, selector.length - subject.length))) found.push(`${file}: ${selector}`);
    }
  }
  assert.deepEqual(found, [], "each of these restyles the whole conversation every time that class flips: aim at one element or move the flip into a class set only when it matters");
});

const FLIPS_EVERY_TURN = /\.(focused|typing|composer-ready)(?![\w-])|\[data-state/;
const KEPT_ON_THE_TILE = new Set(sheets.flatMap(([, css]) => [...css.matchAll(/@property\s+(--[\w-]+)\s*\{[^}]*inherits:\s*false/g)].map((m) => m[1])));

test("no colour that follows the focus or the state of a chat is set on the whole chat", () => {
  const found = [];
  for (const [file, css] of sheets) {
    for (const [selector, body] of rules(css)) {
      const subject = subjectOf(selector);
      if (!/\.tile(?![\w-])/.test(subject) || !FLIPS_EVERY_TURN.test(subject)) continue;
      const inherited = [...body.matchAll(/(?:^|;)\s*(--[\w-]+)\s*:/g)].map((m) => m[1]).filter((name) => !KEPT_ON_THE_TILE.has(name));
      if (inherited.length) found.push(`${file}: ${selector} (${inherited.join(", ")})`);
    }
  }
  assert.deepEqual(found, [], "a variable set on the tile is inherited by every message in it, so a change of focus or state restyles the whole conversation: set it on the element that reads it, or register it with inherits: false when only the tile reads it");
});

test("the room a chat keeps under its last line stays on the scroll, so a composer that grows restyles none of the messages", () => {
  for (const name of ["--sv-fade", "--sv-air"]) assert.ok(KEPT_ON_THE_TILE.has(name), `${name} is rewritten on the scroll each time the composer changes height: register it with inherits: false`);
});

const EVERYWHERE_IN_A_CHAT = /^(span|div|p|a|code|li)(?![\w-])/;

test("a focus move never restyles every span, paragraph or link in a chat", () => {
  const found = [];
  for (const [file, css] of sheets) {
    for (const [selector] of rules(css)) {
      const subject = subjectOf(selector);
      if (!EVERYWHERE_IN_A_CHAT.test(subject) || /[.#[]/.test(subject.replace(/\([^()]*\)/g, ""))) continue;
      if (/\.focused(?![\w-])/.test(selector.slice(0, selector.length - subject.length))) found.push(`${file}: ${selector}`);
    }
  }
  assert.deepEqual(found, [], "the browser marks every element of that tag in the chat each time the focus moves: give the element a class, or set a variable on its parent and read it here");
});

const MANY_IN_THE_WINDOW = /^(span|div|p|a|code|li|b|strong|svg|button)(?![\w-])/;

const reachesTheWindow = (selector) => {
  const subject = subjectOf(selector);
  if (!selector.slice(0, selector.length - subject.length).includes(":has(")) return false;
  return ANY_ELEMENT(subject) || (MANY_IN_THE_WINDOW.test(subject) && !/[.#[]/.test(subject.replace(/\([^()]*\)/g, "")));
};

test("no rule that watches its content with :has() reaches every element of a tag", () => {
  const found = sheets.flatMap(([file, css]) => rules(css).filter(([selector]) => reachesTheWindow(selector)).map(([selector]) => `${file}: ${selector}`));
  assert.deepEqual(found, [], "every word that streams in would restyle the whole window: set a class on the parent when the content arrives, or name the element by its class");
  assert.equal(reachesTheWindow(".tile.spawning:has(.cell-opening) .side > :not(.t-head)"), true);
  assert.equal(reachesTheWindow(".rt-svc:has(.rt-svc-flip.on) > svg"), true);
  assert.equal(reachesTheWindow("body:has(#hud:not([hidden])) #rail"), false);
});

test("the mark of a chat at work turns by transform, which the page does not repaint", () => {
  const css = sheets.find(([file]) => file === "cell.css")[1];
  const turn = css.split("\n").find((line) => line.startsWith("@keyframes cell-orbit"));
  assert.match(turn, /transform: translate/);
  assert.doesNotMatch(css, /offset-(path|distance)/);
});

const ENDS_ON_ITS_OWN = new Set(["nc-drift", "cp-type", "kp-turn", "cell-sheen", "cell-drift", "bd-run", "bd-call"]);

test("a mark that stays on the screen moves in steps, or the window is drawn again sixty times a second", () => {
  const found = sheets.filter(([file]) => file.startsWith("cell")).flatMap(([file, css]) => [...css.matchAll(/animation:\s*([a-z-]+)([^;}]*\binfinite\b[^;}]*)/g)]
    .filter(([, name, rest]) => !ENDS_ON_ITS_OWN.has(name) && !/\bstep/.test(rest))
    .map(([, name]) => `${file}: ${name}`));
  assert.deepEqual(found, [], "give it steps() and put it on the beat in beat.js, or make it end");
});

test("the turning mark moves thirty times a second: no jumps for the eye, and the screen rests between two moves", () => {
  const css = sheets.find(([file]) => file === "cell.css")[1];
  const [, seconds, pieces] = /animation: cell-orbit ([\d.]+)s steps\((\d+)\) infinite/.exec(css).map(Number);
  const turn = css.split("\n").find((line) => line.startsWith("@keyframes cell-orbit"));
  assert.equal(Math.round((turn.match(/transform:/g).length * pieces) / seconds), 30);
});
