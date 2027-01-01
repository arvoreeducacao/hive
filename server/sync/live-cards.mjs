export const CARD_LIFE_MS = 8 * 60 * 60 * 1000;
export const CARD_RENEW_MS = CARD_LIFE_MS - 30 * 60 * 1000;
export const STARTING_MS = 2 * 60 * 1000;
export const SETTLING_MS = 60 * 1000;
export const TOKEN = /^[0-9a-f]{32,1024}$/i;
export const CARD_KEY = /^[A-Za-z0-9_-]{43}$/;
export const APP_BUILD = /^[0-9A-Za-z.() -]{1,40}$/;
export const FIRST_DARWIN_WITH_CHANNELS = 24;

const kept = (delivery) => ({ delivery });

export const takesChannels = (agent) => Number(/\bDarwin\/(\d+)/.exec(String(agent || ""))?.[1] || 0) >= FIRST_DARWIN_WITH_CHANNELS;

const reachable = (held) => !!(held.card?.token || held.card?.channel);

const placeOf = ({ token, channel }) => (channel ? { channel } : { token });

export function createLiveCards({ cards, deliver, save = () => {}, now = () => Date.now() }) {
  for (const held of Object.values(cards)) if (held.hushed === true) held.hushed = 0;

  const of = (fingerprint) => (cards[fingerprint] ||= { start: "", card: null, hushed: 0 });

  function letGo(held) {
    if (held.card?.channel) held.spent = [...(held.spent || []), held.card.channel];
    held.card = null;
  }

  const age = (held) => {
    if (held.card && now() - held.card.since >= CARD_LIFE_MS) letGo(held);
    return held;
  };

  async function closeSpent(held) {
    const spent = held.spent || [];
    if (!spent.length) return;
    held.spent = [];
    for (const channel of spent) {
      const { delivery } = await deliver({ channel, event: "close" });
      if (delivery === "later") held.spent.push(channel);
    }
    save();
  }

  async function toCard(held, event, box, loud, asks = false) {
    const { card } = held;
    const { delivery } = await deliver({ ...placeOf(card), event, box, loud, ...(asks ? { asks } : {}) });
    if (held.card !== card) return kept(delivery);
    if (delivery === "gone") {
      held.card = null;
      held.hushed = event === "end" || card.channel ? 0 : now();
    } else if (event === "end" && delivery !== "later") letGo(held);
    save();
    return kept(delivery === "sent" && event === "update" && card.channel && now() - card.since < SETTLING_MS ? "early" : delivery);
  }

  async function flush(held) {
    const waiting = held.card?.waiting;
    if (!waiting) return;
    held.card.waiting = null;
    await toCard(held, waiting.event, waiting.box, true, waiting.asks);
  }

  return {
    async tell(fingerprint, { start, card, key, proof, app, channels }) {
      const held = age(of(fingerprint));
      const newKey = CARD_KEY.test(key) && key !== held.key;
      const newApp = !!app && APP_BUILD.test(app) && app !== held.app;
      if (newKey) held.key = key;
      if (proof && CARD_KEY.test(key)) held.proof = proof;
      if (newApp) held.app = app;
      if (typeof channels === "boolean") held.channels = channels;
      if (start === "" || TOKEN.test(start)) held.start = start;
      if (card === "" && held.card && (held.card.token || now() - held.card.since >= STARTING_MS)) {
        letGo(held);
        held.hushed = now();
      }
      if (newKey || newApp) held.hushed = 0;
      const met = TOKEN.test(card) && !held.card?.channel;
      if (met) held.card = { token: card, since: held.card?.since || now(), waiting: held.card?.waiting || null };
      save();
      if (met) await flush(held);
    },

    phones: () => Object.entries(cards).filter(([, held]) => held.start || held.card).map(([fingerprint, held]) => ({ fingerprint, card: !!age(held).card, ...(held.key ? { key: held.key, proof: held.proof || null } : {}) })),

    async show(fingerprint, box, loud, asks = false) {
      const held = age(of(fingerprint));
      if (reachable(held) && now() - held.card.since >= CARD_RENEW_MS) {
        const { delivery } = await toCard(held, "end", box, false);
        if (held.card) return kept(delivery);
      }
      if (reachable(held)) return toCard(held, "update", box, loud, asks);
      if (held.card) {
        held.card.waiting = { event: "update", box, ...(asks ? { asks } : {}) };
        save();
        return kept("waiting");
      }
      if (held.hushed) return kept("hushed");
      if (!held.start) return kept("refused");
      const card = { token: "", since: now(), waiting: null };
      held.card = card;
      const { delivery, channel } = await deliver({ token: held.start, event: "start", box, loud: true, broadcast: held.channels === true });
      if (delivery === "gone") held.start = "";
      if (delivery !== "sent" && held.card === card) held.card = null;
      if (channel) {
        if (held.card === card) card.channel = channel;
        else held.spent = [...(held.spent || []), channel];
      }
      save();
      if (delivery === "sent") {
        closeSpent(held).catch(() => {});
        if (card.channel) await flush(held);
      }
      return kept(delivery);
    },

    async end(fingerprint, box) {
      const held = age(of(fingerprint));
      held.hushed = 0;
      if (reachable(held)) return toCard(held, "end", box, true);
      if (held.card) held.card.waiting = { event: "end", box };
      save();
      return kept(held.card ? "waiting" : "sent");
    },

    drop(fingerprint) {
      const held = cards[fingerprint];
      delete cards[fingerprint];
      if (!held) return;
      letGo(held);
      closeSpent(held).catch(() => {});
    }
  };
}
