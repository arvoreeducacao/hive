import { readFileSync } from "node:fs";

export const LIVE_ANSWER_MS = 8000;
export const CHANNEL = /^[A-Za-z0-9+/=_-]{8,1024}$/;
export const DELIVERIES = new Set(["sent", "gone", "refused", "later"]);

const liveUrlOf = (noticeUrl) => { try { return new URL("live", noticeUrl).href; } catch { return ""; } };

export function createLiveService({ noticeUrl = "", tokenFile = "", fetchImpl = (...args) => globalThis.fetch(...args), log = () => {} } = {}) {
  const url = liveUrlOf(noticeUrl);
  if (!url || !tokenFile) return null;
  let lastWhy = "";

  const complain = (why) => {
    if (why && why !== lastWhy) log(`live: the notice service did not take a live card: ${why}`);
    lastWhy = why;
  };

  return async function deliver({ event, ...card }) {
    const closes = event === "close";
    try {
      const said = await fetchImpl(url, {
        method: closes ? "DELETE" : "POST",
        headers: { authorization: `Bearer ${readFileSync(tokenFile, "utf8").trim()}`, "content-type": "application/json" },
        body: JSON.stringify(closes ? card : { event, loud: false, ...card }),
        signal: AbortSignal.timeout(LIVE_ANSWER_MS)
      });
      const answer = await said.json().catch(() => ({}));
      complain(said.ok ? "" : String(said.status));
      if (!said.ok) return { delivery: said.status === 404 ? "away" : said.status >= 500 ? "later" : "refused" };
      if (!DELIVERIES.has(answer?.delivery)) return { delivery: "refused" };
      return { delivery: answer.delivery, ...(typeof answer.channel === "string" && CHANNEL.test(answer.channel) ? { channel: answer.channel } : {}) };
    } catch (wrong) {
      complain(wrong.message);
      return { delivery: "later" };
    }
  };
}
