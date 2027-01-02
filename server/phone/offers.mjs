export const OFFER_KEY = "offer";
export const OFFER_FRESH_MS = 5 * 60 * 1000;

export function createOffers({ store, bring, ask, computer = () => "", changed = () => {}, now = () => Date.now() }) {
  let held = {};
  let asked = null;
  let bringing = null;

  const atHand = () => held[computer()] || Object.values(held).sort((a, b) => b.readAt - a.readAt)[0] || null;

  async function keep(from, one) {
    held = { ...held, [from]: { at: held[from]?.at || 0, ...one, readAt: now() } };
    changed();
    await store.set(OFFER_KEY, held);
  }

  function askNow() {
    asked ??= ask().then(async ({ from, offer }) => { await keep(from, { offer }); return offer; }).finally(() => { asked = null; });
    return asked;
  }

  return {
    get data() { return atHand()?.offer || null; },

    async restore() { held = { ...(await store.get(OFFER_KEY)), ...held }; },

    forget() { held = {}; },

    bring() {
      bringing ??= (async () => {
        const have = Object.fromEntries(Object.entries(held).filter(([, one]) => one.at).map(([from, one]) => [from, one.at]));
        for (const one of await bring(have)) await keep(one.from, { at: one.at, offer: one.offer });
      })().catch(() => {}).finally(() => { bringing = null; });
      return bringing;
    },

    async list() {
      const one = atHand();
      if (!one) return askNow();
      if (now() - one.readAt > OFFER_FRESH_MS && computer()) askNow().catch(() => {});
      return one.offer;
    }
  };
}
