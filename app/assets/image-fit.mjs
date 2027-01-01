import { IMAGE_BYTES, IMAGE_MAX_EDGE, isHeic } from "./drops.mjs";

const QUALITY_STEPS = [0.92, 0.85, 0.78, 0.68];

const EDGE_STEPS = [1, 0.75, 0.55];

const SAME_FORMAT = new Set(["image/png", "image/jpeg"]);

function fitWithin(width, height, edge = IMAGE_MAX_EDGE) {
  const longest = Math.max(width, height);
  if (!longest || longest <= edge) return { width, height, scaled: false };
  const scale = edge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), scaled: true };
}

const jpegNameOf = (name) => `${String(name || "image").replace(/\.[A-Za-z0-9]{1,8}$/, "") || "image"}.jpg`;

async function decodeBitmap(blob) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return null;
  try { return await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch { return null; }
}

async function encodeBitmap(bitmap, { width, height, type, quality, matte = false }) {
  const canvas = new OffscreenCanvas(width, height);
  const paint = canvas.getContext("2d");
  if (matte) {
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, width, height);
  }
  paint.imageSmoothingQuality = "high";
  paint.drawImage(bitmap, 0, 0, width, height);
  return canvas.convertToBlob({ type, quality });
}

async function squeezeWithin(bitmap, { forceJpeg = false } = {}) {
  const probe = forceJpeg ? null : await encodeBitmap(bitmap, { width: 1, height: 1, type: "image/webp", quality: 0.9 }).catch(() => null);
  const type = probe?.type === "image/webp" ? "image/webp" : "image/jpeg";
  const edge = Math.min(IMAGE_MAX_EDGE, Math.max(bitmap.width, bitmap.height));
  for (const step of EDGE_STEPS) {
    const size = fitWithin(bitmap.width, bitmap.height, Math.round(edge * step));
    for (const quality of QUALITY_STEPS) {
      const blob = await encodeBitmap(bitmap, { ...size, type, quality, matte: type === "image/jpeg" });
      if (blob.size <= IMAGE_BYTES) return { blob, type };
    }
  }
  return null;
}

const renamedTo = (name, type) => (type === "image/jpeg" ? jpegNameOf(name) : type === "image/webp" ? `${String(name).replace(/\.[A-Za-z0-9]{1,8}$/, "")}.webp` : name);

export async function prepareImage(file) {
  const heic = isHeic(file);
  const bitmap = await decodeBitmap(file);
  if (!bitmap) {
    if (heic) return { blob: file, name: jpegNameOf(file.name), convert: true, sourceName: file.name };
    if (typeof createImageBitmap === "function" && typeof OffscreenCanvas === "function") return { error: "unreadable" };
    return file.size <= IMAGE_BYTES ? { blob: file, name: file.name } : { error: "too-large" };
  }
  try {
    const type = heic ? "image/jpeg" : String(file.type || "").toLowerCase();
    const size = fitWithin(bitmap.width, bitmap.height);
    let blob = file;
    let name = file.name;
    if (heic || (size.scaled && SAME_FORMAT.has(type))) {
      blob = await encodeBitmap(bitmap, { ...size, type: heic ? "image/jpeg" : type, quality: 0.92 });
      name = heic ? jpegNameOf(file.name) : file.name;
    }
    if (blob.size <= IMAGE_BYTES) return { blob, name };
    const squeezed = await squeezeWithin(bitmap, { forceJpeg: heic });
    return squeezed ? { blob: squeezed.blob, name: renamedTo(file.name, squeezed.type) } : { error: "too-large" };
  } finally {
    bitmap.close?.();
  }
}
