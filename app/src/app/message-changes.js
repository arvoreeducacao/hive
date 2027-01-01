const MARKS = ["[quiet]", "[edit]", "[delete]"];

const ALONE = /^\[(?:quiet|edit|delete)\][`*_]*[.:]?$/;

const REWRITES = /^\s*[`*_]*\[(?:edit|delete)\][`*_]*[.:]?\s+(?=\S)/i;

const STAYS_FROM = 320;

const FROM_THE_HIVE = /^\s*(?:\[hive\]|\(the hive, for )/;

const ASKED = new Set(["ask", "plan"]);

function openingOf(opening) {
  const words = opening.trim().toLowerCase();
  const bare = words.replace(/^[`*_]+/, "");
  if (words && (MARKS.some((mark) => mark.startsWith(bare)) || ALONE.test(bare))) return { waits: true, edits: false, text: "" };
  return REWRITES.test(opening) ? { waits: false, edits: true, text: opening.replace(REWRITES, "") } : { waits: false, edits: false, text: opening };
}

const QUIET_ALONE = /^\s*[`*_]*\[quiet\][`*_]*\.?\s*$/i;

const QUIET_LAST = /(?:\n\s*[`*_]*|[ \t]+)\[quiet\][`*_]*\.?\s*$/i;

const DELETE_ALONE = /^\s*[`*_]*\[delete\][`*_]*\.?\s*$/i;

function markedMessage(written) {
  const said = String(written ?? "");
  if (QUIET_ALONE.test(said)) return { text: "", edits: false, unsays: false };
  if (DELETE_ALONE.test(said)) return { text: "", edits: false, unsays: true };
  const kept = said.replace(QUIET_LAST, "");
  const text = kept.replace(REWRITES, "");
  return { text, edits: text !== kept, unsays: false };
}

function readMarks(event) {
  const content = event.message?.content;
  if (event.parent_tool_use_id || !Array.isArray(content)) return event;
  const read = content.map((block) => (block?.type === "text" ? markedMessage(block.text) : null));
  if (!read.some((one, at) => one && one.text !== content[at].text)) return event;
  return {
    ...event,
    edits: !!event.edits || read.some((one) => one?.edits),
    unsays: !!event.unsays || read.some((one) => one?.unsays),
    message: { ...event.message, content: content.map((block, at) => (read[at] ? { ...block, text: read[at].text } : block)).filter((block) => block.type !== "text" || block.text.trim()) }
  };
}

const isPassingTrouble = ({ error, message }) => (message?.model === "<synthetic>" || !!error) && message?.stop_reason === "tool_use";

function troubleAsNote(event) {
  if (!isPassingTrouble(event) || !Array.isArray(event.message.content)) return event;
  return { ...event, message: { ...event.message, content: event.message.content.map((block) => (block?.type === "text" ? { ...block, type: "aside" } : block)) } };
}

const fromThePerson = (one) => one.kind === "bubble" && !one.peer && !one.wake && !FROM_THE_HIVE.test(one.text || "");

const theyHadAWord = (one) => fromThePerson(one) || (one.kind === "tool" && ASKED.has(one.face));

const isMessage = (one) => one.kind === "said" && !one.takenBack;

function sealMessages(blocks) {
  for (let at = blocks.length - 1; at >= 0; at -= 1) {
    if (theyHadAWord(blocks[at])) return;
    if (blocks[at].kind === "said" && !blocks[at].streaming) blocks[at].sealed = true;
  }
}

function lineOfThisTurn(blocks) {
  let worked = false;
  for (let at = blocks.length - 1; at >= 0; at -= 1) {
    const one = blocks[at];
    if (theyHadAWord(one) || (one.kind === "said" && one.sealed)) return null;
    if (one.kind === "tool") worked = true;
    if (!isMessage(one)) continue;
    return worked && !one.shots?.length && String(one.raw || "").length < STAYS_FROM ? one : null;
  }
  return null;
}

function messageBefore(blocks, except = null) {
  for (let at = blocks.length - 1; at >= 0; at -= 1) {
    if (theyHadAWord(blocks[at])) return null;
    if (isMessage(blocks[at]) && blocks[at] !== except) return blocks[at];
  }
  return null;
}

function replacedBy(blocks, edits) {
  const line = lineOfThisTurn(blocks);
  if (!edits || line?.reached) return line ? { gone: [line], reached: !!line.reached } : null;
  const before = messageBefore(blocks, line);
  const gone = [before, line].filter(Boolean);
  return gone.length ? { gone, reached: !!before } : null;
}

function takePlace(blocks, block, edits) {
  const found = replacedBy(blocks, edits);
  if (!found) return null;
  const { gone, reached } = found;
  block.key = gone.at(-1).key;
  block.reached = reached;
  block.was = gone.flatMap((one) => [...(one.was || []), { key: `${one.key}:${(one.was || []).length}`, at: one.at, parts: one.parts }]);
  block.took = gone.map((one) => ({ at: blocks.indexOf(one), one }));
  for (const { one } of block.took) blocks.splice(blocks.indexOf(one), 1);
  return gone;
}

function givePlaceBack(blocks, block) {
  for (const { at, one } of block.took || []) blocks.splice(at, 0, one);
  return !!block.took?.length;
}

export { STAYS_FROM, fromThePerson, givePlaceBack, messageBefore, openingOf, readMarks, sealMessages, takePlace, troubleAsNote };
