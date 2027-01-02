import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { CODE_EXTENSIONS, WORKFLOW, bundleIdIn, createFinder, plistOf } = createRequire(import.meta.url)("../main/finder.js");

const root = mkdtempSync(join(tmpdir(), "hive-finder-"));
after(() => rmSync(root, { recursive: true, force: true }));

let seq = 0;

function finderWith(answer = () => ({ before: {}, taken: 1 })) {
  const home = join(root, `home${++seq}`);
  const ran = [];
  const run = async (command, args) => {
    ran.push([command, args]);
    return command.endsWith("osascript") ? JSON.stringify(answer(JSON.parse(args.at(-1)))) : "";
  };
  return { ran, hiveHome: join(home, ".hive"), service: join(home, "Library", "Services", WORKFLOW), finder: createFinder({ bundle: "dev.example.hive", hiveHome: join(home, ".hive"), userHome: home, run }) };
}

test("pictures, pages, sheets and movies keep the app the person has", () => {
  for (const extension of ["png", "jpg", "svg", "pdf", "html", "csv", "txt", "mts", "mov", "command", "plist", "log"]) assert.ok(!CODE_EXTENSIONS.includes(extension), extension);
  for (const extension of ["js", "ts", "tsx", "py", "ex", "go", "json", "md", "yml", "sql"]) assert.ok(CODE_EXTENSIONS.includes(extension), extension);
  assert.equal(new Set(CODE_EXTENSIONS).size, CODE_EXTENSIONS.length);
});

test("turning code on remembers the app each type had, and turning it off gives it back", async () => {
  const { ran, finder, hiveHome } = finderWith((asked) => (asked.on ? { before: { "public.python-script": "org.example.editor" }, taken: 1 } : { before: {}, taken: 0 }));
  assert.deepEqual(finder.now(), { code: false, folders: false });
  assert.deepEqual(await finder.set("code", true), { ok: true, now: { code: true, folders: false } });
  assert.deepEqual(JSON.parse(readFileSync(join(hiveHome, "finder.json"), "utf8")).before, { "public.python-script": "org.example.editor" });
  assert.deepEqual(await finder.set("code", false), { ok: true, now: { code: false, folders: false } });
  const last = JSON.parse(ran.at(-1)[1].at(-1));
  assert.equal(last.on, false);
  assert.deepEqual(last.before, { "public.python-script": "org.example.editor" });
});

test("when macOS refuses, the switch stays where it was and says why", async () => {
  const { finder } = finderWith(() => ({ before: {}, taken: 0 }));
  const said = await finder.set("code", true);
  assert.equal(said.ok, false);
  assert.match(said.error, /kept the apps/);
  assert.equal(said.now.code, false);
  assert.equal((await finder.set("other", true)).ok, false);
});

test("the item of the folder menu is written in the words of the person, opens this app, and goes away whole", async () => {
  const { finder, service } = finderWith();
  const said = await finder.set("folders", true, "  Novo chat do Hive <aqui>  ");
  assert.deepEqual(said, { ok: true, now: { code: false, folders: true } });
  const info = readFileSync(join(service, "Contents", "Info.plist"), "utf8");
  assert.match(info, /<string>Novo chat do Hive &lt;aqui&gt;<\/string>/);
  assert.match(info, /<string>public\.folder<\/string>/);
  assert.doesNotMatch(info, /NSIconName/, "with an icon it is a Quick Action, and macOS 26 hides a new one until the person turns it on");
  assert.match(readFileSync(join(service, "Contents", "document.wflow"), "utf8"), /\/usr\/bin\/open -b dev\.example\.hive "\$@"/);
  await finder.set("folders", false);
  assert.equal(existsSync(service), false);
});

test("the id of the app comes from its own Info.plist, and only when it is an id", () => {
  assert.equal(bundleIdIn("<key>CFBundleIdentifier</key>\n\t<string>dev.example.hive</string>"), "dev.example.hive");
  assert.equal(bundleIdIn('<key>CFBundleIdentifier</key><string>a"; rm -rf ~</string>'), "");
  assert.equal(bundleIdIn(""), "");
  assert.match(plistOf({ a: [1, true, "x & y"] }), /<dict><key>a<\/key><array><integer>1<\/integer><true\/><string>x &amp; y<\/string><\/array><\/dict>/);
});
