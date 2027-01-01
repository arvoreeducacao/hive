import { createReadStream } from "node:fs";

const ONE_RANGE = /^bytes=(\d*)-(\d*)$/;

export function rangeOf(asked, size) {
  const m = ONE_RANGE.exec(String(asked || "").trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : { refused: true };
}

export function sendBody(req, res, { file = "", data = null, size = data?.length || 0 }, headers, { open = createReadStream } = {}) {
  const range = rangeOf(req?.headers?.range, size);
  if (range?.refused) {
    res.writeHead(416, { "content-range": `bytes */${size}` });
    return res.end();
  }
  const { start, end } = range || { start: 0, end: size - 1 };
  const about = { ...headers, "accept-ranges": "bytes", "content-length": Math.max(0, end - start + 1), ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) };
  res.writeHead(range ? 206 : 200, about);
  if (data) return res.end(range ? data.subarray(start, end + 1) : data);
  if (!size) return res.end();
  const body = open(file, { start, end });
  body.on("error", () => res.destroy());
  res.on?.("close", () => body.destroy());
  return body.pipe(res);
}
