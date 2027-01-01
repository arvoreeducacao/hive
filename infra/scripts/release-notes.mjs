import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { mergedPr, prOf, writeNotes } from "../../app/main/update.js";
import { writeNews } from "../../app/main/news.js";

const NEWS_DIR = "app/news";

function git(args) {
  try { return execFileSync("git", args, { encoding: "utf8" }); } catch { return ""; }
}

function entriesInRange(range) {
  const walk = range ? ["--first-parent", range] : ["--first-parent", "-12"];
  const heads = git(["log", ...walk, "--format=%H%x1f%s"]).split("\n").filter(Boolean);
  const entries = [];
  for (const line of heads) {
    const [sha, subject] = line.split("\x1f");
    const pr = mergedPr(subject);
    if (!pr) {
      entries.push({ subject, pr: prOf(subject) });
      continue;
    }
    const branch = git(["log", `${sha}^1..${sha}^2`, "--no-merges", "--format=%s"]).split("\n").filter(Boolean);
    if (!branch.length) entries.push({ subject, pr });
    for (const carried of branch) entries.push({ subject: carried, pr });
  }
  return entries;
}

function readNews(file) {
  const slug = basename(file, ".json");
  const scene = join(NEWS_DIR, `${slug}.html`);
  try {
    return { ...JSON.parse(readFileSync(file, "utf8")), slug, scene: existsSync(scene) ? readFileSync(scene, "utf8") : "" };
  } catch { return null; }
}

function newsInRange(range) {
  if (!range) return [];
  const added = git(["log", "--first-parent", "-m", "--diff-filter=A", "--name-only", "--format=%x1e%s", range, "--", NEWS_DIR]);
  const items = [];
  for (const block of added.split("\x1e").filter((one) => one.trim())) {
    const [subject, ...files] = block.split("\n").filter(Boolean);
    const arrived = files.filter((file) => file.endsWith(".json") && existsSync(file)).map(readNews).filter(Boolean);
    items.push(...arrived.map((one) => ({ ...one, pr: mergedPr(subject) || prOf(subject) })).sort((one, other) => (Number(one.order) || 0) - (Number(other.order) || 0)));
  }
  return items;
}

function main() {
  const since = process.argv[2] || "";
  const known = since ? git(["rev-parse", "--verify", "--quiet", `${since}^{commit}`]).trim() : "";
  const range = known ? `${since}..HEAD` : "";
  const news = writeNews(newsInRange(range));
  process.stdout.write(`${writeNotes(entriesInRange(range))}${news ? `\n${news}\n` : ""}`);
}

if (process.argv[1] && process.argv[1].endsWith("release-notes.mjs")) main();

export { entriesInRange, newsInRange };
