const NO_NETWORK = /failed to fetch|load failed|networkerror|network request failed|network connection was lost|appears to be offline/i;
const NO_COMPUTER = /not listening|did not answer in time|waited too long/i;
const LEFT_OUT = /not on the roster|was revoked/i;
const CODE = /(?:api error|status(?: code)?|http)\D{0,3}(\d{3})\b/i;

const STOPS = [
  [(code, text) => code === 529 || /overloaded/i.test(text), "the AI service is overloaded now"],
  [(code, text) => code === 429 || /rate.?limit|too many requests/i.test(text), "too many requests at the same time"],
  [(code, text) => [401, 403].includes(code) || /authentication_error|permission_error|invalid api key|run \/login|oauth token/i.test(text), "the login of this chat was not accepted"],
  [(code, text) => /prompt is too long|context (?:length|window)/i.test(text), "the conversation got too long for this model"],
  [(code, text) => /econn|enotfound|etimedout|epipe|socket|network|fetch failed|connection|timed out/i.test(text), "the connection dropped"],
  [(code, text) => code >= 500 || /api_error|server_error|internal server/i.test(text), "the AI service failed"]
];

export const lostNetwork = (error) => NO_NETWORK.test(String(error || ""));

export const leftOut = (wrong) => [401, 403].includes(wrong?.status) && LEFT_OUT.test(String(wrong?.message || ""));

export function stoppedWhy(error) {
  const text = String(error || "");
  const code = Number(CODE.exec(text)?.[1]) || 0;
  return STOPS.find(([like]) => like(code, text))?.[1] || "something went wrong on the way";
}

export function birthTrouble(wrong) {
  const raw = String(wrong?.message || wrong || "");
  if (lostNetwork(raw)) return { kind: "offline", title: "the chat did not open", text: "this device has no network. Your message is kept", raw: "" };
  if (wrong?.cause === "asleep" || NO_COMPUTER.test(raw)) return { kind: "asleep", title: "your computer does not answer", text: "open the Hive there and try again. Your message is kept", raw: "" };
  return { kind: "failed", title: "the chat did not open", text: "the computer could not start it. Your message is kept", raw };
}

export function sameTrouble(text, error) {
  const said = String(text || "").trim();
  const why = String(error || "").trim();
  if (!said || !why) return false;
  return why.endsWith("…") ? said.startsWith(why.slice(0, -1)) : said === why;
}
