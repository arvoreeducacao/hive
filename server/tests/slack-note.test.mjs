import { test } from "node:test";
import assert from "node:assert/strict";

import { renderMarkdown } from "../phone/markdown.mjs";
import { missionForSlack, ONLY_ATTACHED, readSlackNote, saidOnSlack, slackWords } from "../slack/slack-note.mjs";

const LINK = "https://example.slack.com/archives/C1/p1000000?thread_ts=1.1&cid=C1";

const opened = (more = {}) => readSlackNote(missionForSlack({ text: "the report is empty", channelName: "support", person: "Marina", personId: "U1", link: LINK, ...more }));
const answered = (more = {}) => readSlackNote(saidOnSlack({ text: "it is the December one", person: "Marina", personId: "U1", ...more }));

test("a chat opened from slack reads back who asked, where, the thread and only their words", () => {
  assert.deepEqual(opened(), { who: "Marina", place: "#support", direct: false, link: LINK, text: "the report is empty", files: [] });
  assert.deepEqual(opened({ direct: true }), { who: "Marina", place: "", direct: true, link: LINK, text: "the report is empty", files: [] });
  assert.equal(opened({ link: "", channel: "C1", thread: "1.1" }).link, "", "a channel id is not a link to click");
  assert.equal(opened({ channelName: "" }).place, "");
  assert.equal(opened({ person: "", personId: "" }).who, "");
});

test("a later message of the thread reads back the same way, with or without its link", () => {
  assert.deepEqual(answered(), { who: "Marina", place: "", direct: false, link: "", text: "it is the December one", files: [] });
  assert.equal(answered({ link: LINK }).link, LINK);
  assert.equal(answered({ person: "", personId: "" }).who, "");
  assert.equal(answered({ text: "first\n\nsecond" }).text, "first\n\nsecond");
});

test("the names of the files leave the words, and a message with only files has no words", () => {
  assert.deepEqual(opened({ attached: ["a.png", "b.pdf"] }).files, ["a.png", "b.pdf"]);
  assert.deepEqual(answered({ attached: ["a.png"] }), { who: "Marina", place: "", direct: false, link: "", text: "it is the December one", files: ["a.png"] });
  const bare = answered({ text: ONLY_ATTACHED, attached: ["a.png", "b.pdf"] });
  assert.equal(bare.text, "");
  assert.equal(slackWords(saidOnSlack({ text: ONLY_ATTACHED, person: "Marina", attached: ["a.png", "b.pdf"] })), "a.png, b.pdf");
});

test("the chats opened before the note carried the thread still read", () => {
  const tail = ["", "Nothing you write here reaches them: the only way back is the reply_on_slack tool."];
  const old = (line) => readSlackNote(["look at this", "", line, ...tail].join("\n"));
  assert.deepEqual(old("[slack] That is what Marina (Slack ID U1) wrote in #support, and this chat was opened to answer it."), { who: "Marina", place: "#support", direct: false, link: "", text: "look at this", files: [] });
  assert.equal(old("[slack] That is what Marina wrote in a direct message, in a thread that was already running, and this chat was opened to answer it.").direct, true);
});

test("slack's own marks become words and links a person reads", () => {
  const read = (text) => answered({ text }).text;
  assert.equal(read("see <https://x.dev/1|the report> and <https://x.dev/2>"), "see [the report](https://x.dev/1) and https://x.dev/2");
  assert.equal(read("<https://x.dev/1|https://x.dev/1>"), "https://x.dev/1");
  assert.equal(read("<@U2|Caio> saw it, <!here> in <#C2|general>"), "Caio saw it, here in #general");
  assert.equal(read("it is *urgent*, 2 * 3 * 4"), "it is **urgent**, 2 * 3 * 4");
  assert.equal(read("&gt; no data\na &amp; b &lt; c"), "> no data\na & b < c");
  assert.equal(read("&amp;gt;"), "&gt;", "an escaped letter is read once");
});

test("html somebody writes in slack is shown as text, never run", () => {
  const drawn = (text) => renderMarkdown(answered({ text }).text);
  for (const text of ["&lt;img src=x onerror=alert(1)&gt;", "<https://x.dev/1|&lt;img src=x onerror=alert(1)&gt;>", "&lt;script&gt;alert(1)&lt;/script&gt;"]) assert.doesNotMatch(drawn(text), /<(img|script)/);
  assert.doesNotMatch(drawn('<https://x.dev/"onmouseover=alert(1)|here>'), /"onmouseover/);
});

test("anything else is not a slack note and stays as it came", () => {
  for (const text of ["", null, undefined, "fix the search", "[slack] is down today", "[hive] message from seat a", `I got this:\n${saidOnSlack({ text: "hi", person: "Marina" })}`]) {
    assert.equal(readSlackNote(text), null);
    assert.equal(slackWords(text), String(text ?? ""));
  }
  const mission = missionForSlack({ text: "the report is empty", channelName: "support", person: "Marina" });
  assert.equal(readSlackNote(`${mission}\nand one more thing from me`), null);
});
