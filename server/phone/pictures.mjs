export const AT_ONCE = 4;
export const PICTURES_KEPT = 40;
export const TRY_AGAIN_MS = [800, 3000];

const nap = (ms) => new Promise((done) => setTimeout(done, ms));

export const pictureKey = (seat, id) => `${seat}/${id}`;

export function createPictures({ fetch, urlOf, drop = () => {}, rests = TRY_AGAIN_MS, atOnce = AT_ONCE, kept = PICTURES_KEPT, sleep = nap }) {
  const held = new Map();
  const coming = new Map();
  const line = [];
  let busy = 0;

  function next() {
    while (busy < atOnce && line.length) {
      busy += 1;
      line.shift()().finally(() => { busy -= 1; next(); });
    }
  }

  const inTurn = (work) => new Promise((done) => {
    line.push(() => work().then(done));
    next();
  });

  async function bring(seat, id, mime) {
    for (let at = 0; ; at += 1) {
      try {
        const bytes = await fetch(seat, id);
        return bytes ? { url: urlOf(bytes, mime) } : { gone: "sealed" };
      } catch (wrong) {
        if (wrong?.status === 404) return { gone: "missing" };
        if (wrong?.name === "OperationError") return { gone: "sealed" };
        if (at >= rests.length) return { failed: true };
        await sleep(rests[at]);
      }
    }
  }

  return {
    get(seat, id, mime) {
      const key = pictureKey(seat, id);
      if (held.has(key)) {
        const said = held.get(key);
        held.delete(key);
        held.set(key, said);
        return Promise.resolve(said);
      }
      if (coming.has(key)) return coming.get(key);
      const job = inTurn(() => bring(seat, id, mime)).then((said) => {
        coming.delete(key);
        if (!said.failed) held.set(key, said);
        return said;
      });
      coming.set(key, job);
      return job;
    },
    seed(seat, id, url) {
      held.set(pictureKey(seat, id), { url });
    },
    trim(inUse = () => false) {
      for (const [key, said] of [...held]) {
        if (held.size <= kept) return;
        if (said.url && inUse(said.url)) continue;
        held.delete(key);
        if (said.url) drop(said.url);
      }
    }
  };
}
