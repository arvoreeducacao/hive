import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

await state();
const { durationSays, isMedia, mediaItem, mediaName, mediaSrc, mentionsLifted, splitMedia } = await app("media-face");
const { filesAsMarks } = await app("composer-attachments");

const KEPT = "/home/ana/.hive/shots/panel/files/my3lf2aklx2a";

test("a duration reads as a clock, and an unknown one says nothing", () => {
  assert.deepEqual([0, 0.2, 9.6, 42, 754, 3723].map(durationSays), ["0:00", "0:01", "0:10", "0:42", "12:34", "1:02:03"]);
  assert.deepEqual([Number.NaN, Number.POSITIVE_INFINITY, -1].map(durationSays), ["", "", ""]);
});

test("what was attached is media, and so is a picture, a video, a sound or a PDF; a file of the code is not", () => {
  for (const path of [`${KEPT}/numbers.csv`, "demo/cart.mov", "design/logo.png", "/tmp/plan.pdf", "/workspace/hive/assets/my3lf2aklx2a-notes.docx"]) assert.equal(isMedia(path), true, path);
  for (const path of ["app/server.mjs", "/home/ana/shop/README.md", "app/assets/files.css"]) assert.equal(isMedia(path), false, path);
});

test("the stamp the server puts in a name is not said, and a name that looks like one is kept", () => {
  assert.equal(mediaName("/workspace/hive/assets/my3lf2aklx2a-notes.docx"), "notes.docx");
  assert.equal(mediaName("/tmp/presentation-of-cart.pdf"), "presentation-of-cart.pdf");
});

test("a picture is asked of the picture route and the rest of the attachment one, each on its machine", () => {
  assert.equal(mediaSrc(mediaItem("/tmp/a b.png", { seat: "panel" })), "/api/image?path=%2Ftmp%2Fa+b.png&where=local&name=panel");
  assert.equal(mediaSrc(mediaItem("/tmp/a.mov", { seat: "panel", where: "cloud" })), "/api/attachment?path=%2Ftmp%2Fa.mov&where=cloud&name=panel");
});

test("the raw address leaves the words, and only for what has a picture to show", () => {
  const said = `@${KEPT}/cart.mp4 look at second 10, as in @app/cart.mjs and @"${KEPT}/the plan.pdf"`;
  assert.deepEqual(splitMedia(said), { paths: [`${KEPT}/cart.mp4`, `${KEPT}/the plan.pdf`], text: "look at second 10, as in @app/cart.mjs and" });
  assert.deepEqual(splitMedia("mail ana@shop.test/a.pdf\n\n  kept as it is"), { paths: [], text: "mail ana@shop.test/a.pdf\n\n  kept as it is" });
  assert.equal(mentionsLifted("(@/tmp/a.png)", () => "X"), "(X)");
});

test("a queued message that comes back to the field brings its files as files", () => {
  const held = [];
  const files = { merge: ([[n, one]]) => new Map([[n, held.push(one) + 4]]) };
  assert.equal(filesAsMarks(files, `see @${KEPT}/cart.mp4 and @app/cart.mjs`), "see [File #5] and @app/cart.mjs");
  assert.deepEqual(held, [{ path: `${KEPT}/cart.mp4`, name: "cart.mp4" }]);
});
