import { request as httpRequest } from "node:http";
import { socketPathFor } from "../door.mjs";

export const ROUTE_WAIT_MS = 2500;
export const APPLY_WAIT_MS = 1500;

export function askRouter({ base, path, payload, timeoutMs = ROUTE_WAIT_MS, request = httpRequest } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(cap);
      resolve(value);
    };
    const cap = setTimeout(() => { call?.destroy?.(); done(null); }, timeoutMs);
    cap.unref?.();
    let call = null;
    try {
      const body = JSON.stringify(payload || {});
      call = request({ socketPath: socketPathFor({ home: base }), path, method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, (res) => {
        let buf = "";
        res.setEncoding("utf8");
        res.on("data", (piece) => { buf += piece; });
        res.on("end", () => {
          try {
            const said = JSON.parse(buf);
            done(res.statusCode < 400 && said?.ok ? said : null);
          } catch {
            done(null);
          }
        });
        res.on("error", () => done(null));
      });
      call.on("error", () => done(null));
      call.write(body);
      call.end();
    } catch {
      done(null);
    }
  });
}

export function within(promise, ms = APPLY_WAIT_MS) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ late: true }), ms); timer.unref?.(); });
  return Promise.race([Promise.resolve(promise).then(() => ({ late: false })), late]).finally(() => clearTimeout(timer));
}

export function subagentRewrite(hookInput, decision) {
  const model = String(decision?.model || "").trim();
  if (!model || !hookInput?.tool_input || typeof hookInput.tool_input !== "object") return {};
  if (String(hookInput.tool_input.model || "").trim()) return {};
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...hookInput.tool_input, model } } };
}
