import { linkedMemories } from "/assets/memory-links.mjs";
import { besideModel, part } from "./beside.js";
import { phrase, st } from "./core.js";
import { sayTitle, whenSay } from "./history-place.js";
import { sentence } from "./sentence.js";

const day = (at) => (Number(at) ? whenSay(Number(at), Date.now()) : "");

const rowOfMemory = (one) => ({ key: one.id, title: one.title || one.name, side: day(one.at), said: one.description || one.hook || "", go: { kind: "memory", id: one.id } });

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

export { mineBeside };
