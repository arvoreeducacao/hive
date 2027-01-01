import { factsSrc, hasPages, mediaSrc, posterSrc } from "./media-face.js";

const KEPT = 120;
const FRAME_EDGE = 640;
const FRAME_AT_S = 1;
const PATIENCE_MS = 9000;
const VIDEOS_AT_ONCE = 2;
const LOOK_AGAIN_MS = 20_000;

const held = new Map();
const ofBlob = new WeakMap();
const waiting = [];
let looking = 0;

const keyOf = (item) => `${item.where}|${item.path.startsWith("/") || item.path.startsWith("~") ? "" : item.seat}|${item.path}`;

const rowOf = (item) => (item.blob ? ofBlob.get(item.blob) : item.path ? held.get(keyOf(item)) : null) || null;

const knownFacts = (item) => rowOf(item)?.facts || null;

function freePicture(facts) {
  if (facts?.poster?.startsWith("blob:")) URL.revokeObjectURL(facts.poster);
}

function letGo(row) {
  const blob = row.of?.deref();
  if (blob) ofBlob.delete(blob);
  row.left = true;
  freePicture(row.facts);
}

function keep(item, row) {
  if (item.blob) {
    ofBlob.set(item.blob, row);
    row.of = new WeakRef(item.blob);
  }
  if (!item.path) return row;
  const key = keyOf(item);
  held.delete(key);
  held.set(key, row);
  while (held.size > KEPT) {
    const [oldest, gone] = held.entries().next().value;
    held.delete(oldest);
    letGo(gone);
  }
  return row;
}

function dropFacts(blob) {
  const row = blob && ofBlob.get(blob);
  if (row && ![...held.values()].includes(row)) letGo(row);
}

function carryFacts(item) {
  const row = (item.kind === "video" || item.kind === "image") && item.blob && item.path && ofBlob.get(item.blob);
  if (row && held.get(keyOf(item)) !== row) keep(item, row);
}

async function inTurn(work) {
  if (looking >= VIDEOS_AT_ONCE) await new Promise((go) => waiting.push(go));
  else looking += 1;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else looking -= 1;
  }
}

function heard(el, name) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("slow")), PATIENCE_MS);
    el.addEventListener(name, () => { clearTimeout(timer); resolve(); }, { once: true });
    el.addEventListener("error", () => { clearTimeout(timer); reject(new Error("unreadable")); }, { once: true });
  });
}

function frameOf(video) {
  const scale = Math.min(1, FRAME_EDGE / Math.max(video.videoWidth, video.videoHeight, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : ""), "image/webp", .82));
}

async function lookAtVideo(src) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const said = { duration: 0, width: 0, height: 0, poster: "" };
  try {
    const ready = heard(video, "loadedmetadata");
    video.src = src;
    await ready;
    said.duration = Number.isFinite(video.duration) ? video.duration : 0;
    said.width = video.videoWidth;
    said.height = video.videoHeight;
    if (!said.width) return said;
    const there = heard(video, "seeked");
    video.currentTime = Math.min(FRAME_AT_S, (said.duration || 0) / 4);
    await there;
    said.poster = await frameOf(video);
  } catch {
    return said;
  } finally {
    video.removeAttribute("src");
    video.load?.();
  }
  return said;
}

async function ofBytes(item, blob) {
  if (item.kind === "image") return { size: blob.size, poster: URL.createObjectURL(blob) };
  if (item.kind !== "video") return { size: blob.size, poster: "" };
  const src = URL.createObjectURL(blob);
  try { return { size: blob.size, ...await inTurn(() => lookAtVideo(src)) }; } finally { URL.revokeObjectURL(src); }
}

async function ofFile(item) {
  if (item.where === "cloud" && item.kind === "video") {
    const r = await fetch(mediaSrc(item));
    return r.ok ? ofBytes(item, await r.blob()) : { gone: true };
  }
  const r = await fetch(factsSrc(item));
  if (r.status === 404 && item.kind !== "image") return { gone: true };
  const size = r.ok ? Number((await r.json()).size) || 0 : 0;
  if (item.kind === "image") return { size, poster: mediaSrc(item) };
  if (item.kind !== "video") return { size, poster: hasPages(item.name) ? posterSrc(item) : "" };
  const seen = await inTurn(() => lookAtVideo(mediaSrc(item)));
  return { size, ...seen, poster: seen.poster || posterSrc(item) };
}

function learnFacts(item) {
  const had = rowOf(item);
  if (had) return had.asked;
  const row = keep(item, { facts: null, asked: null });
  row.asked = (item.blob ? ofBytes(item, item.blob) : ofFile(item))
    .catch(() => ({ size: 0, poster: "", missed: true }))
    .then((facts) => {
      if ((facts.missed || facts.gone) && item.path) setTimeout(() => { if (held.get(keyOf(item)) === row) held.delete(keyOf(item)); }, LOOK_AGAIN_MS);
      if (row.left) freePicture(facts);
      else row.facts = facts;
      return facts;
    });
  return row.asked;
}

export { KEPT, carryFacts, dropFacts, knownFacts, learnFacts };
