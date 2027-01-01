import { readFileSync } from "node:fs";

export const TRIES = 3;
export const RETRY_MS = 5000;
export const ANSWER_MS = 5000;

const WORDS = {
  en: {
    needs: { title: "A Hive chat is waiting on you", body: "It asked a question. Tap to answer." },
    buzz: { title: "A Hive chat has something to tell you", body: "Tap to read." },
    call: { title: "A Hive chat called you", body: "Tap to see what it wanted." }
  },
  "pt-BR": {
    needs: { title: "Um chat do Hive espera você", body: "Ele fez uma pergunta. Toque para responder." },
    buzz: { title: "Um chat do Hive tem um aviso para você", body: "Toque para ler." },
    call: { title: "Um chat do Hive ligou para você", body: "Toque para ver o que ele queria." }
  }
};

const rest = (ms) => new Promise((done) => setTimeout(done, ms));

export function createNoticeService({ url = "", tokenFile = "", ownUrl = () => "", language = "en", fetchImpl = (...args) => globalThis.fetch(...args), retryMs = RETRY_MS, log = () => {} } = {}) {
  if (!url || !tokenFile) return null;
  const words = WORDS[language] || WORDS.en;

  async function post(body) {
    try {
      const said = await fetchImpl(url, {
        method: "POST",
        headers: { authorization: `Bearer ${readFileSync(tokenFile, "utf8").trim()}`, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(ANSWER_MS)
      });
      await said.body?.cancel?.();
      return said.status;
    } catch (wrong) {
      return wrong.message;
    }
  }

  return async function announce({ seat, at, why = "needs", call = null }) {
    const home = ownUrl();
    if (!home) return false;
    const body = JSON.stringify({
      id: `${why}:${seat}:${call ? call.id : at}`,
      ...words[why],
      url: `${home}/phone/?open=${encodeURIComponent(seat)}${call ? `&call=${call.id}` : ""}`,
      ...(call && !call.late ? { rings: true } : {})
    });
    let answer = 0;
    for (let tried = 0; tried < TRIES; tried += 1) {
      if (tried) await rest(retryMs * tried);
      answer = await post(body);
      if (answer >= 200 && answer < 300) return true;
      if (answer >= 400 && answer < 500) break;
    }
    log(`notices: the notice service did not take the notice of ${seat}: ${answer}`);
    return false;
  };
}
