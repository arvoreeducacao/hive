export const POSTER_SIDE = 720;
export const POSTER_WAIT_MS = 4000;
export const POSTER_AT = 0.1;
export const FILMS_KEPT = 4;

const heard = (media, name) => new Promise((done, fail) => {
  media.addEventListener(name, () => done(), { once: true });
  media.addEventListener("error", () => fail(new Error("this device does not play it")), { once: true });
});

const atMost = (work, ms) => {
  let timer = null;
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("the picture of the video took too long")), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

export async function posterOf(file, { make = (tag) => document.createElement(tag), urls = URL, waitMs = POSTER_WAIT_MS } = {}) {
  const url = urls.createObjectURL(file);
  const video = Object.assign(make("video"), { muted: true, playsInline: true, preload: "auto" });
  const draw = async () => {
    const loaded = heard(video, "loadeddata");
    video.src = url;
    video.load();
    await loaded;
    const sought = heard(video, "seeked");
    video.currentTime = Math.min(POSTER_AT, (video.duration || 0) / 2);
    await sought;
    const scale = Math.min(1, POSTER_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = Object.assign(make("canvas"), { width: Math.round(video.videoWidth * scale), height: Math.round(video.videoHeight * scale) });
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.8));
    return blob && { bytes: new Uint8Array(await blob.arrayBuffer()), mime: "image/jpeg", w: canvas.width, h: canvas.height };
  };
  try { return await atMost(draw(), waitMs); }
  catch { return null; }
  finally {
    video.removeAttribute("src");
    video.load();
    urls.revokeObjectURL(url);
  }
}

export function createFilms({ urlOf, drop = () => {}, inUse = () => false, kept = FILMS_KEPT }) {
  const held = new Map();

  function keep(key, blob) {
    if (!key) return "";
    const url = held.get(key)?.url || urlOf(blob);
    held.delete(key);
    held.set(key, { url });
    for (const [other, { url: old }] of [...held]) {
      if (held.size <= kept) break;
      if (other === key || inUse(old)) continue;
      held.delete(other);
      drop(old);
    }
    return url;
  }

  return { keep, urlOf: (key) => held.get(key)?.url || "" };
}
