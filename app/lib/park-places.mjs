import { createHash } from "node:crypto";
import { answersOnSlack, placeOnSlack, slackWhy } from "./slack.mjs";
import { createWhatsappReader, whatsappTarget } from "./whatsapp-answers.mjs";

export const PLACES_MAX = 4;
export const HEARD_BACK_S = 24 * 60 * 60;
export const QUIET_S = 40;
export const PATIENCE_S = 5 * 60;
export const LISTEN_SOON_MS = 60 * 1000;
export const LISTEN_LATER_MS = 5 * 60 * 1000;
export const LISTEN_SOON_FOR_MS = 6 * 60 * 60 * 1000;

const SLACK = /^https:\/\/[\w.-]+\.slack\.com\/archives\/([A-Z0-9]+)(?:\/p(\d{10})(\d{6}))?\/?(?:\?(\S*))?$/;
const WHATSAPP = /^whatsapp:\s*(.+)$/i;
const NAME_MAX = 80;
const READS = new Set(["check", "count", "describe", "fetch", "find", "get", "info", "list", "lookup", "query", "read", "search", "show", "status", "view"]);
const WRITES = new Set(["add", "append", "approve", "archive", "assign", "cancel", "close", "connect", "create", "delete", "disable", "edit", "enable", "invite", "merge", "move", "pause", "post", "publish", "remove", "rename", "reply", "resolve", "revoke", "run", "save", "schedule", "send", "set", "start", "stop", "submit", "trigger", "update", "upload", "write"]);

const oneLine = (raw, max) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const secondsOf = (raw) => (Number.isFinite(Number(raw)) ? Number(raw) : 0);

export function placeFrom(raw) {
  const said = String(raw ?? "").trim();
  const slack = SLACK.exec(said);
  if (slack) {
    const [, channel, first, last, asked] = slack;
    const message = first ? `${first}.${last}` : "";
    const parent = /(?:^|&)thread_ts=(\d{10}\.\d{6})/.exec(asked || "")?.[1] || "";
    return { kind: "slack", channel, ts: parent || message, from: Number(message) || 0, link: said };
  }
  const whatsapp = WHATSAPP.exec(said);
  const target = whatsapp ? whatsappTarget(whatsapp[1]) : "";
  if (target) return { kind: "whatsapp", target, from: 0 };
  return null;
}

export const placeKey = (place) => (place.kind === "slack" ? `slack:${place.channel}:${place.ts || ""}` : `whatsapp:${place.target}`);

export function keptPlace(one) {
  if (!one || typeof one !== "object") return null;
  const name = oneLine(one.name, NAME_MAX);
  const after = secondsOf(one.after);
  if (one.kind === "slack" && /^[A-Z0-9]+$/.test(String(one.channel || ""))) {
    const ts = /^\d{10}\.\d{6}$/.test(String(one.ts || "")) ? one.ts : "";
    return { kind: "slack", channel: one.channel, ts, direct: one.direct === true, link: oneLine(one.link, 300), name, after };
  }
  const target = one.kind === "whatsapp" ? whatsappTarget(one.target) : "";
  return target ? { kind: "whatsapp", target, name, after } : null;
}

const NAMES_TOO = new Set(["archive", "post", "run", "save", "schedule", "set", "start"]);

function changesThings(tool) {
  const words = tool.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[_.-]+/);
  const reads = words.some((word) => READS.has(word));
  return words.some((word) => WRITES.has(word) && !(reads && NAMES_TOO.has(word)));
}

export function toolToWatch(raw) {
  if (raw === undefined || raw === null || raw === "") return { watch: null };
  const server = String(raw.server || "").trim();
  const tool = String(raw.tool || "").trim();
  if (!server || !tool) return { error: "watch needs the server and the tool, as the hub lists them" };
  if (changesThings(tool)) return { error: `${tool} looks like it changes something, and the hive would call it over and over: watch a tool that only reads` };
  const args = raw.arguments && typeof raw.arguments === "object" && !Array.isArray(raw.arguments) ? raw.arguments : {};
  if (JSON.stringify(args).length > 4000) return { error: "the arguments of the watched tool are too long" };
  return { watch: { server, tool, arguments: args, has: oneLine(raw.has, 200) } };
}

export function keptWatch(one) {
  const { watch } = toolToWatch(one);
  return watch ? { ...watch, print: String(one.print || "") } : null;
}

export const printOf = (text) => createHash("sha256").update(String(text || "").replace(/\s+/g, " ").trim()).digest("hex").slice(0, 32);

const holds = (text, has) => String(text || "").toLowerCase().includes(has.toLowerCase());

export const watchFired = (watch, text) => (watch.has ? holds(text, watch.has) : printOf(text) !== watch.print);

export const fromOthers = (said) => (said || []).filter((one) => !one.mine && !one.app);

export function settled(others, now) {
  if (!others.length) return false;
  return now - others[others.length - 1].at >= QUIET_S || now - others[0].at >= PATIENCE_S;
}

export const listenEvery = (park, now) => (now - (park.at || 0) < LISTEN_SOON_FOR_MS ? LISTEN_SOON_MS : LISTEN_LATER_MS);

export function createPlaces({ slack = { place: placeOnSlack, answers: answersOnSlack }, whatsapp = createWhatsappReader(), askTool } = {}) {
  async function read(place, after = place.after) {
    try {
      const said = place.kind === "slack"
        ? await slack.answers({ channel: place.channel, ts: place.ts, direct: place.direct, after })
        : await whatsapp.read(place.target, after);
      return { said };
    } catch (wrong) {
      return { error: slackWhy(wrong) };
    }
  }

  async function open(raw, nowS) {
    const asked = placeFrom(raw);
    if (!asked) return { error: `the hive cannot listen to "${oneLine(raw, 120)}": give the link of a Slack message, or whatsapp: and the phone number with its country code` };
    try {
      const oldest = nowS - HEARD_BACK_S;
      if (asked.kind === "whatsapp") {
        const chat = await whatsapp.open(asked.target);
        return { place: { kind: "whatsapp", target: asked.target, name: oneLine(chat.name, NAME_MAX), after: Math.max(chat.mineAt, oldest) } };
      }
      const chat = await slack.place(asked.channel, asked.ts);
      if (!asked.ts && !chat.direct) return { error: "a channel has too much going on to wait for: link the message whose answer you wait for" };
      const { from, ...rest } = asked;
      return { place: { ...rest, name: oneLine(chat.name, NAME_MAX), direct: chat.direct, after: from ? Math.max(from, oldest) : nowS } };
    } catch (wrong) {
      const where = asked.kind === "slack" ? "Slack" : "WhatsApp";
      return { error: `the hive cannot listen to ${where}: ${slackWhy(wrong)}` };
    }
  }

  async function look(watch, { unattended = false } = {}) {
    if (!askTool) return { error: "no hub on this machine to ask" };
    try { return { text: await askTool({ ...watch, unattended }) }; } catch (wrong) { return { error: String(wrong?.message || wrong).slice(0, 300) }; }
  }

  return { open, read, look };
}
