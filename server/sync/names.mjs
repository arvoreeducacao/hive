import { hexOf, random } from "./crypto.mjs";

export const NAMES_KEY = "names";
export const NAMELESS_FROM = 2;
export const JUST_HIDDEN_MS = 10 * 60 * 1000;

const newId = () => `chat-${hexOf(random(8))}`;

export function createNames({ store = null, mint = newId, now = () => Date.now() } = {}) {
  const ids = new Map();
  const names = new Map();
  const hiddenAt = new Map();

  const save = () => store.set(NAMES_KEY, Object.fromEntries(ids));
  const link = (name, id) => { ids.set(name, id); names.set(id, name); };

  return {
    idOf: (name) => ids.get(name) || name,
    nameOf: (id) => names.get(id) || id,
    hides: (name) => ids.has(name),

    async load() {
      for (const [name, id] of Object.entries((await store?.get(NAMES_KEY)) || {})) link(name, id);
    },

    async hide(name) {
      if (!store || ids.has(name)) return;
      link(name, mint());
      hiddenAt.set(name, now());
      await save();
    },

    async keepOnly(wanted) {
      const gone = [...ids].filter(([name, id]) => !wanted(name, id) && now() - (hiddenAt.get(name) || 0) > JUST_HIDDEN_MS);
      for (const [name, id] of gone) { ids.delete(name); names.delete(id); hiddenAt.delete(name); }
      if (gone.length) await save();
    }
  };
}
