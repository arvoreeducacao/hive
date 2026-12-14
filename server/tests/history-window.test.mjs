import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSessions } from "../sessions.mjs";
import { wholeFileHistory } from "./whole-file-history.mjs";
import { diaryText, partialLine, syntheticDiary } from "./synthetic-diary.mjs";

function bench(name) {
  const base = mkdtempSync(join(tmpdir(), "history-window-"));
  mkdirSync(join(base, "events"), { recursive: true });
  const file = join(base, "events", `${name}.ndjson`);
  const sessions = createSessions({ base, driver: "/never/started" });
  return { base, file, sessions, gone: () => { sessions.stop(); rmSync(base, { recursive: true, force: true }); } };
}

function asksFor(lines) {
  const seqs = lines.map((line) => JSON.parse(line).seq);
  const humans = lines.filter((line) => line.includes('"subtype":"say"') && line.includes('"content":[')).map((line) => JSON.parse(line).seq);
  const asks = [
    [0, {}],
    [0, { window: "turns" }],
    [0, { window: "turns", turns: 1 }],
    [0, { window: "turns", turns: 3 }],
    [0, { window: "turns", turns: 100 }],
    [0, { window: "tail" }],
    [seqs.at(-1), { window: "turns" }],
    [seqs.at(-1) + 50, {}]
  ];
  for (const seq of [1, 2, seqs[Math.floor(seqs.length / 3)], seqs.at(-3)]) asks.push([seq, {}], [seq, { window: "turns" }]);
  for (const seq of [1, 2, 3, ...humans, humans.at(-1) + 2, seqs.at(-1), seqs.at(-1) + 50]) {
    asks.push([0, { before: seq }], [0, { before: seq, turns: 3 }], [0, { before: seq, window: "tail" }]);
  }
  return asks;
}

async function sameAsTheWholeFileWalk(sessions, name, file, lines, label) {
  for (const [from, ask] of asksFor(lines)) {
    const now = await sessions.history(name, from, ask);
    const then = wholeFileHistory(file, from, ask);
    assert.deepEqual(now, then, `${label}: from ${from} ${JSON.stringify(ask)}`);
  }
}

for (const ending of ["newline", "partial", "unterminated"]) {
  test(`every window and every earlier page of a diary ending ${ending} is what the whole-file walk returned`, async () => {
    const { file, sessions, gone } = bench("chat");
    try {
      const { lines } = syntheticDiary({ turns: 14 });
      writeFileSync(file, diaryText(lines, { ending }));
      await sameAsTheWholeFileWalk(sessions, "chat", file, lines, ending);
    } finally {
      gone();
    }
  });
}

test("a diary that grows under an index already built reads the same as a fresh walk, at every step", async () => {
  const { file, sessions, gone } = bench("growing");
  try {
    const first = syntheticDiary({ turns: 40, textBytes: 16000 });
    const half = Math.floor(first.lines.length / 2);
    writeFileSync(file, diaryText(first.lines.slice(0, half)));
    await sameAsTheWholeFileWalk(sessions, "growing", file, first.lines.slice(0, half), "half");

    const rest = first.lines.slice(half);
    const cut = partialLine(JSON.parse(rest[0]).seq);
    appendFileSync(file, cut);
    assert.deepEqual(await sessions.history("growing", 0, { window: "turns" }), wholeFileHistory(file, 0, { window: "turns" }), "a line still being written");
    appendFileSync(file, `${rest[0].slice(cut.length)}\n${rest.slice(1).join("\n")}\n`);
    await sameAsTheWholeFileWalk(sessions, "growing", file, first.lines, "whole");

    const more = syntheticDiary({ turns: 3, from: first.seq + 1 });
    appendFileSync(file, diaryText(more.lines));
    await sameAsTheWholeFileWalk(sessions, "growing", file, [...first.lines, ...more.lines], "appended");
  } finally {
    gone();
  }
});

test("a diary with blank lines and a broken line far from the window still reads the same", async () => {
  const { file, sessions, gone } = bench("patched");
  try {
    const { lines } = syntheticDiary({ turns: 12 });
    const patched = [...lines.slice(0, 5), "", "   ", '{"seq":not json', ...lines.slice(5, 30), "", ...lines.slice(30)];
    writeFileSync(file, `${patched.join("\n")}\n`);
    for (const ask of [{ window: "turns" }, { window: "turns", turns: 2 }, { window: "tail" }, {}]) {
      assert.deepEqual(await sessions.history("patched", 0, ask), wholeFileHistory(file, 0, ask), JSON.stringify(ask));
    }
  } finally {
    gone();
  }
});

test("an empty diary and one with no turn yet answer like before", async () => {
  const { file, sessions, gone } = bench("empty");
  try {
    writeFileSync(file, "");
    for (const ask of [{ window: "turns" }, { before: 5 }, { window: "tail" }, {}]) {
      assert.deepEqual(await sessions.history("empty", 0, ask), wholeFileHistory(file, 0, ask), `empty ${JSON.stringify(ask)}`);
    }
    const { lines } = syntheticDiary({ turns: 0 });
    writeFileSync(file, diaryText(lines));
    for (const ask of [{ window: "turns" }, { before: 2 }, { window: "tail" }, {}]) {
      assert.deepEqual(await sessions.history("empty", 0, ask), wholeFileHistory(file, 0, ask), `no turn ${JSON.stringify(ask)}`);
    }
  } finally {
    gone();
  }
});

test("a turns count that is not a positive whole number reads the default window instead of failing", async () => {
  const { file, sessions, gone } = bench("odd-turns");
  try {
    const { lines } = syntheticDiary({ turns: 14 });
    writeFileSync(file, diaryText(lines, { ending: "newline" }));
    const plain = await sessions.history("odd-turns", 0, { window: "turns" });
    const earlier = await sessions.history("odd-turns", 0, { before: JSON.parse(lines.at(-1)).seq });
    for (const turns of [-1, 0, 0.5, Number.NaN, "abc"]) {
      assert.deepEqual(await sessions.history("odd-turns", 0, { window: "turns", turns }), plain, `turns ${turns}`);
      assert.deepEqual(await sessions.history("odd-turns", 0, { before: JSON.parse(lines.at(-1)).seq, turns }), earlier, `before with turns ${turns}`);
    }
    assert.deepEqual(await sessions.history("odd-turns", 0, { window: "turns", turns: 2.7 }), await sessions.history("odd-turns", 0, { window: "turns", turns: 2 }));
  } finally {
    gone();
  }
});
