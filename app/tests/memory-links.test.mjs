import { test } from "node:test";
import assert from "node:assert/strict";
import { linkedMemories, linksIn, withTitles } from "../assets/memory-links.mjs";

const one = (name, over = {}) => ({ file: `${name}.md`, name, title: `The ${name}`, links: [], at: 0, ...over });

test("a text names each memory it points at once, with or without the file ending", () => {
  assert.deepEqual(linksIn("See [[Shipping.md]], [[price|the price]] and [[shipping]]."), ["shipping", "price"]);
  assert.deepEqual(linksIn("a list [1] and [[]]"), []);
  assert.deepEqual(linksIn(null), []);
});

test("the memories it points at come first, then the ones that point at it, newest first", () => {
  const all = [
    one("friday", { links: ["price", "gone", "friday"] }),
    one("price", { at: 1 }),
    one("old", { links: ["friday"], at: 2 }),
    one("new", { links: ["friday"], at: 9 }),
    one("other", { links: ["price"], at: 10 })
  ];
  assert.deepEqual(linkedMemories(all[0], all).map((other) => other.name), ["price", "new", "old"]);
});

test("a link to a memory on the list reads as its title, and any other stays as it was written", () => {
  assert.equal(withTitles("See [[price]] and [[gone]].", [one("price")]), "See The price and [[gone]].");
  assert.equal(withTitles(undefined, []), "");
});
