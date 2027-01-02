import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { READ_CEILING, TOGETHER_MAX, createOpenFiles } = createRequire(import.meta.url)("../main/open-files.js");
const { CODE_EXTENSIONS } = createRequire(import.meta.url)("../main/finder.js");
const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
const built = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).build;

const root = mkdtempSync(join(tmpdir(), "hive-open-files-"));
after(() => rmSync(root, { recursive: true, force: true }));
writeFileSync(join(root, "main.py"), "print(1)");
writeFileSync(join(root, "notes.md"), "hello");
mkdirSync(join(root, "site"));

function opener(more = {}) {
  const handed = [];
  const turns = [];
  let count = 0;
  const files = createOpenFiles({ hand: (link) => handed.push(link), later: (run) => { turns.push(run); return turns.length; }, mint: () => `id${++count}`, ...more });
  return { files, handed, turns };
}

test("files opened together arrive together, each with its own path, and the page reads only those", async () => {
  const { files, handed, turns } = opener();
  assert.equal(files.take(join(root, "main.py")), true);
  files.take(join(root, "notes.md"));
  files.take(join(root, "main.py"));
  assert.equal(turns.length, 1, "three events of one double click make one chat");
  await turns[0]();
  assert.deepEqual(handed, [{ kind: "files", asked: { files: [
    { id: "id1", path: join(root, "main.py"), name: "main.py", size: 8, folder: false },
    { id: "id2", path: join(root, "notes.md"), name: "notes.md", size: 5, folder: false }
  ] } }]);
  assert.equal(String(await files.bytesOf("id1")), "print(1)");
  assert.equal(await files.bytesOf("id3"), null);
  assert.equal(await files.bytesOf(join(root, "notes.md")), null);
});

test("a folder goes as a folder, and what is not there opens nothing", async () => {
  const { files, handed, turns } = opener();
  files.take(join(root, "site"));
  files.take(join(root, "gone.js"));
  await turns[0]();
  assert.deepEqual(handed[0].asked.files, [{ id: "", path: join(root, "site"), name: "site", size: 0, folder: true }]);
  files.take(join(root, "gone.js"));
  await turns[1]();
  assert.equal(handed.length, 1);
  assert.equal(files.take("relative.js"), false);
  assert.equal(files.take("/a\0b"), false);
});

test("a file over the ceiling keeps its path and its bytes stay out of the page", async () => {
  const look = async () => ({ isDirectory: () => false, isFile: () => true, size: READ_CEILING + 1 });
  const { files, handed, turns } = opener({ look });
  files.take("/movies/long.mov");
  await turns[0]();
  assert.equal(handed[0].asked.files[0].path, "/movies/long.mov");
  assert.equal(await files.bytesOf("id1"), null);
});

test("a selection of a whole disk stops at the number of files one message takes", async () => {
  const look = async () => ({ isDirectory: () => false, isFile: () => true, size: 1 });
  const { files, handed, turns } = opener({ look });
  const taken = Array.from({ length: TOGETHER_MAX + 40 }, (_, at) => files.take(`/many/${at}.js`)).filter(Boolean);
  await turns[0]();
  assert.equal(taken.length, TOGETHER_MAX);
  assert.equal(handed[0].asked.files.length, TOGETHER_MAX);
  assert.equal(handed[0].asked.tooMany, true, "the page says that some stayed out");
});

test("what arrives while the app is still starting waits in line, and none of it is lost", () => {
  assert.match(main, /if \(!booted\) \{\s*linksWaiting\.push\(link\);/);
  assert.match(main, /for \(const link of linksWaiting\.splice\(0\)\) handLink\(link\);/);
});

test("macOS offers the Hive for any file and folder, and never puts it ahead of the app the person has", () => {
  const types = built.mac.extendInfo.CFBundleDocumentTypes;
  const claimed = types.flatMap((one) => one.LSItemContentTypes || []);
  assert.ok(types.every((one) => one.LSHandlerRank === "Alternate"));
  assert.ok(claimed.includes("public.folder"));
  for (const type of ["public.image", "public.content", "public.text", "public.audiovisual-content", "public.archive"]) assert.ok(claimed.includes(type), `public.data alone is a wildcard, and the Finder leaves a wildcard out of Open With: ${type}`);
  assert.deepEqual(types.find((one) => one.CFBundleTypeExtensions).CFBundleTypeExtensions, CODE_EXTENSIONS, "an extension macOS does not know is offered only by its name");
  assert.match(main, /app\.on\("open-file"/);
  assert.match(main, /files: "hiveOpenFiles"/);
});
