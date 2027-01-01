import { localDate, shiftDate } from "./cost-history.mjs";
import { costOf, priceOf } from "./pricing.mjs";

export const CHAT_SPEND_DAYS = 7;

const promptOf = (tokens) => tokens.input + tokens.cache_read + tokens.cache_write;

const totalOf = (tokens) => promptOf(tokens) + tokens.output;

const rounded = (usd) => Number(usd.toFixed(6));

export function spendWindow(now, days = CHAT_SPEND_DAYS) {
  const today = localDate(now);
  const dates = Array.from({ length: days }, (_, at) => shiftDate(today, at + 1 - days));
  return { dates, since: new Date(`${dates[0]}T00:00:00`).getTime(), until: now };
}

export function replyLog() {
  const replies = new Map();
  let restarted = false;
  return {
    restart: () => { restarted = true; },
    take({ key, at, model, tokens, helper }) {
      if (!key || !Number.isFinite(at) || totalOf(tokens) === 0) return;
      const held = replies.get(key);
      if (held) {
        if (totalOf(tokens) > totalOf(held.tokens)) held.tokens = tokens;
        return;
      }
      replies.set(key, { key, at, model, tokens, helper: !!helper, restarted: restarted && !helper });
      if (!helper) restarted = false;
    },
    replies: () => [...replies.values()]
  };
}

export function splitReread(tokens, promptBefore) {
  const uncached = tokens.input + tokens.cache_write;
  const added = Math.max(0, promptOf(tokens) - promptBefore);
  const again = uncached ? Math.max(0, uncached - added) / uncached : 0;
  return { input: tokens.input * again, output: 0, cache_read: tokens.cache_read, cache_write: tokens.cache_write * again };
}

export function createChatSpend({ now, days = CHAT_SPEND_DAYS }) {
  const window = spendWindow(now, days);
  const dayAt = new Map(window.dates.map((date, at) => [date, at]));
  const prices = new Map();
  const chats = new Map();

  const priceFor = (model) => {
    if (!prices.has(model)) prices.set(model, priceOf(model));
    return prices.get(model);
  };

  const chatOf = (session) => {
    if (!chats.has(session)) chats.set(session, { session, replies: [], context: 0, silent: 0, first: Infinity, last: 0 });
    return chats.get(session);
  };

  const inside = (at) => at >= window.since && at <= window.until;

  const heard = (session, at) => {
    const chat = chatOf(session);
    chat.first = Math.min(chat.first, at);
    chat.last = Math.max(chat.last, at);
    return chat;
  };

  function addTranscript(session, log, { helper = false } = {}) {
    let prompt = 0;
    for (const reply of log.replies()) {
      const side = helper || reply.helper;
      const again = side ? null : splitReread(reply.tokens, reply.restarted ? 0 : prompt);
      if (!side) prompt = promptOf(reply.tokens);
      if (!inside(reply.at)) continue;
      const chat = heard(session, reply.at);
      chat.replies.push({ key: reply.key, at: reply.at, model: reply.model, tokens: reply.tokens, again });
      if (!side) chat.context = promptOf(reply.tokens) + reply.tokens.output;
    }
  }

  function addTurn(session, { at, model, tokens }) {
    if (!inside(at)) return;
    const chat = heard(session, at);
    if (totalOf(tokens) === 0) {
      chat.silent += 1;
      return;
    }
    chat.replies.push({ key: "", at, model, tokens, again: { input: 0, output: 0, cache_read: tokens.cache_read, cache_write: 0 } });
  }

  function priced(chat, counted) {
    const row = { session: chat.session, usd: 0, days: window.dates.map(() => 0), reread_usd: 0, reply_usd: 0, helpers_usd: 0, context: chat.context, last: new Date(chat.last).toISOString() };
    for (const reply of chat.replies) {
      if (reply.key && counted.has(reply.key)) continue;
      if (reply.key) counted.add(reply.key);
      const price = priceFor(reply.model);
      const usd = costOf(reply.tokens, price);
      row.usd += usd;
      row.days[dayAt.get(localDate(reply.at))] += usd;
      if (!reply.again) {
        row.helpers_usd += usd;
        continue;
      }
      const again = costOf(reply.again, price);
      row.reread_usd += again;
      row.reply_usd += usd - again;
    }
    for (const field of ["usd", "reread_usd", "reply_usd", "helpers_usd"]) row[field] = rounded(row[field]);
    row.days = row.days.map(rounded);
    return row;
  }

  function rows() {
    const counted = new Set();
    const oldestFirst = [...chats.values()].sort((a, b) => a.first - b.first);
    return oldestFirst.map((chat) => ({ ...priced(chat, counted), silent: chat.replies.length === 0 && chat.silent > 0 })).sort((a, b) => b.usd - a.usd);
  }

  return { window, addTranscript, addTurn, rows };
}
