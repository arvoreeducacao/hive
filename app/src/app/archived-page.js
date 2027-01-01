import { markUp } from "/assets/archive-search.mjs";
import { phrase, st } from "./core.js";
import { longWhen, sayTitle, stretchOf, whenSay, whyUnread } from "./history-place.js";
import { lucide } from "./lucide.js";
import { archKey, reviving } from "./mirror.js";

const archivedPage = {};

function forgetPage() {
  Object.assign(archivedPage, { pick: "", read: { key: "", waiting: false, trouble: "", messages: [] }, trouble: { key: "", said: "" } });
}

forgetPage();

const placeOf = (entry) => (entry.where === "cloud" ? "cloud" : "local");

const nameOf = (entry) => sayTitle({ title: entry.title, prompt: "", seat: entry.name });

const agentOf = (entry) => (entry.agent && entry.agent !== "claude" ? entry.agent.charAt(0).toUpperCase() + entry.agent.slice(1) : "");

function folderOf(entry) {
  const cwd = String(entry.cwd || "").replace(/\/+$/, "");
  return !cwd || cwd === st.data?.hub ? "" : cwd.split("/").pop();
}

function rowOf(entry, asked, picked, now) {
  const key = archKey(entry);
  const title = nameOf(entry);
  return { key, on: key === archivedPage.pick, title: markUp(title, asked), when: whenSay(entry.archivedAt, now), picked: picked.has(key), pickSay: phrase("Select “{title}”", { title }) };
}

function groupsOf(found, asked, picked, now) {
  if (asked) return found.length ? [{ key: "found", say: "", rows: found.map((entry) => rowOf(entry, asked, picked, now)) }] : [];
  const held = new Map();
  for (const entry of found) {
    const [key, say] = stretchOf(entry.archivedAt, now);
    if (!held.has(key)) held.set(key, { key, say, rows: [] });
    held.get(key).rows.push(rowOf(entry, asked, picked, now));
  }
  return [...held.values()];
}

function noteOf(read) {
  if (read.trouble) return whyUnread(read.trouble);
  return !read.waiting && !read.messages.length ? phrase("There is no text to show in this chat.") : "";
}

function readOf(entry, now) {
  if (!entry) return null;
  const key = archKey(entry);
  const read = archivedPage.read.key === key ? archivedPage.read : { waiting: true, trouble: "", messages: [] };
  return {
    key, title: nameOf(entry),
    meta: [longWhen(entry.archivedAt, now), folderOf(entry), agentOf(entry), entry.model, placeOf(entry) === "cloud" ? phrase("On the server") : ""].filter(Boolean).join(" · "),
    waiting: read.waiting, note: noteOf(read), messages: read.messages,
    busy: reviving.has(key), trouble: archivedPage.trouble.key === key ? archivedPage.trouble.said : ""
  };
}

function archivedPageModel({ all, found, asked, picked, known }, now = Date.now()) {
  const waiting = !known && !all.length;
  return {
    query: asked, waiting,
    groups: groupsOf(found, asked.trim(), picked, now),
    none: waiting || found.length ? "" : all.length ? phrase("No chat matches your search.") : phrase("No archived chats. A chat you archive comes here."),
    read: readOf(found.find((entry) => archKey(entry) === archivedPage.pick), now),
    bar: picked.size ? { say: picked.size === 1 ? phrase("1 selected") : phrase("{n} selected", { n: picked.size }), keys: [...picked] } : null
  };
}

function whyNotBack(said) {
  if (/no longer be brought back/.test(said)) return phrase("This chat has nothing left to open.");
  return [phrase("Could not open this chat again."), said === "?" ? "" : said].filter(Boolean).join(" ");
}

const chatOf = (entry) => ({ id: entry.id || "", where: placeOf(entry), agent: entry.agent || "claude" });

const archivedWords = () => ({
  title: phrase("Archived chats"), search: phrase("Search"), searchSay: phrase("Search the archived chats"), list: phrase("Archived chats"),
  loadingList: phrase("Loading the archived chats"), loadingChat: phrase("Loading the chat"),
  resume: phrase("Resume chat"), opening: phrase("Opening"), erase: phrase("Delete for good"), clear: phrase("Clear")
});

const ARCHIVED_ICONS = { search: lucide("search") };

export { ARCHIVED_ICONS, archivedPage, archivedPageModel, archivedWords, chatOf, forgetPage, nameOf, placeOf, whyNotBack };
