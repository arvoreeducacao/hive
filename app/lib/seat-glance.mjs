import { plainSaid } from "../../server/sync/doing-said.mjs";

export const GLANCE_TURNS = 2;
export const GLANCE_BEFORE = Number.MAX_SAFE_INTEGER;
export const PERSON_MAX = 200;
export const CHAT_MAX = 360;

const PICTURE_MARK = /\[Image #\d+\]/g;
const BY_THE_HIVE = /^\s*\[hive\]/i;
const QUESTION_CLOSES = new Set(["question_answered", "question_dismissed", "question_failed"]);

function wordsIn(event) {
  const content = event?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((one) => one?.type === "text").map((one) => one.text || "").join("\n");
}

const when = (event) => Date.parse(event?.ts || "") || 0;

const byThePerson = (event) => event.type === "user" && event.subtype === "say" && !event.from && !event.parent_tool_use_id && !BY_THE_HIVE.test(wordsIn(event));

function personSaid(event) {
  const raw = wordsIn(event);
  const pictures = Math.max(Array.isArray(event.images) ? event.images.length : 0, (raw.match(PICTURE_MARK) || []).length);
  return { by: "person", text: plainSaid(raw.replace(PICTURE_MARK, " "), PERSON_MAX), pictures, at: when(event) };
}

export function seatGlance(events) {
  const told = new Map();
  const asked = new Map();
  const place = new Map();
  let person = null;
  let note = null;
  (events || []).forEach((event, at) => {
    if (!event || typeof event !== "object") return;
    if (byThePerson(event)) {
      person = personSaid(event);
      place.set(person, at);
    } else if (event.type === "assistant" && event.told) {
      const { id, gone } = event.told;
      if (gone) return void told.delete(id);
      const text = plainSaid(wordsIn(event), CHAT_MAX);
      const standing = told.get(id);
      const said = { by: "chat", text, at: standing?.at || when(event) };
      place.set(said, standing ? place.get(standing) : at);
      told.set(id, said);
    } else if (event.type === "assistant" && !event.parent_tool_use_id) {
      const text = plainSaid(wordsIn(event), CHAT_MAX);
      if (!text) return;
      note = { by: "chat", text, at: when(event) };
      place.set(note, at);
    } else if (event.type === "driver" && event.subtype === "question") {
      const text = plainSaid(event.questions?.[0]?.question, CHAT_MAX);
      if (!text) return;
      const said = { by: "chat", text, asks: true, at: when(event) };
      place.set(said, at);
      asked.set(event.id, said);
    } else if (event.type === "driver" && QUESTION_CLOSES.has(event.subtype)) {
      asked.delete(event.id);
    }
  });
  const chat = [...asked.values()].at(-1) || [...told.values()].at(-1) || note;
  const said = [person, chat].filter((one) => one && (one.text || one.pictures));
  return { said: said.sort((one, other) => place.get(one) - place.get(other)) };
}
