import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import news from "../../app/main/news.js";

const SCRIPT = fileURLToPath(new URL("../scripts/release-notes.mjs", import.meta.url));
const both = (en, pt) => ({ en, "pt-BR": pt });

function yard() {
  const root = mkdtempSync(join(tmpdir(), "hive-news-"));
  const git = (...args) => {
    const out = spawnSync("git", ["-c", "user.name=ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" });
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  const put = (slug, order, scene) => {
    mkdirSync(join(root, "app/news"), { recursive: true });
    writeFileSync(join(root, "app/news", `${slug}.json`), JSON.stringify({ order, title: both(`Title ${slug}`, `Nome ${slug}`), text: both("What it does.", "O que faz.") }));
    if (scene) writeFileSync(join(root, "app/news", `${slug}.html`), scene);
  };
  const commit = (subject) => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", subject);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  return { put, commit, notesSince: (sha) => spawnSync(process.execPath, [SCRIPT, sha], { cwd: root, encoding: "utf8" }).stdout };
}

test("a release carries the news that landed since the one before it, in their order", () => {
  const repo = yard();
  repo.put("told-before", 0);
  const last = repo.commit("feat: something older (#1)");
  repo.put("second", 1);
  repo.put("first", 0, "<div>drawn</div>");
  repo.commit("feat: two things at once (#2)");
  const body = repo.notesSince(last);
  assert.match(body, /- Two things at once\. \(#2\)/);
  const told = news.newsOf(body);
  assert.deepEqual(told.map((one) => [one.slug, one.pr, one.scene]), [["first", "#2", "<div>drawn</div>"], ["second", "#2", ""]]);
});

test("a release with no news says nothing about news", () => {
  const repo = yard();
  repo.put("told-before", 0);
  const last = repo.commit("feat: something older (#1)");
  repo.commit("fix: a small thing (#3)");
  const body = repo.notesSince(last);
  assert.match(body, /A small thing/);
  assert.doesNotMatch(body, /hive-news/);
});
