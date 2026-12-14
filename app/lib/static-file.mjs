import { createReadStream, statSync } from "node:fs";

export const REVALIDATE = "no-cache";

export function etagOf(stat) {
  return `"${[stat.size, Math.round(stat.mtimeMs * 1000), stat.ino].map((n) => Number(n).toString(36)).join("-")}"`;
}

export function stillFresh(ifNoneMatch, etag) {
  if (!ifNoneMatch || !etag) return false;
  return String(ifNoneMatch).split(",").map((one) => one.trim().replace(/^W\//, "")).some((one) => one === "*" || one === etag);
}

export function fileStat(file, stat = statSync) {
  try {
    const found = stat(file);
    return found.isFile() ? found : null;
  } catch { return null; }
}

export function answerUnchanged(req, res, headers, etag) {
  if (!stillFresh(req.headers["if-none-match"], etag)) return false;
  res.writeHead(304, { "cache-control": headers["cache-control"] || REVALIDATE, etag });
  res.end();
  return true;
}

export function sendFile(req, res, file, headers, { stat = statSync, open = createReadStream } = {}) {
  const found = fileStat(file, stat);
  if (!found) {
    res.writeHead(404);
    return res.end();
  }
  const etag = etagOf(found);
  if (answerUnchanged(req, res, headers, etag)) return;
  res.writeHead(200, { ...headers, etag });
  const body = open(file);
  body.on("error", () => res.destroy());
  return body.pipe(res);
}
