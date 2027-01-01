import { readFile } from "node:fs/promises";
import { join } from "node:path";

const MEMORIES_KEPT_MS = 60_000;
const LINE_MAX = 200;

const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, LINE_MAX);

const latest = (one, other) => (Number(other.at) || 0) - (Number(one.at) || 0);

export function createChatLeft({ sessionsDir, isSeatName, memories, registry, links, prOf, errands, now = Date.now }) {
  let held = { at: -Infinity, reading: null };

  function everyMemory() {
    if (!held.reading || now() - held.at >= MEMORIES_KEPT_MS) held = { at: now(), reading: memories().catch(() => []) };
    return held.reading;
  }

  async function askedIn(id, seat) {
    let record;
    try { record = JSON.parse(await readFile(join(sessionsDir, `${seat}.json`), "utf8")); } catch { return []; }
    if (String(record?.session_id || "") !== id || !Array.isArray(record.board?.items)) return [];
    return record.board.items
      .filter((one) => one && one.state !== "none")
      .map((one) => ({ key: String(one.id), title: oneLine(one.title || one.words), state: String(one.state || ""), at: Number(one.closedAt || one.at) || 0 }))
      .filter((one) => one.title);
  }

  async function pullsOf(seat) {
    const [known, chosen] = await Promise.all([registry(), links()]);
    const linked = new Set(chosen.filter((one) => one.session === seat).map((one) => one.key));
    const keys = [...new Set([...linked, ...known.filter((one) => one.session === seat).map((one) => one.key)])];
    return keys
      .map((key) => prOf(key))
      .filter((pr) => pr?.title && (pr.mine || linked.has(pr.key)))
      .map((pr) => ({ key: pr.key, repo: pr.repo, number: pr.number, title: pr.title, state: pr.state, url: pr.url, files: pr.files, added: pr.added, removed: pr.removed, at: Date.parse(pr.updatedAt) || 0 }))
      .sort(latest);
  }

  function kinOf(seat) {
    const all = errands();
    const opened = Object.entries(all).filter(([, one]) => one?.by === seat).sort(([, one], [, other]) => (one.at || 0) - (other.at || 0)).map(([name]) => name);
    return { by: all[seat]?.by || "", opened };
  }

  const writtenIn = async (id) => (await everyMemory())
    .filter((one) => one.origin === id)
    .map((one) => ({ id: one.id, title: one.title || one.name, said: oneLine(one.description || one.hook), at: one.at }))
    .sort(latest);

  return async function left({ id, seat }) {
    const chat = String(id || "");
    if (!chat) return { asked: [], prs: [], memories: [], by: "", opened: [] };
    const named = isSeatName(seat) ? seat : "";
    const [asked, prs, written] = await Promise.all([named ? askedIn(chat, named) : [], named ? pullsOf(named) : [], writtenIn(chat)]);
    return { asked, prs, memories: written, ...(named ? kinOf(named) : { by: "", opened: [] }) };
  };
}
