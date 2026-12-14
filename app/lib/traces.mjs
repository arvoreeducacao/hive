import { readFileSync } from "node:fs";
import { appendFile, mkdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";

export const TRACE_FILE_MAX = 10 * 1024 * 1024;
export const TRACE_FILES_KEPT = 5;
export const TRACE_FLUSH_MS = 1000;
export const TRACE_FLUSH_AT = 200;
export const STALL_MS = 2000;
export const STALL_BUSY_SHARE = 0.5;
const OTLP_BATCH_MAX = 500;

export const stallKind = ({ ms, cpuUserMs = 0, cpuSystemMs = 0 }) => (ms > 0 && (cpuUserMs + cpuSystemMs) / ms >= STALL_BUSY_SHARE ? "busy" : "away");

export function createTraces({ dir, now = () => Date.now(), fileMax = TRACE_FILE_MAX, kept = TRACE_FILES_KEPT, flushMs = TRACE_FLUSH_MS, flushAt = TRACE_FLUSH_AT, otlp = "", send = (url, body) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body }), service = "hive" } = {}) {
  const file = join(dir, "traces.ndjson");
  const outbox = [];
  let waiting = [];
  let leaving = [];
  let size = -1;
  let timer = null;
  let writing = Promise.resolve();

  async function rotate() {
    try {
      await rm(join(dir, `traces.${kept - 1}.ndjson`), { force: true });
      for (let n = kept - 2; n >= 1; n--) await rename(join(dir, `traces.${n}.ndjson`), join(dir, `traces.${n + 1}.ndjson`)).catch(() => {});
      await rename(file, join(dir, "traces.1.ndjson"));
      size = 0;
    } catch {
      size = -1;
    }
  }

  async function drain() {
    if (!waiting.length) return;
    leaving = waiting;
    waiting = [];
    try {
      await mkdir(dir, { recursive: true });
      if (size < 0) size = await stat(file).then((held) => held.size, () => 0);
      let chunk = "";
      for (const line of leaving) {
        if (size >= fileMax) {
          if (chunk) await appendFile(file, chunk);
          chunk = "";
          await rotate();
          if (size < 0) size = await stat(file).then((held) => held.size, () => 0);
        }
        chunk += line;
        size += Buffer.byteLength(line);
      }
      if (chunk) await appendFile(file, chunk);
    } catch {
      size = -1;
    }
    leaving = [];
  }

  function settle() {
    if (timer) clearTimeout(timer);
    timer = null;
    writing = writing.then(drain, drain);
    return writing;
  }

  function write(span) {
    waiting.push(`${JSON.stringify(span)}\n`);
    if (waiting.length >= flushAt) settle();
    else if (!timer) {
      timer = setTimeout(settle, flushMs);
      timer.unref?.();
    }
    if (otlp) {
      outbox.push(span);
      if (outbox.length > OTLP_BATCH_MAX) outbox.splice(0, outbox.length - OTLP_BATCH_MAX);
    }
  }

  function span(name, attrs = {}) {
    const start = now();
    return (extra = {}) => {
      const done = { name, start, ms: now() - start, ...attrs, ...extra };
      write(done);
      return done;
    };
  }

  function read() {
    let onDisk = "";
    try { onDisk = readFileSync(file, "utf8"); } catch {}
    const spans = [];
    for (const line of [...onDisk.split("\n"), ...leaving, ...waiting]) {
      if (!line.trim()) continue;
      try { spans.push(JSON.parse(line)); } catch {}
    }
    return spans;
  }

  function summary({ top = 15 } = {}) {
    const groups = new Map();
    let stalls = 0;
    let busy = 0;
    for (const one of read()) {
      if (one.name === "event_loop.stall") {
        stalls += 1;
        if ((one.kind || stallKind(one)) === "busy") busy += 1;
        continue;
      }
      const key = `${one.method || ""} ${one.route || one.name}`.trim();
      const g = groups.get(key) || { route: key, n: 0, errors: 0, ms: [] };
      g.n += 1;
      if (Number(one.status) >= 500) g.errors += 1;
      g.ms.push(Number(one.ms) || 0);
      groups.set(key, g);
    }
    const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
    const routes = [...groups.values()].map((g) => {
      const sorted = g.ms.sort((a, b) => a - b);
      return { route: g.route, n: g.n, errors: g.errors, p50: pct(sorted, 0.5), p95: pct(sorted, 0.95), max: sorted.at(-1) || 0 };
    }).sort((a, b) => b.p95 - a.p95).slice(0, top);
    return { routes, stalls, busy, away: stalls - busy };
  }

  function otlpBody(spans) {
    const nano = (ms) => String(BigInt(Math.round(ms)) * 1000000n);
    const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const attr = (key, value) => ({ key, value: typeof value === "number" ? { doubleValue: value } : { stringValue: String(value) } });
    return JSON.stringify({
      resourceSpans: [{
        resource: { attributes: [attr("service.name", service)] },
        scopeSpans: [{
          scope: { name: "hive" },
          spans: spans.map((one) => ({
            traceId: hex(16), spanId: hex(8), name: one.route ? `${one.method} ${one.route}` : one.name, kind: 2,
            startTimeUnixNano: nano(one.start), endTimeUnixNano: nano(one.start + one.ms),
            status: { code: Number(one.status) >= 500 ? 2 : 1 },
            attributes: Object.entries(one).filter(([key]) => !["name", "start", "ms"].includes(key)).map(([key, value]) => attr(key, value))
          }))
        }]
      }]
    });
  }

  async function flush() {
    if (!otlp || !outbox.length) return 0;
    const batch = outbox.splice(0, outbox.length);
    try { await send(`${otlp.replace(/\/$/, "")}/v1/traces`, otlpBody(batch)); } catch {}
    return batch.length;
  }

  function watchLoop({ every = 500, stall = STALL_MS, later = setInterval } = {}) {
    let last = now();
    let cpu = process.cpuUsage();
    const timer = later(() => {
      const at = now();
      const late = at - last - every;
      if (late >= stall) {
        const used = process.cpuUsage(cpu);
        const stall = { name: "event_loop.stall", start: last, ms: late, cpuUserMs: Math.round(used.user / 1000), cpuSystemMs: Math.round(used.system / 1000) };
        write({ ...stall, kind: stallKind(stall) });
      }
      last = at;
      cpu = process.cpuUsage();
    }, every);
    timer.unref?.();
    return timer;
  }

  return { span, write, read, summary, flush, settle, watchLoop, otlpBody };
}
