import { phrase } from "./core.js";
import { filePreviewKind } from "./file-preview.js";

const PLAY_MARK = '<svg class="mc-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.6v12.8a.8.8 0 0 0 1.2.7l10.2-6.4a.8.8 0 0 0 0-1.4L9.7 4.9a.8.8 0 0 0-1.2.7Z"/></svg>';

const KEPT_FILE = /\/(?:shots\/[^/]+|assets)\/files\/|\/hive\/assets\//;

const SHOWN = new Set(["video", "image", "audio", "pdf"]);

const PAGED = /\.(?:pdf|docx?|xlsx?|pptx?|pages|numbers|key|rtf|odt)$/i;

const ON_THE_SERVER = /\/hive\/assets\/[0-9a-z]{10,12}-([^/]+)$/;

const mediaName = (path) => ON_THE_SERVER.exec(path)?.[1] || String(path || "").split(/[\\/]/).pop() || String(path || "");

const mediaKind = (name, type = "") => filePreviewKind(name, type);

const isMedia = (path) => KEPT_FILE.test(path) || SHOWN.has(mediaKind(path));

const hasPages = (name) => PAGED.test(String(name || ""));

function durationSays(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const all = Math.max(seconds > 0 ? 1 : 0, Math.round(seconds));
  const h = Math.floor(all / 3600);
  const m = Math.floor((all % 3600) / 60);
  const s = String(all % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function kindSays(kind, name) {
  if (kind === "video") return phrase("Video");
  if (kind === "image") return phrase("Image");
  if (kind === "audio") return phrase("Audio");
  const ext = String(name || "").split(".").pop();
  return ext && ext !== name && ext.length <= 5 ? ext.toUpperCase() : phrase("File");
}

const askOf = ({ path, where, seat }) => new URLSearchParams({ path, where: where === "cloud" ? "cloud" : "local", name: seat || "" });

const mediaSrc = (item) => `/api/${item.kind === "image" ? "image" : "attachment"}?${askOf(item)}`;

const posterSrc = (item) => `/api/media/poster?${askOf(item)}`;

const factsSrc = (item) => `/api/media/facts?${askOf(item)}`;

function mediaItem(path, { seat = "", where = "local", name = "", size = 0, type = "" } = {}) {
  const said = name || mediaName(path);
  return { path, name: said, seat, where: where === "cloud" ? "cloud" : "local", kind: mediaKind(said, type) || "file", size };
}

const FILE_MENTION = /(^|[\s([{'"])@(?:"(\/[^"\n]+)"|(\/[\w./~-]*[\w~-]))/g;

function mentionsLifted(text, lift) {
  return String(text ?? "").replace(FILE_MENTION, (whole, before, quoted, bare) => {
    const path = quoted || bare;
    const put = isMedia(path) ? lift(path) : null;
    return put === null ? whole : `${before}${put}`;
  });
}

function splitMedia(text) {
  const paths = [];
  const rest = mentionsLifted(text, (path) => {
    paths.push(path);
    return "";
  });
  return paths.length ? { paths, text: rest.replace(/[ \t]{2,}/g, " ").trim() } : { paths, text: String(text ?? "") };
}

export { PLAY_MARK, durationSays, factsSrc, hasPages, isMedia, kindSays, mediaItem, mediaKind, mediaName, mediaSrc, mentionsLifted, posterSrc, splitMedia };
