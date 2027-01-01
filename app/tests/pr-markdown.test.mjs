import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { keepReading, plainMarkdown, prMarkdown } = await app("pr-markdown");

const drawn = (text) => {
  const el = document.createElement("div");
  el.innerHTML = prMarkdown(text);
  return el;
};

test("a description reads as markdown: a table, a checklist, a quote and code", () => {
  const el = drawn("## Tests\n\n`agenda.test.ts` compares the two.\n\n| Filter | Time |\n|---|---|\n| open | 2.5 s |\n\n- [x] done\n- [ ] left\n\n> said before\n\n```ts\nconst a = 1;\n```");
  assert.equal(el.querySelector(".md-h").textContent, "Tests");
  assert.equal(el.querySelector("p code").textContent, "agenda.test.ts");
  assert.deepEqual([...el.querySelectorAll("td")].map((one) => one.textContent), ["open", "2.5 s"]);
  assert.deepEqual([...el.querySelectorAll(".md-check")].map((one) => one.checked), [true, false]);
  assert.equal(el.querySelector("blockquote").textContent, "said before");
  assert.equal(el.querySelector("pre").textContent, "const a = 1;");
});

test("what a bot hides from the reader stays hidden, even when the comment never closes", () => {
  assert.equal(drawn("Before\n\n<!-- reviewer-pr-summary:start -->\nAfter\n<!-- reviewer-pr-summary:end -->\n&#8203;").textContent, "BeforeAfter");
  assert.equal(drawn("Before\n\n<!-- cut").textContent, "Before");
});

test("folded parts open one inside the other, with the table of the inner one", () => {
  const el = drawn("<details>\n<summary>Guide</summary>\n\n<details><summary><b>Options</b></summary>\n\n| Option | On |\n|---|---|\n| **Bug** | yes |\n\n</details>\n</details>\n\nEnd");
  const [outer, inner] = el.querySelectorAll("details");
  assert.equal(outer.querySelector("summary").textContent.trim(), "Guide");
  assert.equal(inner.parentElement.closest("details"), outer);
  assert.equal(inner.querySelector("summary b").textContent, "Options");
  assert.equal(inner.querySelector("td b").textContent, "Bug");
  assert.equal(el.lastElementChild.textContent, "End");
});

test("the tags GitHub allows become markdown, and a picture becomes a link with its name", () => {
  assert.equal(plainMarkdown('<h3>Title</h3>one<br>two <kbd>Esc</kbd> <sub>small</sub>'), "\n### Title\none\ntwo `Esc` small");
  const el = drawn('<img alt="the page" src="https://example.com/a.png"> and <a href="https://example.com/b">the <b>other</b></a>');
  assert.deepEqual([...el.querySelectorAll("a")].map((one) => [one.textContent, one.getAttribute("href")]), [["the page", "https://example.com/a.png"], ["the other", "https://example.com/b"]]);
});

test("a tag inside code stays as it was written", () => {
  assert.equal(drawn("use `<details>` and `&nbsp;`").querySelector("code").textContent, "<details>");
  assert.equal(drawn("```html\n<!-- kept -->\n<b>x</b>\n```").querySelector("pre").textContent, "<!-- kept -->\n<b>x</b>");
});

test("a code block ends at a longer fence, and what comes after it is still cleaned", () => {
  const el = drawn("```js\nconst a = 1;\n`````\n\nAfter\n\n<!-- hidden -->\n\n````md\n```js\nb\n```\n````\n\n<!-- hidden too -->\n\nEnd");
  assert.deepEqual([...el.querySelectorAll("pre")].map((one) => one.textContent), ["const a = 1;", "```js\nb\n```"]);
  assert.equal(/hidden/.test(el.textContent), false);
  assert.equal(el.lastElementChild.textContent, "End");
});

test("a code block does not end at a fence of the other mark", () => {
  const el = drawn("```md\n```~~~\n<!-- shown -->\n~~~\n```\n\n<!-- hidden -->End");
  assert.deepEqual([...el.querySelectorAll("pre")].map((one) => one.textContent), ["```~~~\n<!-- shown -->\n~~~"]);
  assert.equal(el.lastElementChild.textContent, "End");
});

test("nothing a PR says becomes live html", () => {
  const el = drawn('<script>alert(1)</script><img src=x onerror="alert(1)"><img src="javascript:alert(1)"><a href="javascript:alert(1)">go</a> &lt;img src=x onerror=alert(1)&gt; &lt;script&gt;alert(1)&lt;/script&gt; <iframe src="https://example.com"></iframe>');
  assert.equal(el.querySelectorAll("script, img, iframe, [onerror]").length, 0);
  assert.equal([...el.querySelectorAll("a")].filter((one) => !one.getAttribute("href").startsWith("https://")).length, 0);
});

test("a repaint keeps the place and the folded parts of the same page, and a new page starts fresh", () => {
  const host = document.createElement("div");
  const paint = () => { host.innerHTML = `<div class="pr-about">${prMarkdown("<details>\n<summary>One</summary>\n\nin\n</details>")}</div>`; };
  keepReading(host, "a#1 about", paint);
  host.querySelector("details").open = true;
  host.querySelector(".pr-about").scrollTop = 40;
  keepReading(host, "a#1 about", paint);
  assert.equal(host.querySelector("details").open, true);
  assert.equal(host.querySelector(".pr-about").scrollTop, 40);
  keepReading(host, "a#2 about", paint);
  assert.equal(host.querySelector("details").open, false);
  assert.equal(host.querySelector(".pr-about").scrollTop, 0);
});
