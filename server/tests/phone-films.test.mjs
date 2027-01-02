import test from "node:test";
import assert from "node:assert/strict";
import { createFilms, posterOf } from "../phone/films.mjs";

function screen({ breaks = "", width = 1320, height = 2868, duration = 12 } = {}) {
  const seen = { revoked: [], drawn: null, at: 0 };
  const video = () => {
    const ears = {};
    const hear = (name) => queueMicrotask(() => { for (const ear of ears[breaks === name ? "error" : name] || []) ear(); });
    return {
      videoWidth: width, videoHeight: height, duration,
      addEventListener: (name, ear) => { (ears[name] ||= []).push(ear); },
      removeAttribute() { this.src = ""; },
      load() { if (this.src && breaks !== "silent") hear("loadeddata"); },
      set currentTime(at) { seen.at = at; hear("seeked"); }
    };
  };
  const canvas = () => ({
    getContext: () => ({ drawImage: (film, x, y, w, h) => { seen.drawn = [w, h]; } }),
    toBlob: (done) => done(new Blob([new Uint8Array([7, 8])]))
  });
  return { seen, make: (tag) => (tag === "video" ? video() : canvas()), urls: { createObjectURL: () => "blob:film", revokeObjectURL: (url) => seen.revoked.push(url) } };
}

test("a video gets a small picture of its start", async () => {
  const it = screen();
  const poster = await posterOf({}, it);
  assert.deepEqual({ ...poster, bytes: [...poster.bytes] }, { bytes: [7, 8], mime: "image/jpeg", w: 331, h: 720 });
  assert.deepEqual(it.seen.drawn, [331, 720]);
  assert.equal(it.seen.at, 0.1);
  assert.deepEqual(it.seen.revoked, ["blob:film"]);
});

test("a video this phone does not play, or that takes too long, goes without a picture", async () => {
  for (const breaks of ["loadeddata", "seeked", "silent"]) {
    const it = screen({ breaks });
    assert.equal(await posterOf({}, { ...it, waitMs: 20 }), null, breaks);
    assert.deepEqual(it.seen.revoked, ["blob:film"], breaks);
  }
});

test("the videos already here are kept up to a few, and one on the screen never goes", () => {
  const dropped = [];
  const films = createFilms({ urlOf: (blob) => `blob:${blob}`, drop: (url) => dropped.push(url), inUse: (url) => url === "blob:a", kept: 2 });
  assert.equal(films.keep("a", "a"), "blob:a");
  films.keep("b", "b");
  films.keep("c", "c");
  assert.deepEqual(dropped, ["blob:b"]);
  assert.equal(films.urlOf("a"), "blob:a");
  assert.equal(films.urlOf("b"), "");
  assert.equal(films.keep("a", "other"), "blob:a", "the same video keeps its address");
});
