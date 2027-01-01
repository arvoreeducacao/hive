import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadLine, freeName, keepInFolder, keepOnTheServer, sizeSay } from "../lib/keep-download.mjs";

function bench() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "keep-")));
  const cwd = join(home, "project");
  const downloads = join(home, "downloads");
  mkdirSync(cwd);
  mkdirSync(downloads);
  const path = join(downloads, "report.csv");
  writeFileSync(path, "a,b");
  return { home, cwd, path };
}

test("a copy lands in the folder of the chat that asked, beside what is already there", async () => {
  const { cwd, path } = bench();
  assert.deepEqual(await keepInFolder({ path, cwd, folder: "docs/files" }), { path: join(cwd, "docs", "files", "report.csv") });
  const again = await keepInFolder({ path, cwd, folder: "docs/files" });
  assert.equal(again.path, join(cwd, "docs", "files", "report (2).csv"));
  assert.equal(readFileSync(again.path, "utf8"), "a,b");
});

test("a folder outside the chat's folder is refused, by name or through a link", async () => {
  const { home, cwd, path } = bench();
  for (const folder of ["..", "../other", "/tmp", join(home, "project-two")]) assert.match((await keepInFolder({ path, cwd, folder })).error, /a folder inside this chat's folder/, folder);
  mkdirSync(join(home, "outside"));
  symlinkSync(join(home, "outside"), join(cwd, "way-out"));
  assert.match((await keepInFolder({ path, cwd, folder: "way-out" })).error, /leads out of this chat's folder/);
  assert.match((await keepInFolder({ path, cwd, folder: "way-out/new/deep" })).error, /leads out of this chat's folder/);
  assert.equal(existsSync(join(home, "outside", "new")), false, "nothing is created on the way to a refusal");
  assert.match((await keepInFolder({ path, cwd: "", folder: "assets" })).error, /no folder to save into/);
});

test("two copies asked at the same time each get a name of their own", async () => {
  const { cwd, path } = bench();
  const kept = await Promise.all(Array.from({ length: 6 }, () => keepInFolder({ path, cwd, folder: "assets" })));
  assert.deepEqual(kept.filter((one) => one.error), []);
  assert.equal(new Set(kept.map((one) => one.path)).size, 6);
});

test("a name held by a link to nowhere is stepped over", async () => {
  const { home, cwd, path } = bench();
  symlinkSync(join(home, "nowhere"), join(cwd, "report.csv"));
  assert.deepEqual(await keepInFolder({ path, cwd, folder: "." }), { path: join(cwd, "report (2).csv") });
  assert.equal(existsSync(join(home, "nowhere")), false);
});

test("a chat on the server gets the file through the door that carries files there", async () => {
  const { path } = bench();
  const sent = [];
  const putFile = async (at, bytes) => { sent.push([at, String(bytes)]); return { path: at }; };
  const kept = await keepOnTheServer({ path, putFile });
  assert.match(kept.path, /report\.csv$/);
  assert.deepEqual(sent, [[kept.path, "a,b"]]);
  assert.deepEqual(await keepOnTheServer({ path, putFile: async () => ({ error: "asleep" }) }), { error: "asleep" });
});

test("a download is one line: the name, how it went, how big and where it is", () => {
  assert.equal(downloadLine({ name: "a.pdf", state: "done", bytes: 2048, path: "/d/a.pdf", from: "https://x.example.com/a" }), "a.pdf — done, 2kB — /d/a.pdf (from https://x.example.com/a)");
  assert.equal(downloadLine({ name: "a.pdf", state: "running", bytes: 1 << 20, total: 4 << 20 }), "a.pdf — still downloading, 1.0MB of 4.0MB");
  assert.equal(downloadLine({ name: "a.pdf", state: "failed", bytes: 0, path: "/d/a.pdf" }), "a.pdf — did not finish, 0B");
  assert.equal(sizeSay(undefined), "0B");
  assert.equal(freeName("/d", "a.pdf", () => false), join("/d", "a.pdf"));
});
