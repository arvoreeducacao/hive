import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";

const CHATS_SHOWN = 8;

const MINUTE = 60000;

function chatsFromSlack(state) {
  const open = new Map((st.data?.sessions || []).map((one) => [one.name, one]));
  const seen = new Set();
  return [...(state.chats || [])]
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
    .filter((one) => open.has(one.seat) && !seen.has(one.seat) && seen.add(one.seat))
    .slice(0, CHATS_SHOWN)
    .map((one) => ({ key: one.seat, name: one.seat, title: open.get(one.seat).title || one.seat, dot: open.get(one.seat).state || "idle" }));
}

const troubleSay = (said) => (/expire/i.test(said) ? phrase("The code expired. Ask for another one.") : phrase("The bot did not answer. Try again in a moment."));

const BLANK = { waiting: false, title: "", tone: "", said: "", connect: "", busy: false, forget: "", again: "", code: "", copySay: "", cancelSay: "", chatsSay: "", chatsNone: "", chats: [] };

function linkedModel(state) {
  const on = { ...BLANK, title: phrase("Connected"), tone: "ok", said: phrase("Only what you write to the bot opens a chat here."), forget: phrase("Disconnect") };
  if (!state.running) return { ...on, title: phrase("The bot is not answering now"), tone: "worry", said: phrase("This Hive is connected and keeps trying on its own.") };
  return { ...on, chatsSay: phrase("Chats that came from Slack"), chatsNone: phrase("None open. Write to the bot and the chat shows up here."), chats: chatsFromSlack(state) };
}

function slackPlaceModel({ state = null, failed = false, busy = false, copied = false, unreached = false, now = Date.now() } = {}) {
  if (failed) return { ...BLANK, title: phrase("Could not read the Slack connection"), tone: "worry", again: phrase("Try again") };
  if (!state) return { ...BLANK, waiting: true };
  const link = state.link || {};
  if (state.relayed === false && state.running) return { ...BLANK, title: phrase("Connected"), tone: "ok", said: phrase("With the Slack keys of this computer.") };
  if (link.pending) {
    return {
      ...BLANK, title: phrase("Send this code to the bot, in a direct message on Slack"), code: link.pending.code,
      said: phrase("It works for {n} more min. This page moves on by itself when the bot takes it.", { n: Math.max(1, Math.ceil((Number(link.pending.until) - now) / MINUTE) || 1) }),
      copySay: phrase(copied ? "Copied" : "Copy the code"), cancelSay: phrase("Cancel")
    };
  }
  if (link.linked) return linkedModel(state);
  if (!link.relay) return { ...BLANK, title: phrase("This Hive does not know the team's bot yet"), said: phrase("Whoever looks after the Hive in your team turns the bot on. The button to connect shows up here after that.") };
  const trouble = unreached ? "unreached" : link.trouble;
  return {
    ...BLANK, title: phrase("Talk to the Hive from Slack"), tone: trouble ? "worry" : "",
    said: trouble ? troubleSay(trouble) : phrase("Write to the team's bot and a chat opens here. The answer goes back to the same thread."),
    connect: phrase("Connect"), busy
  };
}

const slackIcons = () => ({ next: lucide("chevron") });

export { slackIcons, slackPlaceModel };
