import { phrase } from "/assets/i18n.mjs";

const PERSON_CHAT = /^([a-z0-9][a-z0-9-]{0,40})\/([A-Za-z0-9._-]{1,80})$/;

const ABOUT_CONNECTION = /^\[connection (open|refused|closed)\] ([a-z0-9-]*)/;

const REFUSALS = [
  [/did not answer, so nobody/, "The server is not answering, so nobody can be reached now."],
  [/must not leave this machine/, "This looks like it carries a password, a key or someone's personal number. Take it out and try again."],
  [/not waiting anymore/, "This request is not waiting anymore."],
  [/already closed/, "This connection is already over."],
  [/chat is not open here/, "That chat is not open anymore. Pick another one."],
  [/requests of yours to answer/, "This person already has other requests of yours to answer. Wait for those first."],
  [/did not reach|could not reach|could not be told/, "The other Hive did not answer. Try again in a moment."],
  [/did not take the first message/, "The chat you picked did not take the message. Pick another one or try again."],
  [/only an open chat/, "Only an open chat can connect to someone else's."],
  [/has not accepted the connection yet/, "They have not accepted the connection yet."],
  [/no open connection to|connection is not open/, "The chats are not connected anymore."],
  [/characters and a connection carries/, "The message was too long to leave."],
  [/in the last hour/, "Too many messages left in the last hour. This one stayed here."],
  [/holds too many connections/, "This Hive already has too many connections. End one and try again."],
  [/app is not open on this machine/, "This chat did not find the Hive open on this machine."],
  [/not a link I can read|not point at a join|link carries no/, "This is not a whole invite link. Copy it again and paste it here."],
  [/invite was already used/, "This invite was already used. Ask for a new one."],
  [/invite has expired|no invite by that token/, "This invite is not valid anymore. Ask for a new one."],
  [/invite is this server's own/, "This invite is yours. Send it to the person you want to bring in."],
  [/key the link did not promise/, "The server behind this invite is not the one the link names. Do not use it."],
  [/no address to invite/, "Your server has no address that others can reach, so it cannot invite anyone yet."],
  [/^(that link would not open|no invite came out|that invite would not go|that peer would not go)$/, "The Hive did not take it. Try again."]
];

const sayRefusal = (raw) => { const known = REFUSALS.find(([shape]) => shape.test(String(raw || ""))); return known ? phrase(known[1]) : String(raw || ""); };

const INVITE_OVER = /invite was already used|invite has expired|no invite by that token|invite is this server's own|key the link did not promise/;

const inviteIsOver = (raw) => INVITE_OVER.test(String(raw || ""));

let held = [];

function holdBonds(rows) {
  held = rows;
}

const plain = (text) => String(text).replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`);

const words = (slug) => String(slug || "").replace(/[-_.]+/g, " ").trim();

const personLabel = (dev) => words(dev).split(" ").map((one) => one.charAt(0).toUpperCase() + one.slice(1)).join(" ") || phrase("someone");

const chatWords = (name) => { const said = words(name); return said.charAt(0).toUpperCase() + said.slice(1); };

const personFaceHtml = (dev) => `<span class="bond-face" data-tone="${[...String(dev)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 4}" aria-hidden="true">${plain(personLabel(dev).charAt(0))}</span>`;

function personChatOf(from) {
  const found = PERSON_CHAT.exec(String(from || ""));
  if (!found) return null;
  const bond = held.find((one) => one.handle === from);
  return { dev: found[1], name: personLabel(found[1]), chat: bond?.title || (found[2] === "connection" ? "" : chatWords(found[2])) };
}

function connectionNoteOf(from, text) {
  const who = personChatOf(from);
  const about = who && ABOUT_CONNECTION.exec(String(text || ""));
  if (!about) return "";
  const why = /Reason: ([^.]+)\./.exec(text)?.[1] || "";
  if (about[1] === "open") return phrase("{who} accepted. The chats are connected.", { who: who.name });
  if (about[1] === "refused") return why === "nobody answered in a day" ? phrase("{who} did not answer in a day.", { who: who.name }) : phrase("{who} did not accept the connection.", { who: who.name });
  return phrase("The connection with {who} is over.", { who: who.name });
}

export { connectionNoteOf, holdBonds, inviteIsOver, personChatOf, personFaceHtml, personLabel, sayRefusal };
