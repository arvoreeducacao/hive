import { eventLine } from "../engine/protocol.mjs";

const TS = "2026-12-01T12:00:00.000Z";

export function syntheticDiary({ turns = 12, streamsPerTurn = 4, textBytes = 600, toolsPerTurn = 1, toolBytes = 200, from = 1 } = {}) {
  const lines = [];
  let seq = from - 1;
  const add = (event) => lines.push(eventLine(++seq, event, TS));
  if (from === 1) {
    add({ type: "driver", subtype: "started" });
    add({ type: "system", subtype: "init", model: "opus" });
  }
  for (let turn = 0; turn < turns; turn++) {
    const content = [{ type: "text", text: `question ${turn} 日本 ü 🌳` }];
    if (turn % 4 === 1) content.push({ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA".repeat(64) } });
    add({ type: "user", subtype: "say", message: { role: "user", content } });
    for (let one = 0; one < streamsPerTurn; one++) add({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: `delta ${turn}.${one}` } } });
    for (let tool = 0; tool < toolsPerTurn; tool++) {
      const id = `tool-${turn}-${tool}`;
      add({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name: "Bash", input: { command: "ls" } }] } });
      add({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: `listing "type":"user" and "type":"result" inside ${"x".repeat(toolBytes)}` }] }, tool_use_result: { stdout: "x".repeat(toolBytes) } });
    }
    if (turn % 3 === 2) add({ type: "user", message: { role: "user", content: "a plain string is not a turn" } });
    if (turn % 5 === 3) add({ type: "system", subtype: "status", nested: { type: "stream_event" }, echo: { type: "result" } });
    add({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: `answer ${turn} `.padEnd(textBytes, "naïve 🌲 ") }] } });
    add({ type: "result", subtype: "success", total_cost_usd: 0.01 });
    if (turn % 2 === 0) add({ type: "driver", subtype: "model_changed", model: "opus" });
  }
  return { lines, seq };
}

export const partialLine = (seq) => eventLine(seq, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "cut short" }] } }, TS).slice(0, 40);

export function diaryText(lines, { ending = "newline" } = {}) {
  const body = lines.join("\n");
  if (ending === "newline") return `${body}\n`;
  if (ending === "unterminated") return body;
  if (ending === "partial") return `${body}\n${partialLine(JSON.parse(lines.at(-1)).seq + 1)}`;
  throw new Error(`unknown ending ${ending}`);
}
