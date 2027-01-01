import { chatKey } from "/assets/archive-search.mjs";
import { clockHM } from "./clock-format.js";
import { BESIDE_ICONS as ICONS, besideModel, part } from "./beside.js";
import { phrase, st } from "./core.js";
import { sayTitle, whenSay } from "./history-place.js";
import { sentence } from "./sentence.js";

const NOTHING_LEFT = Object.freeze({ key: "", waiting: false, asked: [], prs: [], memories: [], by: "", opened: [] });

const MADE_MOST = 8;

const LINE_MOST = 160;

const ASKED_LOOKS = {
  done: { icon: ICONS.done, tone: "good", say: "Already done" },
  refused: { icon: ICONS.refused, say: "Not done" },
  open: { icon: ICONS.open, say: "Still open" }
};

const PR_LOOKS = {
  MERGED: { icon: ICONS.merged, say: "Merged" },
  CLOSED: { icon: ICONS.prClosed, say: "Closed" },
  OPEN: { icon: ICONS.pr, say: "Open now" }
};

const firstLine = (text) => String(text || "").split("\n").map((line) => line.trim()).find(Boolean) || "";

const plainTitle = (title) => String(title || "").replace(/^[a-z]+(\([^)]*\))?!?:\s+/, "");

const shortPaths = (text) => text.replace(/@?(?:\/[^\s/]+){2,}\/([^\s/]+)/g, "$1");

const filesSay = (n) => (n === 1 ? phrase("1 file") : phrase("{n} files", { n }));

function rowOfPr(pr, now) {
  const look = PR_LOOKS[String(pr.state || "").toUpperCase()] || PR_LOOKS.OPEN;
  return {
    key: `pr:${pr.key}`, icon: look.icon, title: plainTitle(pr.title), side: pr.at ? whenSay(pr.at, now) : "",
    said: [phrase(look.say), `${String(pr.repo || "").split("/").pop()}#${pr.number}`, pr.files ? filesSay(pr.files) : ""].filter(Boolean).join(" · "),
    go: { kind: "pr", key: pr.key, url: pr.url }
  };
}

const rowOfMemory = (one, now) => ({ key: `memory:${one.id}`, icon: ICONS.memory, title: one.title, side: one.at ? whenSay(one.at, now) : "", said: sentence(one.said), go: { kind: "memory", id: one.id } });

function rowOfAsked(one, now) {
  const look = ASKED_LOOKS[one.state] || ASKED_LOOKS.open;
  return { key: `asked:${one.key}`, icon: look.icon, tone: look.tone || "", title: one.title, side: one.at ? whenSay(one.at, now) : "", hint: phrase(look.say) };
}

function askedRows(left, messages, now) {
  if (left.asked.length) return left.asked.map((one) => rowOfAsked(one, now));
  return messages.filter((one) => one.mine && !one.from && firstLine(one.text))
    .map((one) => ({ key: `said:${one.key}`, title: shortPaths(firstLine(one.text)).slice(0, LINE_MOST), side: one.stamp ? clockHM(new Date(one.stamp)) : "", go: { kind: "said", at: one.key } }));
}

function kinRows(left, session, now) {
  const seated = (seat) => st.histSessions.find((one) => one.seat === seat && one.where === session.where) || st.histSessions.find((one) => one.seat === seat);
  const row = (seat, said) => {
    const kin = seat && seated(seat);
    return kin && chatKey(kin) !== chatKey(session) ? { key: `chat:${chatKey(kin)}`, icon: ICONS.chat, title: sayTitle(kin), side: whenSay(kin.at, now), said: phrase(said), go: { kind: "chat", key: chatKey(kin) } } : null;
  };
  return [row(left.by, "It opened this chat"), ...left.opened.map((seat) => row(seat, "This chat opened it"))].filter(Boolean);
}

function historyBeside(session, read, now = Date.now()) {
  const key = chatKey(session);
  const left = st.histLeft.key === key ? st.histLeft : { ...NOTHING_LEFT, waiting: true };
  const waiting = left.waiting || read.waiting;
  const kept = waiting ? [] : [
    part(`made:${key}`, phrase("What this chat made"), [...left.prs.map((one) => rowOfPr(one, now)), ...left.memories.map((one) => rowOfMemory(one, now))], { most: MADE_MOST }),
    part(`asked:${key}`, phrase("What you asked"), askedRows(left, read.messages, now), { most: MADE_MOST }),
    part(`kin:${key}`, phrase("Linked chats"), kinRows(left, session, now))
  ];
  return { ...besideModel({ tab: st.histSide, first: phrase("Conversation"), sections: kept, waiting }), none: waiting ? "" : phrase("This chat left nothing to list here.") };
}

export { NOTHING_LEFT, historyBeside };
