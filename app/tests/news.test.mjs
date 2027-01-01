import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import news from "../main/news.js";
import update from "../main/update.js";

const DIR = fileURLToPath(new URL("../news", import.meta.url));
const both = (text) => ({ en: text, "pt-BR": `${text} (pt)` });
const item = (slug, over = {}) => ({ slug, title: both(`Title ${slug}`), text: both("What it does."), words: {}, scene: "", pr: "", ...over });
const release = (sha, day, items) => ({
  tag_name: `hive-2026.12.${day}-${sha}`,
  name: `Hive ${day}`,
  published_at: `2026-12-${day}T12:00:00Z`,
  body: `### new\n- Something from ${day}. (#${day})\n\n${news.writeNews(items)}\n`,
  assets: [{ name: "Hive-arm64.zip", size: 4096 }]
});

test("every piece of news in the repo has its words in both languages and a scene that draws on its own", () => {
  const files = readdirSync(DIR);
  const told = files.filter((name) => name.endsWith(".json"));
  assert.ok(told.length, "app/news lost its files, and this test its subject");
  for (const name of told) {
    const slug = basename(name, ".json");
    const scene = join(DIR, `${slug}.html`);
    assert.ok(existsSync(scene), `${slug} has no drawing`);
    assert.deepEqual(news.newsTrouble(slug, JSON.parse(readFileSync(join(DIR, name), "utf8")), readFileSync(scene, "utf8")), [], slug);
  }
  assert.deepEqual(files.filter((name) => name.endsWith(".html") && !told.includes(name.replace(/\.html$/, ".json"))), [], "a drawing with no words");
});

test("news go out in the body of the release and come back whole", () => {
  const sent = [item("a-thing", { words: { who: both("Ana") }, scene: "<p>{{who}}</p>", pr: "#7" }), item("another")];
  assert.deepEqual(news.newsOf(`### new\n- A thing. (#7)\n\n${news.writeNews(sent)}\n`), sent);
  assert.equal(news.writeNews([]), "");
  assert.deepEqual(news.newsOf("<!-- hive-news bm90IGpzb24= -->"), []);
  assert.deepEqual(news.newsOf(null), []);
});

test("a scene runs no code and brings nothing from outside", () => {
  for (const scene of [
    "<script>1</script>",
    '<div onclick="x()"></div>',
    '<iframe src="data:text/html,x"></iframe>',
    '<img src="https://example.com/a.png" alt="">',
    "<style>.a{background:url(https://example.com/a.png)}</style>",
    '<style>@import "a.css";</style>'
  ]) {
    assert.notEqual(news.sceneTrouble(scene), "", scene);
    assert.equal(news.cleanNews(item("a", { scene })).scene, "", "what arrives with one of these is told in words alone");
  }
  assert.equal(news.sceneTrouble('<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(#a)" d="M0 0"/></svg><img src="data:image/png;base64,AA" alt="">'), "");
});

test("news with a language missing, or a name that is not a slug, stay out", () => {
  assert.equal(news.cleanNews(item("a", { title: { en: "Only here" } })), null);
  assert.equal(news.cleanNews(item("Not A Slug")), null);
  assert.deepEqual(news.newsTrouble("a", { title: both("A"), text: both("B"), words: {} }, "<p>{{who}}</p>"), ['the scene says {{who}} and words has no "who"']);
});

test("whoever is three versions behind reads the news of the three, each one once", () => {
  const releases = [release("dddddddd", 29, [item("fourth"), item("second")]), release("cccccccc", 28, [item("third")]), release("bbbbbbbb", 27, [item("second")]), release("aaaaaaaa", 26, [item("first")])];
  const state = update.updateFromReleases(releases, "aaaaaaaa11111111", "Hive-arm64.zip");
  assert.deepEqual(state.news.map((one) => one.slug), ["fourth", "second", "third"]);
  assert.deepEqual(update.updateFromReleases(releases, "dddddddd11111111", "Hive-arm64.zip").news, []);
});

test("the version that runs knows its own news and the ones before it", () => {
  const releases = [release("cccccccc", 28, [item("third")]), release("bbbbbbbb", 27, [item("second")]), release("aaaaaaaa", 26, [item("first")])];
  assert.deepEqual(update.releaseOf(releases, "bbbbbbbb1111").news.map((one) => one.slug), ["second", "first"]);
});
