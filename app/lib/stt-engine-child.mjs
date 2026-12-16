import { nativeSession } from "./stt-engine.mjs";

const [from, name] = process.argv.slice(2);
const bindings = (await import(from))[name];
const native = nativeSession(bindings, (line) => process.send({ log: line }));
let turn = Promise.resolve();

async function answer({ id, op, ...asked }) {
  if (op === "close") {
    native.free();
    process.send({ closed: true }, () => process.exit(0));
    return;
  }
  try {
    process.send({ id, answer: await native[op](asked) });
  } catch (wrong) {
    process.send({ id, failed: String(wrong?.message || wrong) });
  }
}

process.on("message", (said) => { turn = turn.then(() => answer(said)); });
process.on("disconnect", () => process.exit(0));
process.send({ ready: true });
