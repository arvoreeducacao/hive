import assert from "node:assert/strict";
import { test } from "node:test";

import { plainOf, QUOTE_LONGEST, quoteOf, splitQuote, tongueOf, withQuote } from "../phone/quote.mjs";

test("the quote is the words of the message, without its marks", () => {
  assert.equal(plainOf("## Done\n\n- the **search** is [faster](https://example.com)\n- `index` built"), "Done\n\nthe search is faster\nindex built");
  assert.equal(quoteOf("First line.\n\nSecond line."), "First line. Second line.");
});

test("a long message is quoted by its start", () => {
  const quote = quoteOf("word ".repeat(200));
  assert.ok(quote.length <= QUOTE_LONGEST);
  assert.ok(quote.endsWith("…"));
});

test("the chat reads the quote above the answer, and the phone draws the two apart again", () => {
  const sent = withQuote("The new index is running.", "Ship it.\n\nToday.");
  assert.equal(sent, "> The new index is running.\n\nShip it.\n\nToday.");
  assert.deepEqual(splitQuote(sent), { quote: "The new index is running.", text: "Ship it.\n\nToday." });
  assert.equal(withQuote("", "Ship it."), "Ship it.");
});

test("a message that only looks like a quote stays as it was written", () => {
  assert.deepEqual(splitQuote("Is 3 > 2?"), { quote: "", text: "Is 3 > 2?" });
  assert.deepEqual(splitQuote("> one\n> two"), { quote: "", text: "> one\n> two" });
});

test("the message is read aloud in the language it was written in", () => {
  assert.equal(tongueOf("A busca nova já está no ar e não perdeu nada."), "pt-BR");
  assert.equal(tongueOf("The new search is live and it lost nothing."), "en-US");
  assert.equal(tongueOf("42", "pt-BR"), "pt-BR");
});
