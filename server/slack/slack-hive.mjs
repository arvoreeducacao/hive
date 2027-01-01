import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export { missionForSlack, saidOnSlack } from "./slack-note.mjs";

export const SLACK_API = "https://slack.com/api";
export const SLACK_CHARS = 3500;
export const CHATS_FILE = "slack-chats.json";
export const LINK_FILE = "slack-link.json";
const CHATS_KEPT = 200;
const KEY_NAMES = ["HIVE_SLACK_BOT_TOKEN", "HIVE_SLACK_APP_TOKEN", "HIVE_SLACK_USERS"];

function fromEnvFile(envFile) {
  if (!envFile || !existsSync(envFile)) return {};
  const held = {};
  try {
    for (const line of readFileSync(envFile, "utf8").split("\n")) {
      const at = line.indexOf("=");
      if (at < 1) continue;
      const name = line.slice(0, at).trim();
      if (!KEY_NAMES.includes(name)) continue;
      held[name] = line.slice(at + 1).trim().replace(/^["']|["']$/g, "");
    }
  } catch {}
  return held;
}

export const linkFile = (home) => join(home, LINK_FILE);

export function readLink(home) {
  try {
    const said = JSON.parse(readFileSync(linkFile(home), "utf8"));
    return said?.token && said?.relay && said?.user ? { token: String(said.token), relay: String(said.relay), user: String(said.user) } : null;
  } catch { return null; }
}

export function writeLink(home, link) {
  const file = linkFile(home);
  writeFileSync(file, JSON.stringify(link, null, 2), { mode: 0o600 });
  chmodSync(file, 0o600);
}

export function forgetLink(home) {
  rmSync(linkFile(home), { force: true });
}

export function relayOf({ env = process.env, config = {} } = {}) {
  const asked = String(env.HIVE_SLACK_RELAY || config.HIVE_SLACK_RELAY || "").trim();
  if (asked) return asked.replace(/\/+$/, "");
  const domain = String(env.HIVE_DOOR_DOMAIN || config.HIVE_DOOR_DOMAIN || "").trim();
  return domain ? `https://hive-slack.${domain}` : "";
}

export function slackKeys({ env = process.env, envFile = "", home = "" } = {}) {
  const held = fromEnvFile(envFile);
  const pick = (name) => String(env[name] || held[name] || "").trim();
  const bot = pick("HIVE_SLACK_BOT_TOKEN");
  const app = pick("HIVE_SLACK_APP_TOKEN");
  const link = home ? readLink(home) : null;
  if ((!bot || !app) && link) return { bot: link.token, app: link.token, people: [link.user], api: `${link.relay}/api`, files: `${link.relay}/file`, relayed: true };
  return { bot, app, people: pick("HIVE_SLACK_USERS").split(/[\s,]+/).filter(Boolean), api: SLACK_API, relayed: false };
}

/* the web api takes a json body on chat.postMessage and refuses it on
   conversations.info, users.info and reactions.add — with ok:false and no
   reason a caller can act on. Form-encoded is the shape every method takes. */
export function asForm(payload, keepEmpty = []) {
  const form = new URLSearchParams();
  for (const [name, value] of Object.entries(payload || {})) {
    if (value === undefined || value === null || (value === "" && !keepEmpty.includes(name))) continue;
    form.set(name, String(value));
  }
  return form;
}

export async function askSlack(method, token, payload, { fetchImpl = fetch, timeout = 15000, api = SLACK_API, keepEmpty = [] } = {}) {
  if (!token) return { ok: false, error: "no slack token on this machine" };
  try {
    const answer = await fetchImpl(`${api || SLACK_API}/${method}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
      body: asForm(payload, keepEmpty).toString(),
      signal: AbortSignal.timeout(timeout)
    });
    const said = await answer.json();
    if (said && said.ok) return said;
    return { ok: false, error: String(said?.error || `slack answered ${answer.status}`) };
  } catch (wrong) {
    return { ok: false, error: String(wrong?.message || wrong) };
  }
}

export const chatsFile = (home) => join(home, CHATS_FILE);

export async function readChats(home) {
  try {
    const raw = JSON.parse(await readFile(chatsFile(home), "utf8"));
    return Array.isArray(raw?.chats) ? raw.chats.filter((one) => one && one.channel && one.thread) : [];
  } catch { return []; }
}

export async function writeChats(home, chats) {
  const file = chatsFile(home);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ chats: chats.slice(-CHATS_KEPT) }, null, 2));
}

export const chatOfThread = (chats, channel, thread) =>
  chats.find((one) => one.channel === channel && one.thread === thread) || null;

export const chatOfSeat = (chats, seat) => {
  const mine = [...chats].reverse().filter((one) => one.seat === seat);
  return mine.find((one) => !one.posted) || mine[0] || null;
};

export const lastChatIn = (chats, channel) =>
  [...chats].reverse().find((one) => one.channel === channel) || null;

const SLACK_LINK = /^https:\/\/[\w.-]+\.slack\.com\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})(?:[?#](.*))?$/;
const CHANNEL_ID = /^[CGD][A-Z0-9]{6,}$/;
const PERSON_ID = /^[UW][A-Z0-9]{6,}$/;

export function placeOf(to) {
  const asked = String(to || "").trim().replace(/^<|>$/g, "");
  const linked = SLACK_LINK.exec(asked);
  if (linked) {
    const parent = new URLSearchParams(linked[4] || "").get("thread_ts") || "";
    const message = `${linked[2]}.${linked[3]}`;
    return { channel: linked[1], thread: /^\d{10}\.\d{6}$/.test(parent) ? parent : message, message };
  }
  const id = asked.replace(/^@/, "");
  if (CHANNEL_ID.test(id) || PERSON_ID.test(id)) return { channel: id, thread: "" };
  return null;
}

export const EMOJI_NAME = /^[a-z0-9][a-z0-9_+'-]{0,99}$/;

export const emojiName = (raw) => {
  const name = String(raw || "").trim().replace(/^:|:$/g, "").replace(/::skin-tone-\d$/, "").toLowerCase();
  return EMOJI_NAME.test(name) ? name : "";
};

export function withoutTheBot(text, botUser) {
  const said = String(text || "");
  const mine = botUser ? said.split(`<@${botUser}>`).join(" ") : said;
  return mine.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const callsTheBot = (event, botUser) =>
  event?.type === "app_mention" || (!!botUser && String(event?.text || "").includes(`<@${botUser}>`));

export const attachedNames = (message) =>
  (Array.isArray(message?.files) ? message.files : [])
    .filter((one) => one && typeof one.id === "string")
    .map((one) => String(one.name || one.title || one.id));

const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function slackified(text) {
  return String(text || "")
    .replace(/```(\w+)\n/g, "```\n")
    .replace(MARKDOWN_LINK, "<$2|$1>")
    .replace(/^#{1,6}\s+(.+)$/gm, "*$1*")
    .replace(/(^|[^*])\*\*([^*\n]+)\*\*/g, "$1*$2*")
    .replace(/^\s*[-*]\s+/gm, "• ");
}

export function splitForSlack(text, ceiling = SLACK_CHARS) {
  const whole = String(text || "").trim();
  if (whole.length <= ceiling) return whole ? [whole] : [];
  const pieces = [];
  let left = whole;
  while (left.length > ceiling) {
    const room = left.slice(0, ceiling);
    const cut = Math.max(room.lastIndexOf("\n\n"), room.lastIndexOf("\n"), room.lastIndexOf(" "));
    const at = cut > ceiling / 2 ? cut : ceiling;
    pieces.push(left.slice(0, at).trim());
    left = left.slice(at).trim();
  }
  if (left) pieces.push(left);
  return pieces;
}
