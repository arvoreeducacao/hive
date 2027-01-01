import { basename } from "node:path";

const askedIn = (url) => ({
  path: url.searchParams.get("path") || "",
  where: url.searchParams.get("where") === "cloud" ? "cloud" : "local",
  session: url.searchParams.get("name") || ""
});

export function registerMediaRoutes(on, { readAttachment, posterOf }) {
  on("GET", "/api/media/facts", async (req, res, url, json) => {
    const found = await readAttachment(askedIn(url));
    if (found.error) return json({ error: found.error }, 404);
    return json({ size: found.size ?? found.data?.length ?? 0, type: found.type });
  });

  on("GET", "/api/media/poster", async (req, res, url, json) => {
    const asked = askedIn(url);
    const found = await readAttachment(asked);
    if (found.error) return json({ error: found.error }, 404);
    const poster = await posterOf({ file: found.file, data: found.data, name: basename(asked.path) });
    if (!poster) return json({ error: "this file has no picture" }, 404);
    res.writeHead(200, { "content-type": "image/png", "cache-control": "private, max-age=3600", "content-length": poster.length, "x-content-type-options": "nosniff" });
    return res.end(poster);
  });
}
