import { linkedMemories, linksIn } from "/assets/memory-links.mjs";
import { besideModel, part } from "./beside.js";
import { phrase, st } from "./core.js";
import { sayTitle, whenSay } from "./history-place.js";
import { sentence } from "./sentence.js";

const CHANGE_SAYS = { added: "Added by {who}", edited: "Edited by {who}", deleted: "Deleted by {who}" };

const day = (at) => (Number(at) ? whenSay(Number(at), Date.now()) : "");

const rowOfMemory = (one) => ({ key: one.id, title: one.title || one.name, side: day(one.at), said: one.description || one.hook || "", go: { kind: "memory", id: one.id } });

const rowOfTeam = (one) => ({ key: one.file, title: one.title || one.name, side: day(one.at), said: one.description || one.hook || "", go: { kind: "team", file: one.file } });

const fact = (key, title, side, hint = "") => (side ? { key, title, side, hint } : null);

function mineBeside(one, { folder, type }) {
  const near = (st.mem.mine?.memories || []).filter((other) => other.project === one.project);
  const linked = linkedMemories(one, near);
  const held = new Set([one, ...linked].map((other) => other.id));
  const together = one.origin ? near.filter((other) => other.origin === one.origin && !held.has(other.id)) : [];
  const chat = one.origin ? st.mem.chats[one.origin] : null;
  return besideModel({
    tab: st.mem.side, first: phrase("Text"),
    sections: [
      part(`linked:${one.id}`, phrase("Linked to this one"), linked.map(rowOfMemory)),
      part(`together:${one.id}`, phrase("Written in the same chat"), together.map(rowOfMemory)),
      part(`from:${one.id}`, phrase("Where it came from"), [
        chat ? { key: "chat", title: sayTitle(chat), side: day(chat.at), said: phrase("The chat that wrote this memory"), go: { kind: "chat", key: `${chat.where}/${chat.id}` } } : null,
        fact("changed", phrase("Last change"), day(one.at)),
        fact("folder", phrase("Folder"), folder, one.file),
        fact("type", phrase("Kind"), sentence(type))
      ].filter(Boolean), { count: 0 })
    ]
  });
}

const changesOf = (file) => (st.mem.history?.history || []).filter((one) => one.file === file);

const rowOfChange = (one) => ({ key: one.id, title: phrase(CHANGE_SAYS[one.change] || CHANGE_SAYS.edited, { who: one.authorName || phrase("someone") }), side: day(one.at), go: { kind: "entry", id: one.id } });

function teamBeside(one, { type }) {
  const all = (st.mem.team?.memories || []).map((other) => ({ ...other, links: linksIn(other.body) }));
  const mine = all.find((other) => other.file === one.file);
  const changes = changesOf(one.file);
  return besideModel({
    tab: st.mem.side, first: phrase("Text"),
    sections: [
      part(`linked:${one.file}`, phrase("Linked to this one"), linkedMemories(mine, all).map(rowOfTeam)),
      part(`changes:${one.file}`, phrase("Changes"), changes.map(rowOfChange)),
      part(`from:${one.file}`, phrase("Where it came from"), [
        fact("who", phrase("Last change by"), one.authorName || ""),
        fact("changed", phrase("Last change"), day(one.at)),
        fact("type", phrase("Kind"), sentence(type)),
        fact("file", phrase("File"), one.file)
      ].filter(Boolean), { count: 0 })
    ]
  });
}

function changeBeside(entry) {
  const now = (st.mem.team?.memories || []).find((one) => one.file === entry.file);
  return besideModel({
    tab: st.mem.side, first: phrase("Change"),
    sections: [
      part(`now:${entry.id}`, phrase("How it is today"), now ? [rowOfTeam(now)] : [], { count: 0 }),
      part(`changes:${entry.id}`, phrase("Other changes to it"), changesOf(entry.file).filter((one) => one.id !== entry.id).map(rowOfChange))
    ]
  });
}

export { changeBeside, mineBeside, teamBeside };
