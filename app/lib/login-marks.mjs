export const LOGIN_MARK_REST_MS = 10 * 60 * 1000;

export function createLoginMarkCheck({ readLedger, noteBack, signedIn, restFor = LOGIN_MARK_REST_MS, now = () => Date.now() }) {
  let running = null;

  const rested = (mark) => mark?.why === "login" && now() - (Number(mark.at) || 0) >= restFor;

  async function check() {
    const seen = await readLedger();
    const asked = await Promise.all(Object.keys(seen).filter((name) => rested(seen[name])).map(async (name) => ({
      name,
      back: await Promise.resolve().then(() => signedIn(name)).catch(() => false),
    })));
    const cleared = [];
    for (const { name } of asked.filter((one) => one.back === true)) {
      const left = await noteBack(name, seen[name].at);
      if (!(name in left)) cleared.push(name);
    }
    return cleared;
  }

  return {
    tick() {
      running ||= check().finally(() => { running = null; });
      return running;
    },
  };
}
