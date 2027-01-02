export const OFFER_FIRST_MS = 20 * 1000;
export const OFFER_AGAIN_MS = 60 * 60 * 1000;
export const OFFER_REST_MS = 5 * 60 * 1000;

const agentsReady = (offer) => (offer.agents || []).filter((one) => one.ready).map((one) => one.id);

export function withoutHoles(before, next) {
  const models = { ...next.models };
  for (const id of agentsReady(next)) if (!models[id]?.length && before?.models?.[id]?.length) models[id] = before.models[id];
  return { ...next, models };
}

export function createOffering({ device, offerOf, log = () => {}, now = () => Date.now() }) {
  let offer = null;
  let text = "";
  let sent = "";
  let readNext = now() + OFFER_FIRST_MS;
  let sendNext = 0;
  let busy = null;

  const readers = () => device.phones().map((one) => one.fingerprint).sort().join(" ");

  function learn(said) {
    if (!said?.models || !agentsReady(said).length) return;
    offer = withoutHoles(offer, said);
    text = JSON.stringify(offer);
    readNext = now() + OFFER_AGAIN_MS;
  }

  async function read() {
    if (now() < readNext || !readers()) return;
    readNext = now() + OFFER_REST_MS;
    learn(await offerOf());
  }

  async function send() {
    const to = readers();
    const mark = `${to}\n${text}`;
    if (!offer || !to || mark === sent || now() < sendNext) return;
    sendNext = now() + OFFER_REST_MS;
    await device.putOffer(offer);
    sendNext = 0;
    sent = mark;
  }

  return {
    learn,
    look() {
      const quiet = (wrong) => log(`sync: the list of what this computer runs did not reach the hive: ${wrong.message}`);
      busy ??= read().catch(quiet).then(send).catch(quiet).finally(() => { busy = null; });
      return busy;
    }
  };
}
