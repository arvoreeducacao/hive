const NEWS_LANGUAGES = ["en", "pt-BR"];
const NEWS_KEPT = 6;
const NEWS_BYTES = 80000;
const SCENE_BYTES = 12000;
const NEWS_LINE = /^<!-- hive-news ([A-Za-z0-9+/=]+) -->$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORD = /^[a-z][a-zA-Z0-9]*$/;
const PLACEHOLDER = /\{\{(\w+)\}\}/g;
const RUNS_CODE = /<\s*(?:script|iframe|object|embed|link|meta|base|form)\b|\son[a-z]+\s*=|javascript:/i;
const REACHES_OUT = /url\(\s*["']?(?!data:|#)|@import|https?:|<\s*img\b(?![^>]*\ssrc\s*=\s*["']data:)/i;

const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

function inEveryLanguage(raw) {
  const said = {};
  for (const id of NEWS_LANGUAGES) {
    const text = oneLine(raw?.[id]);
    if (!text) return null;
    said[id] = text;
  }
  return said;
}

function wordsOf(raw) {
  const words = {};
  for (const [key, value] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    const said = WORD.test(key) ? inEveryLanguage(value) : null;
    if (said) words[key] = said;
  }
  return words;
}

function sceneTrouble(scene) {
  if (Buffer.byteLength(scene) > SCENE_BYTES) return `the scene is over ${SCENE_BYTES} bytes`;
  if (RUNS_CODE.test(scene)) return "a scene is markup and css: it runs no code and opens nothing";
  if (REACHES_OUT.test(scene.replace(/xmlns(?::\w+)?="[^"]*"/g, ""))) return "a scene brings nothing from outside: no address, no import, pictures only as data";
  return "";
}

function newsTrouble(slug, raw, scene = "") {
  const found = [];
  if (!SLUG.test(slug)) found.push("the file name is lowercase words joined by hyphens");
  if (!inEveryLanguage(raw?.title)) found.push(`title needs ${NEWS_LANGUAGES.join(" and ")}`);
  if (!inEveryLanguage(raw?.text)) found.push(`text needs ${NEWS_LANGUAGES.join(" and ")}`);
  const words = wordsOf(raw?.words);
  for (const key of Object.keys(raw?.words || {})) if (!words[key]) found.push(`word "${key}" needs ${NEWS_LANGUAGES.join(" and ")}`);
  for (const [, key] of scene.matchAll(PLACEHOLDER)) if (!words[key]) found.push(`the scene says {{${key}}} and words has no "${key}"`);
  if (scene) {
    const why = sceneTrouble(scene);
    if (why) found.push(why);
  }
  return found;
}

function cleanNews(raw) {
  const slug = String(raw?.slug || "");
  const title = inEveryLanguage(raw?.title);
  const text = inEveryLanguage(raw?.text);
  if (!SLUG.test(slug) || !title || !text) return null;
  const scene = String(raw.scene || "");
  const pr = /^#\d+$/.test(String(raw.pr || "")) ? raw.pr : "";
  return { slug, title, text, words: wordsOf(raw.words), scene: scene && !sceneTrouble(scene) ? scene : "", pr };
}

function writeNews(items) {
  const kept = [];
  let size = 0;
  for (const item of (items || []).map(cleanNews).filter(Boolean)) {
    const whole = Buffer.byteLength(JSON.stringify(item));
    const next = size + whole > NEWS_BYTES ? { ...item, scene: "" } : item;
    size += Buffer.byteLength(JSON.stringify(next));
    kept.push(next);
  }
  return kept.length ? `<!-- hive-news ${Buffer.from(JSON.stringify(kept)).toString("base64")} -->` : "";
}

function newsOf(body) {
  const items = [];
  for (const raw of String(body || "").split("\n")) {
    const found = NEWS_LINE.exec(raw.trim());
    if (!found) continue;
    try {
      const read = JSON.parse(Buffer.from(found[1], "base64").toString("utf8"));
      if (Array.isArray(read)) items.push(...read.map(cleanNews).filter(Boolean));
    } catch {}
  }
  return items;
}

function newsIn(releases, limit = NEWS_KEPT) {
  const seen = new Set();
  const items = [];
  for (const release of releases || []) {
    for (const item of newsOf(release?.body)) {
      if (seen.has(item.slug)) continue;
      seen.add(item.slug);
      items.push(item);
    }
  }
  return items.slice(0, limit);
}

module.exports = { NEWS_KEPT, NEWS_LANGUAGES, SCENE_BYTES, cleanNews, newsIn, newsOf, newsTrouble, sceneTrouble, writeNews };
