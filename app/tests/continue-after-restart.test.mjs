import { test } from "node:test";
import assert from "node:assert/strict";
import { SEAT_TUNING_ENVS, cleanPatch, seatTuningEnv } from "../lib/config.mjs";
import { CONTINUE_ENV } from "../../server/engine/restart-continuation.mjs";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { svConvFlushAll } = await app("conversation-model");

function seat() {
  const name = `restart-${Math.random().toString(36).slice(2, 7)}`;
  st.data = { sessions: [{ name, where: "local", state: "idle" }], spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.appendChild(e.host);
  return e;
}

test("continuing after a restart is on unless the person turns it off, and a seat hears only the off", () => {
  assert.ok(SEAT_TUNING_ENVS.includes(CONTINUE_ENV));
  assert.equal(seatTuningEnv({})[CONTINUE_ENV], undefined);
  assert.equal(seatTuningEnv({ continueAfterRestart: true })[CONTINUE_ENV], undefined);
  assert.equal(seatTuningEnv({ continueAfterRestart: false })[CONTINUE_ENV], "0");
  assert.equal(cleanPatch({ continueAfterRestart: false }).clean.continueAfterRestart, false);
});

test("the conversation marks the restart, says the turn started again, and says when it gave up", () => {
  const e = seat();
  svEvent(e, { type: "driver", subtype: "restart_continued", reason: "cut", tasks: [] });
  svEvent(e, { type: "driver", subtype: "restart_continued", reason: "waiting", tasks: ["npm test"] });
  svEvent(e, { type: "driver", subtype: "restart_gave_up", tries: 3 });
  const lines = [...(svConvFlushAll(), e.scroll).querySelectorAll(".sv-meta")].map((el) => el.textContent);
  assert.ok(lines.includes("The Hive restarted and picked the answer back up"));
  assert.ok(lines.includes("The Hive restarted and the background work stopped. The chat knows and goes on"));
  assert.ok(lines.includes("The Hive restarted 3 times in the middle of the answer. The chat waits for your next message"));
});

test("in the conversation look the restart draws the mark of the Hive, which moves only when it has just happened", () => {
  document.body.classList.add("look-cell");
  try {
    const e = seat();
    svEvent(e, { type: "driver", subtype: "restart_continued", reason: "cut", tasks: [], ts: new Date(Date.now() - 3600000).toISOString() });
    svEvent(e, { type: "driver", subtype: "restart_continued", reason: "cut", tasks: [], ts: new Date().toISOString() });
    const lines = [...(svConvFlushAll(), e.scroll).querySelectorAll(".sv-restarted")];
    assert.deepEqual(lines.map((el) => el.classList.contains("fresh")), [false, true]);
    assert.deepEqual(lines.map((el) => el.querySelectorAll(".rs-mark[aria-hidden=true]").length), [1, 1]);
    assert.deepEqual(lines.map((el) => el.textContent), Array(2).fill("The Hive restarted and picked the answer back up"));
  } finally {
    document.body.classList.remove("look-cell");
  }
});

test("a compaction made to drop images says so", () => {
  const e = seat();
  svEvent(e, { type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "images", media_bytes: 17 * 1048576, pre_tokens: 200000, post_tokens: null } });
  const lines = [...(svConvFlushAll(), e.scroll).querySelectorAll(".sv-compacted")].map((el) => el.textContent);
  assert.deepEqual(lines, ["The conversation was summarized · 17.0 MB of images were slowing the answers"]);
});
