import { phrase } from "/assets/i18n.mjs";
import { personFaceHtml, personLabel } from "./bond-words.js";
import { lucide } from "./lucide.js";

const LINK_IN_TEXT = /(?:hive:\/\/join|https?:\/\/[^\s<>"'`|?]+\/join)\/?\?[^\s<>"'`|]+/i;

const PERSON = /^[a-z0-9][a-z0-9._-]{0,39}$/i;

const plain = (text) => String(text ?? "").replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`);

function urlOf(raw) {
  try { return new URL(raw); } catch { return null; }
}

function readInvite(text) {
  const found = LINK_IN_TEXT.exec(String(text || ""));
  const at = found && urlOf(found[0].replace(/[).,;:!]+$/, ""));
  if (!at || !at.searchParams.get("key") || !at.searchParams.get("token")) return null;
  const home = at.protocol === "hive:" ? urlOf(at.searchParams.get("at") || "") : at;
  if (!home?.host || !/^https?:$/.test(home.protocol)) return null;
  const from = at.searchParams.get("from") || "";
  return { link: at.toString(), host: home.host, from: PERSON.test(from) ? from : "" };
}

function signedInvite(link, me) {
  const at = urlOf(link);
  if (!at || !PERSON.test(String(me || ""))) return link;
  at.searchParams.set("from", me);
  return at.toString();
}

const inviteMessage = (link) => `${phrase("Here is an invite to connect our Hives. Copy this whole message and paste it in People, inside your Hive. It works once, for 7 days.")}\n\n${link}`;

const nobodyFace = () => `<span class="bond-face" data-tone="0" aria-hidden="true">${lucide("users")}</span>`;

const button = (act, say, kind, more = "") => `<button type="button" class="cell-bt ${kind}" data-pp="${act}"${more}>${plain(say)}</button>`;

function wordsOf(invite, { sharing, noServer }) {
  const who = personLabel(invite.from);
  if (invite.step === "in") {
    return {
      title: phrase("You and {who} are connected", { who }),
      lead: [phrase("When you need something from {who}, connect a chat of yours. {who} chooses which chat answers.", { who })]
    };
  }
  const title = invite.from ? phrase("{who} invited you", { who }) : phrase("You got an invite");
  if (noServer) return { title, lead: [phrase("To come in, your Hive needs a server. Turn one on in Settings, then come back here.")] };
  return {
    title,
    lead: [
      phrase("Once you come in, a chat of yours can talk to one of theirs. Each talk starts only when you both agree."),
      sharing ? phrase("They see the names of your chats and what each one is doing, never the conversation.") : ""
    ].filter(Boolean)
  };
}

function actsOf(invite, { noServer, canConnect }) {
  if (invite.step === "in") {
    const connect = canConnect ? button("connect", phrase("Connect a chat"), "main", ` data-dev="${plain(canConnect)}"`) : "";
    return connect + button("leave", phrase("See the list"), connect ? "txt" : "main");
  }
  if (invite.over) return button("leave", phrase("Close"), "main");
  if (invite.step === "going") return button("enter", phrase("Coming in…"), "main", " disabled");
  const go = noServer ? button("server", phrase("Open in Settings"), "main") : button("enter", invite.bad ? phrase("Try again") : phrase("Come in"), "main");
  return go + button("leave", phrase("Not now"), "txt");
}

function inviteSceneHtml(invite, about = {}) {
  const { title, lead } = wordsOf(invite, about);
  const theirs = invite.from ? personFaceHtml(invite.from) : nobodyFace();
  const mine = about.me ? personFaceHtml(about.me) : nobodyFace();
  const said = invite.bad
    ? `<p class="iv-lead kp-tone worry" role="alert">${plain(invite.bad)}</p>`
    : lead.map((one) => `<p class="iv-lead">${plain(one)}</p>`).join("");
  const warns = invite.step !== "in" && !invite.over && invite.host;
  const warning = invite.from
    ? phrase("The name is what the link says, and nothing proves it yet. The link leads to {where}. Come in only if you know who sent it.", { where: invite.host })
    : phrase("An invite came in from {where}. Come in only if you know who sent it.", { where: invite.host });
  return `<section class="iv" data-step="${invite.step}" aria-labelledby="iv-title">
    <div class="iv-pair" aria-hidden="true">${theirs}<i></i>${mine}</div>
    <h1 id="iv-title">${plain(title)}</h1>
    ${said}
    <div class="iv-acts">${actsOf(invite, about)}</div>
    ${warns ? `<p class="iv-from">${plain(warning)}</p>` : ""}
  </section>`;
}

export { inviteMessage, inviteSceneHtml, readInvite, signedInvite };
