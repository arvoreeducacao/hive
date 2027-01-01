import { test } from "node:test";
import assert from "node:assert";
import { mrkdwnHtml, messageHtml, previewOf, emojiOf } from "../assets/slack-text.mjs";

const who = {
  users: { U1: "Clari Brasil", U2: "Marcelle Lima" },
  channels: { C1: "eng-prs" }
};

test("a mention becomes the person's name, not the id", () => {
  assert.match(mrkdwnHtml("oi <@U1>, tudo bem?", who), /<span class="s-at">@Clari Brasil<\/span>/);
  assert.match(mrkdwnHtml("oi <@U9>", who), /<span class="s-at">@U9<\/span>/);
});

test("a channel reference keeps its hash and its name", () => {
  assert.match(mrkdwnHtml("veja <#C1|eng-prs>", who), /<span class="s-at">#eng-prs<\/span>/);
  assert.match(mrkdwnHtml("veja <#C1>", who), /<span class="s-at">#eng-prs<\/span>/);
});

test("a link keeps its label and only http, mailto and tel open", () => {
  assert.match(mrkdwnHtml("<https://x.com/a|texto>", who), /<a href="https:\/\/x\.com\/a"[^>]*>texto<\/a>/);
  assert.match(mrkdwnHtml("<https://y.com>", who), /<a href="https:\/\/y\.com"[^>]*>https:\/\/y\.com<\/a>/);
  const nasty = mrkdwnHtml("<javascript:alert(1)|clique>", who);
  assert.ok(!nasty.includes("<a "), "a javascript: url must not become a link");
});

test("markup and emoji come out as html, not as slack syntax", () => {
  const out = mrkdwnHtml("*forte* _torto_ ~riscado~ `codigo` :eyes:", who);
  assert.match(out, /<b>forte<\/b>/);
  assert.match(out, /<i>torto<\/i>/);
  assert.match(out, /<s>riscado<\/s>/);
  assert.match(out, /<code class="s-code">codigo<\/code>/);
  assert.match(out, /<span class="s-emo">👀<\/span>/);
});

test("a quote and a code block survive as blocks", () => {
  assert.match(mrkdwnHtml("&gt; citando", who), /<blockquote>citando<\/blockquote>/);
  assert.match(mrkdwnHtml("```const a = 1 < 2```", who), /<pre>const a = 1 &lt; 2<\/pre>/);
});

test("nothing a person writes can inject html", () => {
  const out = mrkdwnHtml('<img src=x onerror=alert(1)> "aspas"', who);
  assert.ok(!out.includes("<img"), "a raw tag must stay text");
  assert.match(out, /&lt;img/);
});

test("rich text blocks win over the plain text of the same message", () => {
  const message = {
    text: "ignorado",
    blocks: [{
      type: "rich_text",
      elements: [{
        type: "rich_text_section",
        elements: [
          { type: "text", text: "olha ", style: { bold: true } },
          { type: "user", user_id: "U2" }
        ]
      }]
    }]
  };
  const out = messageHtml(message, who);
  assert.match(out, /<b>olha <\/b>/);
  assert.match(out, /@Marcelle Lima/);
  assert.ok(!out.includes("ignorado"));
});

test("a message with no blocks falls back to its text", () => {
  assert.match(messageHtml({ text: "só texto" }, who), /<p>só texto<\/p>/);
  assert.strictEqual(messageHtml({ text: "" }, who), "");
});

test("the preview is one plain line, with names and without syntax", () => {
  const line = previewOf({ text: ":point_right: <https://gh/pr|PR> para *X* <@U1>\nsegunda linha" }, who);
  assert.strictEqual(line, "👉 PR para X @Clari Brasil segunda linha");
});

test("a message with only files still says something", () => {
  assert.strictEqual(previewOf({ text: "", files: [{ id: "a" }] }, who), "a file");
  assert.strictEqual(previewOf({ text: "", files: [{ id: "a" }, { id: "b" }] }, who), "2 files");
  assert.strictEqual(previewOf({ text: "" }, who), "");
});

test("emoji names resolve, with skin tone only where a hand can carry it", () => {
  assert.strictEqual(emojiOf("white_check_mark"), "✅");
  assert.strictEqual(emojiOf("+1::skin-tone-4"), "👍🏽");
  assert.strictEqual(emojiOf("eyes::skin-tone-4"), "👀");
  assert.strictEqual(emojiOf("a_name_slack_invented"), "");
});

test("an address only the app understands is shown as its words, never as a link to the browser", () => {
  const html = mrkdwnHtml(":point_right: <hive://app/guarda-roupa|*RFC*> para o guarda-roupa", who);
  assert.doesNotMatch(html, /href/);
  assert.match(html, /RFC/);
});

test("a web address leaves for the browser, and a script address is not a link", () => {
  assert.match(mrkdwnHtml("<https://github.com/acme/x/pull/9|PR>", who), /target="_blank"/);
  assert.doesNotMatch(mrkdwnHtml("<javascript:alert(1)|x>", who), /href/);
});
