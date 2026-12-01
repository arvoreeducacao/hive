export const START_OVER_ENV = "HIVE_START_OVER_EXTRACT";
export const START_OVER_DEFAULT = 48000;
export const START_OVER_RANGE_K = [8, 128];
const IMAGE_TOKENS = 8192;
const BYTES_PER_TOKEN = 3;

export function startOverBudget(env = process.env) {
  const raw = env?.[START_OVER_ENV];
  if (raw === undefined || raw === "") return START_OVER_DEFAULT;
  const chars = Number(raw);
  if (!Number.isFinite(chars) || chars < 0) return START_OVER_DEFAULT;
  return Math.floor(chars);
}

export function contextGauge(usage) {
  const used = Number(usage?.totalTokens ?? usage?.used) || 0;
  const window = Number(usage?.maxTokens ?? usage?.window) || 0;
  const ceiling = Number(usage?.autoCompactThreshold ?? usage?.ceiling) || 0;
  return used && (ceiling || window) ? { used, window, ceiling } : null;
}

export function startOverDue({ usage, text = "", images = [], budget = START_OVER_DEFAULT }) {
  const gauge = contextGauge(usage);
  if (!budget || !gauge) return false;
  const ceiling = gauge.ceiling || Math.floor(gauge.window * 0.9);
  const asked = Math.ceil(Buffer.byteLength(String(text)) / BYTES_PER_TOKEN) + images.length * IMAGE_TOKENS;
  return gauge.used + asked >= ceiling;
}
