import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../assets/cell.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../app.html", import.meta.url), "utf8");

const bodyOf = (selector) => {
  const at = css.indexOf(`${selector} {`);
  assert.notEqual(at, -1, selector);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
};

test("what stands above the message box is over the conversation, so a press reaches it", () => {
  assert.match(page, /\.sv-scroll \{[^}]*position: absolute; inset: 0;/);
  for (const piece of ["body.look-cell #secret-asks.at-chat", "body.look-cell .cp-toasts.at-chat"]) {
    const rule = bodyOf(piece);
    assert.match(rule, /position: relative;/, piece);
    assert.match(rule, /inset: auto;/, piece);
  }
});

test("the name of a field on the fill card does not look like a button", () => {
  assert.match(bodyOf("body.look-cell #secret-asks .sa-chip"), /border: 0;/);
});
