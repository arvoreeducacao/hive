export const VOICE_LONGEST_MS = 4 * 60 * 1000;

const CURVE = 255;
const BEND = Math.log(1 + CURVE);

export function packVoice(pcm) {
  const out = new Uint8Array(pcm.length);
  for (let at = 0; at < pcm.length; at += 1) {
    const one = Math.max(-1, Math.min(1, pcm[at] || 0));
    out[at] = Math.round((Math.sign(one) * (Math.log(1 + CURVE * Math.abs(one)) / BEND) + 1) * 127.5);
  }
  return out;
}

export function unpackVoice(bytes) {
  const out = new Float32Array(bytes.length);
  for (let at = 0; at < bytes.length; at += 1) {
    const one = bytes[at] / 127.5 - 1;
    out[at] = Math.sign(one) * ((Math.pow(1 + CURVE, Math.abs(one)) - 1) / CURVE);
  }
  return out;
}
