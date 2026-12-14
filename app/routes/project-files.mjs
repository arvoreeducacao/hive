import { isProjectPath } from "../lib/project-files.mjs";

const HIGHLIGHT_BYTES = 200000;
const HIGHLIGHT_LINES = 20000;

const SAVE_REFUSED = { big: 413, outside: 403, folder: 400, missing: 404, gone: 404 };

export function downloadDisposition(path) {
  const name = String(path || "").split("/").pop() || "file";
  const plain = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export function registerProjectFileRoutes(on, { isSeatName, projectFiles, languageOf, paintLines }) {
  const seatAsked = (url) => ({
    name: url.searchParams.get("name"),
    where: url.searchParams.get("where") === "cloud" ? "cloud" : "local",
    tree: String(url.searchParams.get("tree") || "")
  });

  on(null, "/api/tree", async (req, res, url, json) => {
    const asked = seatAsked(url);
    const dir = String(url.searchParams.get("dir") || "");
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    if (dir && !isProjectPath(dir)) return json({ error: "that is not a folder I will list" }, 400);
    try {
      return json(await projectFiles.tree({ ...asked, dir, q: String(url.searchParams.get("q") || "").slice(0, 200), force: !!url.searchParams.get("force") }));
    } catch (e) {
      return json({ state: "unread", error: String(e?.message || e).slice(0, 160) });
    }
  });

  on(null, "/api/tree/file", async (req, res, url, json) => {
    const asked = seatAsked(url);
    const path = String(url.searchParams.get("path") || "");
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    if (!isProjectPath(path)) return json({ error: "that is not a path I will read" }, 400);
    let read;
    try {
      read = await projectFiles.file({ ...asked, path });
    } catch (e) {
      return json({ path, state: "unread", error: String(e?.message || e).slice(0, 160) });
    }
    if (read.state !== "ok") return json({ path, ...read });
    const language = languageOf(path);
    const small = read.text.length <= HIGHLIGHT_BYTES && read.text.split("\n").length <= HIGHLIGHT_LINES;
    return json({ path, state: "ok", size: read.size, text: read.text, language, lines: paintLines(read.text, small ? language : "") });
  });

  on(null, "/api/tree/download", async (req, res, url, json) => {
    const asked = seatAsked(url);
    const path = String(url.searchParams.get("path") || "");
    if (!isSeatName(asked.name)) return json({ error: "unknown session" }, 400);
    if (!isProjectPath(path)) return json({ error: "that is not a path I will read" }, 400);
    let read;
    try {
      read = await projectFiles.saved({ ...asked, path });
    } catch (e) {
      return json({ path, state: "unread", error: String(e?.message || e).slice(0, 160) }, 502);
    }
    if (read.state !== "ok") return json({ path, ...read }, SAVE_REFUSED[read.state] || 502);
    res.writeHead(200, {
      "content-type": "application/octet-stream",
      "content-disposition": downloadDisposition(path),
      "content-length": read.bytes.length,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox"
    });
    return res.end(read.bytes);
  });
}
