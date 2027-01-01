import { phrase } from "./core.js";
import { calmly } from "./pure-helpers.js";
import { handFollows, handKeys, handPresses, handReads, handSays, handShoots, handSwipes, handTo, handTypes, sayKey } from "./page-hand.js";

const ACT_STALE = 2500;

const TYPES_FOR = 900;

const SHOT_WIDTH = 420;

const played = new Map();

const lines = new Map();

const handOf = (name) => `${name} phone`;

const faceOf = (pane) => [...pane.querySelectorAll(".device-live, .device-screen")].find((one) => !one.hidden && (one.naturalWidth || one.width)) || null;

export function glassBox(face, stage) {
  const width = face.naturalWidth || face.width;
  const height = face.naturalHeight || face.height;
  const box = face.getBoundingClientRect();
  const scale = Math.min(box.width / width, box.height / height);
  if (!(scale > 0) || !Number.isFinite(scale)) return null;
  const drawn = { width: width * scale, height: height * scale };
  return {
    left: box.left - stage.left + (box.width - drawn.width) / 2,
    top: box.top - stage.top + (box.height - drawn.height) / 2,
    ...drawn
  };
}

function glassOf(pane) {
  const face = faceOf(pane);
  const stage = pane.querySelector(".art-stage");
  const box = face && stage ? glassBox(face, stage.getBoundingClientRect()) : null;
  if (!box) return null;
  let glass = stage.querySelector(":scope > .hand-glass");
  if (!glass) {
    glass = document.createElement("div");
    glass.className = "hand-glass";
    stage.append(glass);
  }
  Object.assign(glass.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  return { glass, face, width: box.width };
}

function pictureOf(face) {
  const width = face.naturalWidth || face.width;
  const height = face.naturalHeight || face.height;
  const canvas = document.createElement("canvas");
  canvas.width = SHOT_WIDTH;
  canvas.height = Math.round(SHOT_WIDTH * height / width);
  try {
    canvas.getContext("2d").drawImage(face, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", .7);
  } catch { return ""; }
}

const landed = (name, at) => fetch("/api/device/landed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, at }) }).catch(() => {});

async function play({ name, device, pane, home }, act) {
  const seen = glassOf(pane);
  if (!seen || document.hidden || !pane.isConnected) return;
  const stage = { seat: handOf(name), yard: seen.glass, zoom: seen.width / (device.width || seen.face.naturalWidth || seen.face.width), touch: true, home };
  if (act.kind === "tap") {
    await handTo(stage, act, phrase("Tapping"));
    handPresses(stage);
    return landed(name, act.at);
  }
  if (act.kind === "swipe") {
    await handTo(stage, act, phrase("Swiping"));
    landed(name, act.at);
    return handSwipes(stage, { x: act.x2, y: act.y2 }, act.ms);
  }
  if (act.kind === "shot") {
    await handSays(stage, phrase("Taking a picture"));
    return handShoots(stage, calmly() ? "" : pictureOf(seen.face));
  }
  if (act.kind === "read") {
    await handSays(stage, phrase("Reading the screen"));
    return handReads(stage);
  }
  if (act.kind === "key") {
    await handSays(stage, sayKey(act.key));
    return handKeys(stage, act.key);
  }
  await handSays(stage, phrase("Typing"));
  const rested = handTypes(stage, phrase("Typing"));
  setTimeout(rested, TYPES_FOR);
}

export function playOnDevice(scene, { seen, running }) {
  const { name, device } = scene;
  const last = played.get(name) || 0;
  const fresh = (device?.acts || []).filter((act) => act.at > last);
  if (fresh.length) played.set(name, fresh.at(-1).at);
  handFollows(handOf(name), { seen, running });
  if (!seen) return;
  scene.pane.querySelector(".hand-glass")?.classList.toggle("driving", !!device?.busy);
  for (const act of fresh) {
    if (Date.now() - act.at > ACT_STALE) continue;
    lines.set(name, (lines.get(name) || Promise.resolve()).then(() => play(scene, act)).catch(() => {}));
  }
}
