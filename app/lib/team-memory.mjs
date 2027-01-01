import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { MEMORY_INDEX, joinMemory, readMemory, setField, splitMemory, withText } from "./memory-files.mjs";
import { LINE_ROOM, checkTeamEntry, isTeamFile } from "../../server/team-memory-rules.mjs";

const SERVER_STATES = new Set(["ok", "blocked", "exists", "changed", "gone", "rate", "bad"]);

export function teamFileName(file) {
  const stem = String(file || "").replace(/\.md$/, "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return `${stem || "memoria"}.md`;
}

export function teamCopy(raw, file) {
  const parts = splitMemory(raw);
  if (!parts) return null;
  let frontmatter = setField(parts.frontmatter, "name", file.replace(/\.md$/, ""));
  frontmatter = setField(frontmatter, "metadata.scope", "team");
  frontmatter = frontmatter.filter((line) => !/^\s+originSessionId:/.test(line));
  return joinMemory({ ...parts, frontmatter });
}

const lineOf = (text, room) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, room);

export function teamPayloadOf(memory) {
  const file = teamFileName(memory.file);
  const raw = teamCopy(memory.raw, file);
  if (raw === null) return { payload: null, problems: [{ file, kind: "no-frontmatter" }] };
  const read = readMemory(file, raw);
  const payload = {
    file,
    raw,
    title: lineOf(memory.title || read.name, LINE_ROOM.title),
    hook: lineOf(memory.hook || read.description, LINE_ROOM.hook),
    section: ""
  };
  return { payload, problems: checkTeamEntry(payload) };
}

export function editedPayload(current, { description, body }) {
  let raw;
  try { raw = withText(current.raw, { description, body }); } catch { return { payload: null, problems: [{ file: current.file, kind: "no-frontmatter" }] }; }
  const payload = { file: current.file, raw, title: current.title || "", hook: current.hook || "", section: current.section || "" };
  return { payload, problems: checkTeamEntry(payload) };
}

export async function readTeamFolder(dir) {
  let names = [];
  try { names = await readdir(dir); } catch { return null; }
  const files = {};
  let index = "";
  for (const name of names.sort()) {
    if (name === MEMORY_INDEX) { index = await readFile(join(dir, name), "utf8").catch(() => ""); continue; }
    if (!isTeamFile(name)) continue;
    const raw = await readFile(join(dir, name), "utf8").catch(() => null);
    if (raw !== null) files[name] = raw;
  }
  return Object.keys(files).length ? { files, index } : null;
}

export function createTeamMemoryClient({ server }) {
  const reach = async () => {
    try { return (await server()) || null; } catch { return null; }
  };

  async function call(method, path, payload) {
    const one = await reach();
    if (!one) return { state: "no-server" };
    const said = method === "GET" ? await one.client.get(path) : await one.client.post(path, payload ?? {});
    const body = said.body && typeof said.body === "object" ? said.body : {};
    if (said.ok) return { ...body, state: "ok" };
    if (SERVER_STATES.has(body.state)) return { ...body, why: String(body.error || said.error || "") };
    return { state: "down", why: String(said.error || "the server did not answer") };
  }

  return {
    ready: async () => !!(await reach()),
    state: () => call("GET", "/api/team-memory"),
    history: () => call("GET", "/api/team-memory/history"),
    put: (payload) => call("POST", "/api/team-memory/put", payload),
    remove: (file) => call("POST", "/api/team-memory/delete", { file }),
    undo: (id) => call("POST", "/api/team-memory/undo", { id }),
    importFolder: ({ files, index }) => call("POST", "/api/team-memory/import", { files, index })
  };
}

export function createTeamSender({ team, audit }) {
  const held = new Map();
  return async function send({ key, payload, fresh = false, force = false }) {
    const problems = checkTeamEntry(payload);
    if (problems.length) return { state: "blocked", problems };
    if (!(await team.ready())) return { state: "no-server" };
    const kept = held.get(key);
    let verdict = force && kept?.raw === payload.raw ? { verdict: "held", reason: kept.reason } : await audit(payload);
    if (verdict.verdict !== "ok" && verdict.verdict !== "held") verdict = { verdict: "held", reason: String(verdict.reason || "") };
    if (verdict.verdict === "held" && !force) {
      held.set(key, { raw: payload.raw, reason: verdict.reason });
      return { state: "held", reason: verdict.reason };
    }
    const said = await team.put({ ...payload, audit: verdict, fresh });
    if (said.state === "ok") held.delete(key);
    return { ...said, audit: verdict };
  };
}
