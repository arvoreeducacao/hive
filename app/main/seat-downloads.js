const { existsSync } = require("node:fs");
const { basename, join } = require("node:path");

const KEPT = 60;
const BEAT_MS = 200;

const cleanName = (raw) => String(raw || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/^\.+/, "").trim().slice(0, 180) || "download";

function freePath(folder, raw, { exists = existsSync, taken = new Set() } = {}) {
  const named = cleanName(raw);
  const dot = named.lastIndexOf(".");
  const stem = dot > 0 ? named.slice(0, dot) : named;
  const tail = dot > 0 ? named.slice(dot) : "";
  const busy = (path) => exists(path) || taken.has(path);
  let path = join(folder, named);
  for (let n = 2; busy(path); n += 1) path = join(folder, `${stem} (${n})${tail}`);
  return path;
}

const STATES = { completed: "done", cancelled: "stopped", interrupted: "failed" };

const pageOf = (raw) => {
  try {
    const { protocol, host, origin, pathname } = new URL(raw);
    return host ? `${origin}${pathname}`.slice(0, 300) : protocol;
  } catch { return ""; }
};

function createSeatDownloads({ folder, tell, shell, exists = existsSync, now = Date.now }) {
  const held = new Map();
  let seq = 0;

  const said = ({ item, told, ...one }) => one;

  function put(record, { soon = false } = {}) {
    if (soon && now() - record.told < BEAT_MS) return;
    record.told = now();
    tell(said(record));
  }

  function keep(record) {
    held.set(record.id, record);
    for (const [id, one] of held) {
      if (held.size <= KEPT) break;
      if (one.state !== "running") held.delete(id);
    }
    put(record);
    return record;
  }

  function pathFor(named) {
    const taken = new Set([...held.values()].filter((one) => one.state === "running").map((one) => one.path));
    return freePath(folder(), named, { exists, taken });
  }

  function take(item, contents) {
    const path = pathFor(item.getFilename());
    item.setSavePath(path);
    const record = keep({
      id: `d${++seq}`, wcId: contents?.id || 0, name: basename(path), path, from: pageOf(item.getURL()),
      bytes: 0, total: item.getTotalBytes() || 0, state: "running", at: now(),
      fresh: !!contents && !contents.isDestroyed?.() && !contents.getURL(),
      item, told: 0
    });
    const read = () => { record.bytes = item.getReceivedBytes(); record.total = item.getTotalBytes() || 0; };
    item.on("updated", (_event, state) => {
      read();
      const before = record.state;
      record.state = state === "interrupted" ? "failed" : "running";
      put(record, { soon: before === record.state });
    });
    item.once("done", (_event, state) => {
      read();
      record.state = STATES[state] || "failed";
      record.item = null;
      put(record);
    });
    return record;
  }

  function made({ path, wcId, bytes }) {
    return said(keep({ id: `d${++seq}`, wcId, name: basename(path), path, from: "", bytes, total: bytes, state: "done", at: now(), fresh: false, item: null, told: 0 }));
  }

  async function act(id, what) {
    const record = held.get(String(id || ""));
    if (!record) return { error: "that download is not on the list anymore" };
    if (what === "cancel") {
      record.item?.cancel();
      return { ok: true };
    }
    if (record.state !== "done" || !exists(record.path)) return { error: "that file is not there anymore" };
    if (what === "reveal") {
      shell.showItemInFolder(record.path);
      return { ok: true };
    }
    if (what !== "open") return { error: "a download is opened, shown or cancelled" };
    const wrong = await shell.openPath(record.path);
    return wrong ? { error: wrong } : { ok: true };
  }

  return { act, made, pathFor, take };
}

module.exports = { cleanName, createSeatDownloads, freePath, pageOf };
