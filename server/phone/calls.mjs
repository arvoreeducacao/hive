export function callsIn(rows) {
  const calls = new Map(rows.filter((one) => one.lane === "events" && one.value?.type === "call").map((one) => [one.value.id, { said: [], ended: null }]));
  if (!calls.size) return calls;
  for (const { lane, intent } of rows) {
    if (lane !== "intents") continue;
    if (intent?.type === "say") calls.get(intent.call)?.said.push(intent.text);
    if (intent?.type === "call" && calls.has(intent.id)) calls.get(intent.id).ended = { how: intent.ended, seconds: Number(intent.seconds) || 0 };
  }
  return calls;
}

export function callFace({ at = 0 }, { off = 0, rang = 0 } = {}, ended = null, now = Date.now()) {
  if (off) return "off";
  if (ended) return ended.how === "answered" ? "answered" : "missed";
  return at > now && !rang ? "waiting" : "rang";
}

export const spokenFor = (seconds) => (seconds < 60 ? `${Math.max(1, Math.round(seconds))} s` : `${Math.floor(seconds / 60)} min${seconds % 60 >= 1 ? ` ${Math.floor(seconds % 60)} s` : ""}`);

const MISSED_HEAD = "[hive] You called the person's phone and they did not pick up.";
const MISSED_LINE = "What you called about: ";
const MISSED_TAIL = "The line is in the conversation and on their phone. Do not call again about the same thing. Go on with what you can do without them, and end your turn with what they need to know.";

export const missedCallText = (line) => [MISSED_HEAD, `${MISSED_LINE}${String(line || "").replace(/\s+/g, " ").trim()}`, MISSED_TAIL].join("\n");

export function readMissedCall(text) {
  const lines = String(text || "").trim().split(/\r?\n/);
  if (lines.length !== 3 || lines[0] !== MISSED_HEAD || !lines[1].startsWith(MISSED_LINE) || lines[2] !== MISSED_TAIL) return null;
  return { how: "call", task: lines[1].slice(MISSED_LINE.length) };
}
