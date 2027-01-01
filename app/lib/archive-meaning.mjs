import { chatKey, chatSubject, subjectIsTheirs, wordsOf } from "../assets/archive-search.mjs";

export const CHATS_SENT = 200;
export const ASKED_CAP = 200;
export const TITLE_CAP = 100;
export const SHORTEST_ASK = 3;
const ANSWERS_KEPT = 40;
const FITS_FROM = 0.12;
const NOBODY = "none";
const ANONYMOUS_SEAT = /^anon-[a-z0-9]+$/;
const ANONYMOUS_FOLDER = /(^|\/)hive-anon-[^/]*$/;

export const MEANING_QUESTION = {
  type: "choice",
  name: "wantedChat",
  instructions: "A person is looking through their past chats with an AI assistant and typed the words in the input. Which chat is the one they mean? Judge by what the chat was about, in any language and with any wording, not by shared words.",
};

export const isAnonymous = (session) => session?.anon === true || ANONYMOUS_SEAT.test(String(session?.seat || "")) || ANONYMOUS_FOLDER.test(String(session?.cwd || ""));

const namedByFolder = (session, title) => !session.custom && !session.ai && title === String(session.cwd || "").split("/").pop();

export function titlesToSend(sessions, most = CHATS_SENT) {
  const seen = new Set();
  const lines = [];
  for (const session of [...sessions].sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))) {
    if (lines.length >= most) break;
    if (isAnonymous(session) || subjectIsTheirs(session)) continue;
    const title = chatSubject(session).slice(0, TITLE_CAP);
    const same = wordsOf(title).join(" ");
    if (!same || seen.has(same) || namedByFolder(session, title)) continue;
    seen.add(same);
    lines.push({ key: chatKey(session), title });
  }
  return lines;
}

export function questionOf(lines) {
  return { ...MEANING_QUESTION, choices: [...lines.map((line, at) => ({ value: `c${at}`, description: line.title })), { value: NOBODY, description: "None of these chats" }] };
}

export function closestOf(lines, answer) {
  const share = new Map((answer?.probabilities || []).map((one) => [one?.value, Number(one?.probability) || 0]));
  const nobody = share.get(NOBODY) || 0;
  const fits = lines.map((line, at) => ({ key: line.key, share: share.get(`c${at}`) || 0 }));
  const best = fits.reduce((most, one) => Math.max(most, one.share), 0);
  if (!best || best < nobody * FITS_FROM) return [];
  return fits.map((one) => ({ key: one.key, fit: Math.round((one.share / best) * 1000) / 1000 })).filter((one) => one.fit >= FITS_FROM).sort((a, b) => b.fit - a.fit);
}

export function createMeaningSearch({ sessions, on, key, ask }) {
  const kept = new Map();
  return async function closestChats(text) {
    const asked = String(text || "").replace(/\s+/g, " ").trim().slice(0, ASKED_CAP);
    const secret = key();
    if (!secret || !(await on())) return { off: true, found: [] };
    if (asked.length < SHORTEST_ASK) return { found: [] };
    const lines = titlesToSend(await sessions());
    if (!lines.length) return { found: [] };
    const same = JSON.stringify([asked, lines]);
    if (kept.has(same)) return { found: kept.get(same) };
    const said = await ask({ key: secret, input: asked, questions: [questionOf(lines)], options: { gateway: { zeroDataRetention: true } } });
    const answer = (said.answers || []).find((one) => one?.type === "choice");
    if (!answer) return { failed: true, found: [] };
    const found = closestOf(lines, answer);
    kept.set(same, found);
    if (kept.size > ANSWERS_KEPT) kept.delete(kept.keys().next().value);
    return { found };
  };
}
