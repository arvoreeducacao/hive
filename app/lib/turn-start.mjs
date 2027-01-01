import { open } from "node:fs/promises";

const ENDS_A_TURN = new Set(["started", "exit", "terminated"]);
const SAYS_SOMETHING = new Set(["assistant", "user", "stream_event"]);

const endsATurn = (e) => e.type === "result" || (e.type === "driver" && ENDS_A_TURN.has(e.subtype));

function eventOf(line) {
  try { return JSON.parse(line); } catch { return null; }
}

/* a long turn outgrows the tail we read, so its start is only trusted when the boundary before it
   is in view; otherwise the start seen on an earlier read stands, and none is better than a guess. */
export function turnStartOf(tail) {
  let since = "", seen = false;
  for (const line of String(tail || "").split("\n")) {
    const e = eventOf(line);
    if (!e || e.replayed) continue;
    if (endsATurn(e)) { since = ""; seen = true; continue; }
    if (!since && SAYS_SOMETHING.has(e.type)) since = String(e.ts || "");
  }
  return seen ? since : null;
}

export async function turnStartBehind(file, { chunk = 1 << 20, ceiling = 1 << 25 } = {}) {
  let handle;
  try {
    handle = await open(file, "r");
    const { size } = await handle.stat();
    let end = size, since = "", carry = Buffer.alloc(0);
    while (end > 0 && size - end < ceiling) {
      const start = Math.max(0, end - chunk);
      const piece = Buffer.alloc(end - start);
      await handle.read(piece, 0, piece.length, start);
      const bytes = Buffer.concat([piece, carry]);
      const cut = start > 0 ? bytes.indexOf(10) : -1;
      if (start > 0 && cut < 0) { carry = bytes; end = start; continue; }
      carry = bytes.subarray(0, cut + 1);
      const lines = bytes.subarray(cut + 1).toString("utf8").split("\n");
      for (let at = lines.length - 1; at >= 0; at--) {
        const e = eventOf(lines[at]);
        if (!e || e.replayed) continue;
        if (endsATurn(e)) return since;
        if (SAYS_SOMETHING.has(e.type)) since = String(e.ts || "");
      }
      end = start;
    }
    return end > 0 ? "" : since;
  } catch {
    return "";
  } finally {
    await handle?.close();
  }
}
