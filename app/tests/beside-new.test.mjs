import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

await state();
await views();

const { looksLikeAddress, rowsFor } = await app("beside-new");
const { noteRecent } = await app("web-pane-extras");
const { structPool } = await app("structured-seats");

const titles = (groups) => groups.flatMap((group) => group.rows.map((one) => one.title));

test("an address is told apart from words to search", () => {
  for (const one of ["https://www.figma.com/design/a1", "localhost:3000", "127.0.0.1:6006/story", "example.com", "docs.example.com/guide?x=1"]) assert.equal(looksLikeAddress(one), true, one);
  for (const one of ["agenda", "agenda da semana", "node.js guide", ""]) assert.equal(looksLikeAddress(one), false, one);
});

test("any address opens, whoever made the page", () => {
  const [group] = rowsFor("nobody", "www.figma.com/design/a1", () => {});
  assert.equal(group.rows[0].url, "https://www.figma.com/design/a1");
  assert.equal(group.rows[0].go, true);
});

test("words look in the pages already known before they look on the web", () => {
  noteRecent("https://www.figma.com/design/a1", "Agenda screens");
  const [group] = rowsFor("nobody", "agenda", () => {});
  assert.equal(group.rows[0].url, "https://www.figma.com/design/a1");
  assert.equal(group.rows.at(-1).look, true);
  const [none] = rowsFor("nobody", "zebra", () => {});
  assert.equal(none.rows.length, 1);
  assert.match(none.rows[0].url, /q=zebra$/);
});

test("the links of the chat come first, newest on top and each page once", () => {
  const scroll = document.createElement("div");
  scroll.innerHTML = '<a href="https://example.com/old">Old</a><a href="https://example.com/new">New</a><a href="https://example.com/old/">Old again</a><a href="mailto:x@example.com">Mail</a>';
  structPool.set("linked", { scroll });
  const groups = rowsFor("linked", "", () => {});
  assert.equal(groups[0].key, "chat");
  assert.deepEqual(titles([groups[0]]), ["Old again", "New"]);
  structPool.delete("linked");
});
