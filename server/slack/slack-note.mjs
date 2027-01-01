export const ONLY_ATTACHED = "(no text, only what is attached)";

const READ_IT = "Read the thread with your Slack tool (for example get_thread_from_link): it shows what was said before and every file attached in it. To look at a file, download it to this machine with that tool (download_file with an output_path) and open it: an image with your file-reading tool, a video by pulling frames out of it with ffmpeg. If you have no Slack tool that reads it, tell them you could not read the thread instead of guessing.";

const NOBODY_READS = "Nothing you write here reaches them";

const GET_THEM = " — read the thread again with your Slack tool to get them";

const attachedLine = (names, after) => (names.length ? [`(attached to this message: ${names.join(", ")}${after})`] : []);

const named = (person, personId) => `${person || "someone on the team"}${personId ? ` (Slack ID ${personId})` : ""}`;

export function missionForSlack({ text, channelName = "", person = "", personId = "", direct = false, link = "", channel = "", thread = "", attached = [] }) {
  const where = direct ? "a direct message" : `#${channelName || "a channel"}`;
  const who = named(person, personId);
  const place = link || `channel ${channel}, thread ${thread}`;
  const opened = `[slack] That is what ${who} wrote in ${where}, and this chat was opened to answer it. The thread is at ${place}.`;
  const after = direct ? [] : ["Only the messages in the thread that mention the bot come back to this chat; the rest of the conversation stays in Slack."];
  return [
    text,
    ...attachedLine(attached, ""),
    "",
    opened,
    ...after,
    "",
    READ_IT,
    "",
    `${NOBODY_READS}: the only way back is the reply_on_slack tool. Call it when you are done, when you need something only they can answer, and whenever you would otherwise be leaving them in silence.`
  ].join("\n");
}

export function saidOnSlack({ text, person = "", personId = "", attached = [], link = "" }) {
  const who = person || personId ? named(person, personId) : "They";
  const there = link ? `in the thread ${link} — answer with reply_on_slack, to set to that link:` : "in the same thread — answer with reply_on_slack:";
  return [
    `[slack] ${who} said this ${there}`,
    text,
    ...attachedLine(attached, GET_THEM)
  ].join("\n");
}

const OPENED = /^\[slack\] That is what (.+?) wrote in (a direct message|#.+?)(?:, in a thread that was already running)?, and this chat was opened to answer it\.(?: The thread is at (.+)\.)?$/;
const SAID = /^\[slack\] (.+?) said this in (?:the same thread — answer with reply_on_slack|the thread (\S+) — answer with reply_on_slack, to set to that link):$/;
const ATTACHED = /^\(attached to this message: (.+)\)$/;
const NOBODY = new Set(["They", "someone on the team"]);

const nameOf = (who) => {
  const name = who.replace(/ \(Slack ID \w+\)$/, "");
  return NOBODY.has(name) ? "" : name;
};

const linkOf = (place) => (/^https:\/\/\S+$/.test(place || "") ? place : "");

const LETTERS = { "&lt;": "<", "&gt;": ">", "&amp;": "&" };

function readable(text) {
  return String(text)
    .replace(/<(https?:\/\/[^|>\s]+)(?:\|([^>]*))?>/g, (_, url, label) => (!label || label === url || /^https?:/.test(label) ? url : `[${label}](${url})`))
    .replace(/<[@!][\w^]+\|@?([^>]+)>/g, "$1")
    .replace(/<[@!](\w+)>/g, "$1")
    .replace(/<#\w+\|([^>]+)>/g, "#$1")
    .replace(/(^|[\s(>])\*([^*\n]*[^*\s])\*(?=$|[\s.,;:!?)])/g, "$1**$2**")
    .replace(/&(?:lt|gt|amp);/g, (letter) => LETTERS[letter])
    .trim();
}

function wordsAndFiles(lines) {
  const kept = [...lines];
  while (kept.length && !kept.at(-1).trim()) kept.pop();
  const found = ATTACHED.exec(kept.at(-1) || "");
  if (found) kept.pop();
  const names = found ? found[1].replace(GET_THEM, "") : "";
  const text = kept.join("\n").trim();
  return { text: text === ONLY_ATTACHED ? "" : readable(text), files: names ? names.split(", ") : [] };
}

export function readSlackNote(raw) {
  const lines = String(raw ?? "").trim().split(/\r?\n/);
  const said = SAID.exec(lines[0]);
  if (said) return { who: nameOf(said[1]), place: "", direct: false, link: linkOf(said[2]), ...wordsAndFiles(lines.slice(1)) };
  if (!lines.at(-1).startsWith(NOBODY_READS)) return null;
  const at = lines.findLastIndex((line) => OPENED.test(line));
  if (at < 1) return null;
  const [, who, where, place] = OPENED.exec(lines[at]);
  const direct = where === "a direct message";
  return { who: nameOf(who), place: direct || where === "#a channel" ? "" : where, direct, link: linkOf(place), ...wordsAndFiles(lines.slice(0, at)) };
}

export const slackWords = (raw) => {
  const note = readSlackNote(raw);
  return note ? note.text || note.files.join(", ") : String(raw ?? "");
};
