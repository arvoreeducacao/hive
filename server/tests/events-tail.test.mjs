import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linesBackward, readRows, scanHistory, seqOf, turnsCut } from "../events-tail.mjs";
import { eventLine } from "../engine/protocol.mjs";

function scratch(name, text) {
  const dir = mkdtempSync(join(tmpdir(), "events-tail-"));
  const file = join(dir, name);
  writeFileSync(file, text);
  return { file, gone: () => rmSync(dir, { recursive: true, force: true }) };
}

const say = (seq, text) => eventLine(seq, { type: "user", subtype: "say", message: { role: "user", content: [{ type: "text", text }] } });
const toolResult = (seq) => eventLine(seq, { type: "user", message: { role: "user", content: [{ type: "tool_result", content: 'looks like "type":"user" inside' }] } });
const answer = (seq, text) => eventLine(seq, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
const result = (seq) => eventLine(seq, { ttft_ms: 1, type: "result", subtype: "success" });
const stream = (seq) => eventLine(seq, { type: "stream_event", event: { delta: "…" } });

function conversation(turns, { withStream = false, withTools = false } = {}) {
  const lines = [];
  let seq = 0;
  for (let turn = 0; turn < turns; turn++) {
    lines.push(say(++seq, `pergunta ${turn} çãé`));
    if (withStream) lines.push(stream(++seq));
    if (withTools) lines.push(toolResult(++seq));
    lines.push(answer(++seq, `resposta ${turn} `.repeat(20)));
    lines.push(result(++seq));
  }
  return lines;
}

test("linesBackward walks the file from the end, whole lines, across chunk edges and multibyte characters", () => {
  const lines = ["primeira ação", "", "segunda çãé linha bem mais comprida que o bloco", "terceira 🌳"];
  const { file, gone } = scratch("a.ndjson", lines.join("\n") + "\n");
  try {
    for (const chunk of [1, 3, 7, 64, 1 << 20]) {
      assert.deepEqual([...linesBackward(file, chunk)], ["terceira 🌳", "segunda çãé linha bem mais comprida que o bloco", "primeira ação"], `chunk ${chunk}`);
    }
  } finally {
    gone();
  }
  const noTail = scratch("b.ndjson", "só uma\nduas");
  try {
    assert.deepEqual([...linesBackward(noTail.file, 4)], ["duas", "só uma"]);
  } finally {
    noTail.gone();
  }
});

test("seqOf reads the sequence the driver writes first on every line, and nothing else", () => {
  assert.equal(seqOf('{"seq":42,"ts":"x","type":"result"}'), 42);
  assert.equal(seqOf('{"seq":7}'), 7);
  assert.equal(seqOf('{"ts":"x","seq":9}'), null);
  assert.equal(seqOf("garbage"), null);
});

test("scanHistory walks back from the end without blocking, stops at from, and stops once the phone tail is full", async () => {
  const lines = conversation(40, { withStream: true });
  const { file, gone } = scratch("d.ndjson", lines.join("\n") + "\n");
  try {
    const after = await scanHistory(file, { from: 156, chunkBytes: 256 });
    assert.deepEqual(after.rows.map((row) => row.event.seq), [157, 159, 160]);
    assert.equal(after.seq, 160);

    const all = await scanHistory(file, { chunkBytes: 256 });
    assert.equal(all.whole, true);
    assert.equal(all.rows.length, 120, "stream events never come back");
    assert.equal(all.rows[0].event.seq, 1);

    const tail = await scanHistory(file, { want: { results: 4, floor: 20, weight: 100 }, chunkBytes: 256 });
    assert.equal(tail.whole, false);
    const earliestResult = tail.rows.findIndex((row) => row.event.type === "result");
    assert.ok(tail.rows.length - 1 - earliestResult >= 20, "at least the floor of rows after the earliest result");
    assert.ok(tail.rows.length < 120, "it stopped before the start of the file");
  } finally {
    gone();
  }
});

test("readRows reads only the bytes asked for, drops the raw stream and everything from before on", async () => {
  const lines = conversation(6, { withStream: true });
  const text = lines.join("\n") + "\n";
  const { file, gone } = scratch("e.ndjson", text);
  try {
    const start = Buffer.byteLength(lines.slice(0, 8).join("\n") + "\n");
    const end = Buffer.byteLength(lines.slice(0, 16).join("\n") + "\n");
    const rows = await readRows(file, start, end, { sliceBytes: 64 });
    assert.deepEqual(rows.map((row) => row.event.seq), [9, 11, 12, 13, 15, 16]);
    const page = await readRows(file, 0, Buffer.byteLength(text), { before: 6 });
    assert.deepEqual(page.map((row) => row.event.seq), [1, 3, 4, 5]);
    assert.deepEqual(await readRows(file, 10, 10), []);
  } finally {
    gone();
  }
});

test("turnsCut picks the byte range of the last turns, or of the turns before an edge", () => {
  const snapshot = { marks: [[0, 1, 0], [100, 5, 3], [200, 9, 6], [300, 13, 9]], humans: 4, size: 400 };
  assert.deepEqual(turnsCut(snapshot, { turns: 2 }), { start: 200, end: 400, more: true, shown: 2, total: 4, rowsBefore: 6 });
  assert.deepEqual(turnsCut(snapshot, { turns: 10 }), { start: 0, end: 400, more: false, shown: 4, total: 4, rowsBefore: 0 });
  assert.deepEqual(turnsCut(snapshot, { turns: 2, before: 13 }), { start: 100, end: 300, more: true, shown: 2, total: 3, rowsBefore: 3 });
  assert.deepEqual(turnsCut(snapshot, { turns: 2, before: 7 }), { start: 0, end: 200, more: false, shown: 2, total: 2, rowsBefore: 0 });
  assert.deepEqual(turnsCut(snapshot, { turns: 2, before: 1 }), { start: 0, end: 0, more: false, shown: 0, total: 0, rowsBefore: 0 });
  assert.deepEqual(turnsCut({ marks: [], humans: 0, size: 50 }, { turns: 5 }), { start: 0, end: 50, more: false, shown: 0, total: 0, rowsBefore: 0 });
});
