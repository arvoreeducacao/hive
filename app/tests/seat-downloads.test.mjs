import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { join } from "node:path";

const { cleanName, createSeatDownloads, freePath, pageOf } = createRequire(import.meta.url)("../main/seat-downloads.js");

const FOLDER = join("/people", "downloads");

function item(name = "report.csv", { total = 100, url = "https://files.example.com/out/report.csv?key=abc" } = {}) {
  const one = new EventEmitter();
  let got = 0;
  return Object.assign(one, {
    saved: "", cancelled: false,
    getFilename: () => name,
    getURL: () => url,
    getTotalBytes: () => total,
    getReceivedBytes: () => got,
    setSavePath: (path) => { one.saved = path; },
    cancel: () => { one.cancelled = true; one.emit("done", {}, "cancelled"); },
    move: (bytes, state = "progressing") => { got = bytes; one.emit("updated", {}, state); },
    end: (state = "completed") => { got = total; one.emit("done", {}, state); }
  });
}

const contents = (id, url = "https://app.example.com/") => ({ id, getURL: () => url, isDestroyed: () => false });

function desk({ there = [] } = {}) {
  const told = [];
  const opened = [];
  const files = new Set(there);
  let clock = 1000;
  const downloads = createSeatDownloads({
    folder: () => FOLDER,
    tell: (said) => told.push({ ...said }),
    shell: { showItemInFolder: (path) => opened.push(["reveal", path]), openPath: async (path) => { opened.push(["open", path]); return ""; } },
    exists: (path) => files.has(path),
    now: () => clock
  });
  return { ...downloads, told, opened, files, later: (ms) => { clock += ms; } };
}

test("a file lands in Downloads under a clean name, never over another file", () => {
  assert.equal(cleanName("../../etc/pass:wd"), "_.._etc_pass_wd");
  assert.equal(cleanName(".bashrc"), "bashrc");
  assert.equal(cleanName(""), "download");
  const taken = new Set([join(FOLDER, "a.tar"), join(FOLDER, "a (2).tar")]);
  assert.equal(freePath(FOLDER, "a.tar", { exists: (path) => taken.has(path) }), join(FOLDER, "a (3).tar"));
  assert.equal(freePath(FOLDER, "notes", { exists: () => false, taken: new Set([join(FOLDER, "notes")]) }), join(FOLDER, "notes (2)"));
});

test("two downloads of the same name at once never share a path", () => {
  const { take } = desk();
  const first = item();
  const second = item();
  take(first, contents(1));
  take(second, contents(1));
  assert.deepEqual([first.saved, second.saved], [join(FOLDER, "report.csv"), join(FOLDER, "report (2).csv")]);
});

test("the page hears the start, the progress at a calm pace, and how it ended", () => {
  const { take, told, later } = desk();
  const one = item();
  take(one, contents(4));
  one.move(10);
  one.move(20);
  later(300);
  one.move(40);
  one.end();
  assert.deepEqual(told.map(({ state, bytes }) => [state, bytes]), [["running", 0], ["running", 40], ["done", 100]]);
  assert.deepEqual([told[0].wcId, told[0].name, told[0].total], [4, "report.csv", 100]);
  assert.equal(told[0].from, "https://files.example.com/out/report.csv", "the key in the address stays out of what is shown");
  assert.ok(!("item" in told[0]) && !("told" in told[0]));
});

test("a download that breaks says so at once, and one that comes back goes on", () => {
  const { take, told } = desk();
  const one = item();
  take(one, contents(4));
  one.move(10, "interrupted");
  one.move(20);
  one.end("interrupted");
  assert.deepEqual(told.map((said) => said.state), ["running", "failed", "running", "failed"]);
});

test("a window that opened only to download is told apart from a page that offers a file", () => {
  const { take } = desk();
  assert.equal(take(item(), contents(4, "")).fresh, true);
  assert.equal(take(item(), contents(5)).fresh, false);
  assert.equal(take(item(), null).fresh, false);
});

test("the person cancels one on its way, and opens or shows one that is done", async () => {
  const { act, opened, files, take } = desk();
  const going = item("big.zip");
  const { id } = take(going, contents(1));
  assert.match((await act(id, "open")).error, /not there/, "a file on its way is not opened");
  assert.deepEqual(await act(id, "cancel"), { ok: true });
  assert.equal(going.cancelled, true);
  const done = item();
  const kept = take(done, contents(1));
  done.end();
  assert.match((await act(kept.id, "open")).error, /not there anymore/);
  files.add(done.saved);
  await act(kept.id, "open");
  await act(kept.id, "reveal");
  assert.deepEqual(opened, [["open", done.saved], ["reveal", done.saved]]);
  assert.match((await act(kept.id, "delete")).error, /opened, shown or cancelled/);
  assert.match((await act("d999", "open")).error, /not on the list/);
});

test("a page saved as pdf joins the same list", () => {
  const { made, told } = desk();
  const said = made({ path: join(FOLDER, "Plan.pdf"), wcId: 3, bytes: 12 });
  assert.deepEqual([said.name, said.state, said.bytes, said.wcId], ["Plan.pdf", "done", 12, 3]);
  assert.equal(told.length, 1);
});

test("where a file came from never carries what the address holds", () => {
  assert.equal(pageOf("https://a.example.com/x/y?token=1#z"), "https://a.example.com/x/y");
  assert.equal(pageOf("blob:https://a.example.com/123"), "blob:");
  assert.equal(pageOf("data:text/plain,secret"), "data:");
  assert.equal(pageOf("nope"), "");
});
