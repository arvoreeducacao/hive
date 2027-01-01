const KINDS = ["alert", "confirm", "prompt"];
const TEXT_CEILING = 2000;
const ANSWER_CEILING = 4000;

const cut = (raw, most) => String(raw ?? "").slice(0, most);

function hostOf(url) {
  try { return new URL(url).host || ""; } catch { return ""; }
}

function createSeatDialogs({ tell }) {
  const held = new Map();
  const quiet = new Set();
  let seq = 0;

  function answer(id, { ok = false, text = "", hush = false } = {}) {
    const one = held.get(String(id || ""));
    if (!one) return { error: "that question of the page was already answered" };
    held.delete(one.id);
    if (hush) quiet.add(one.wcId);
    try { one.event.returnValue = { ok: !!ok, text: one.kind === "prompt" && ok ? cut(text, ANSWER_CEILING) : "" }; } catch {}
    tell({ id: one.id, wcId: one.wcId, over: true });
    return { ok: true };
  }

  function drop(wcId) {
    quiet.delete(wcId);
    for (const one of [...held.values()]) if (one.wcId === wcId) answer(one.id);
  }

  function ask(event, asked) {
    const wcId = event.sender.id;
    if (!KINDS.includes(asked?.kind) || quiet.has(wcId)) {
      event.returnValue = { ok: false, text: "" };
      return null;
    }
    const one = { id: `q${++seq}`, wcId, event, kind: asked.kind };
    held.set(one.id, one);
    const said = { id: one.id, wcId, kind: one.kind, host: hostOf(event.sender.getURL()), text: cut(asked.text, TEXT_CEILING), value: cut(asked.value, ANSWER_CEILING) };
    tell(said);
    return said;
  }

  return { answer, ask, drop, open: (wcId) => [...held.values()].some((one) => one.wcId === wcId) };
}

module.exports = { createSeatDialogs };
