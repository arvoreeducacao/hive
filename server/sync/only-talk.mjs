const PASSING = new Set(["tool", "shot"]);

const isWork = (one) => PASSING.has(one.type) || (one.type === "note" && one.subtype === "aside");
const isAsking = (one) => one.type === "tool" && one.name === "AskUserQuestion";

export function onlyTalk(ones, worked = false) {
  const kept = [];
  let working = worked;
  for (const one of ones) {
    if (isAsking(one)) continue;
    if (!isWork(one)) kept.push(one);
    else if (!working) kept.push({ hiveSeq: one.hiveSeq, ts: one.ts, type: "tool", name: "", target: "" });
    working = isWork(one);
  }
  return { kept, worked: working };
}
