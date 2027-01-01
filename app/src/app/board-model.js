const STEP_X = 138;
const STEP_Y = 119;
const CELL_W = 132;
const CELL_H = 152;
const ROWS_MIN = 4;
const ROWS_MAX = 60;
const AROUND = 6;
const JOINED_FROM = 3;
const APART = 3;

const KINDS = ["hot", "run", "queue", "done"];

const LINK = /^https?:\/\/\S+$/i;
const PICTURE = /^(?:\/|~\/)\S.*\.(?:png|jpe?g|webp|gif)$/i;

function kindOf(item) {
  if (item.state === "waiting" || item.state === "refused" || item.alone) return "hot";
  if (item.state === "doing") return "run";
  return item.state === "done" ? "done" : "queue";
}

const shownItems = (board) => (board?.items || []).filter((item) => item.state !== "dropped");

const nameOf = (item) => item.title || String(item.words || "").replace(/\s+/g, " ").trim();

const proofOf = (item) => {
  const proof = String(item.proof || "").trim();
  return { text: proof, kind: LINK.test(proof) ? "link" : PICTURE.test(proof) ? "picture" : "words" };
};

function subOf(item, say) {
  if (item.state === "refused") return say("The AI does not want to do it");
  if (item.alone) return say("nobody took it");
  if (item.state === "waiting") return item.note;
  if (item.state === "doing") return item.note || say("doing it");
  if (item.state === "done") return proofOf(item).kind === "words" ? say("read the proof") : say("see the proof");
  return item.note || say("in line");
}

function countsOf(items) {
  const counts = { hot: 0, run: 0, queue: 0, done: 0 };
  for (const item of items) counts[kindOf(item)] += 1;
  return counts;
}

const byKind = (a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)) || a.id - b.id;

const floats = (item) => item.state === "queued" && !item.chat && !item.note;

function cellsOf(chat, items) {
  const sorted = [...items].sort(byKind);
  const done = sorted.filter((item) => kindOf(item) === "done");
  const open = sorted.filter((item) => kindOf(item) !== "done");
  const joined = done.length >= JOINED_FROM || (done.length > 1 && open.length + done.length > AROUND);
  const room = AROUND - (joined ? 1 : done.length);
  const seen = open.length > room ? open.slice(0, room - 1) : open;
  const cells = seen.map((item) => ({ key: `r${item.id}`, item }));
  if (seen.length < open.length) cells.push({ key: `more:${chat}`, more: open.length - seen.length });
  if (joined) cells.push({ key: `done:${chat}`, joined: done.length });
  else cells.push(...done.map((item) => ({ key: `r${item.id}`, item })));
  return cells;
}

function combOf(items, isThere = () => true) {
  const groups = new Map([["", []]]);
  const loose = [];
  for (const item of items) {
    if (floats(item)) { loose.push({ key: `r${item.id}`, item }); continue; }
    const chat = item.chat && isThere(item.chat) ? item.chat : "";
    if (!groups.has(chat)) groups.set(chat, []);
    groups.get(chat).push(item);
  }
  for (const [chat, own] of groups) {
    if (!chat || own.some((item) => kindOf(item) !== "done")) continue;
    groups.get("").push(...own);
    groups.delete(chat);
  }
  const chats = [...groups].map(([chat, own]) => ({ key: `chat:${chat}`, chat, count: own.length, cells: cellsOf(chat, own) }));
  return { chats, loose: loose.sort((a, b) => a.item.id - b.item.id) };
}

const spotKey = (c, r) => `${c},${r}`;

function around([c, r]) {
  const over = r & 1;
  return [[c + over, r - 1], [c + over, r + 1], [c - 1 + over, r + 1], [c + 1, r], [c - 1, r], [c - 1 + over, r - 1]];
}

function apart([c1, r1], [c2, r2]) {
  const x1 = c1 - (r1 - (r1 & 1)) / 2;
  const x2 = c2 - (r2 - (r2 & 1)) / 2;
  return Math.max(Math.abs(x1 - x2), Math.abs(r1 - r2), Math.abs(x1 + r1 - x2 - r2));
}

function layOut({ chats, loose }, cols, kept = new Map()) {
  const at = new Map();
  const taken = new Set();
  const centres = [];
  let rows = ROWS_MIN;
  const inside = ([c, r]) => c >= 0 && c < cols && r >= 0 && r < ROWS_MAX;
  const free = (spot) => inside(spot) && !taken.has(spotKey(...spot));
  const besides = (spot) => centres.some((one) => apart(one, spot) <= 1);
  const put = (key, spot) => {
    at.set(key, spot);
    taken.add(spotKey(...spot));
    rows = Math.max(rows, spot[1] + 1);
  };
  const fits = (spot, need) => free(spot) && !besides(spot) && around(spot).filter((one) => free(one) && !besides(one)).length >= need;

  const spotFor = (need, gap) => {
    for (let r = 0; r < ROWS_MAX; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) if (fits([c, r], need) && centres.every((one) => apart(one, [c, r]) >= gap)) row.push([c, r]);
      if (row.length) return centres.length ? row.at(-1) : row[Math.min(1, row.length - 1)];
    }
    return null;
  };

  for (const { key, cells } of chats) {
    const before = kept.get(key);
    const need = Math.min(cells.length, cols > 1 ? AROUND : 2);
    const centre = before && fits(before, need) ? before : spotFor(Math.max(need, Math.min(3, cols)), APART) || spotFor(need, 2) || spotFor(0, 1) || spotFor(0, 0);
    if (!centre) continue;
    put(key, centre);
    centres.push(centre);
    const open = around(centre).filter((spot) => free(spot) && !centres.some((one) => one !== centre && apart(one, spot) <= 1));
    const waits = [];
    for (const cell of cells) {
      const was = kept.get(cell.key);
      const same = was && open.findIndex(([c, r]) => c === was[0] && r === was[1]);
      if (Number.isInteger(same) && same >= 0) put(cell.key, open.splice(same, 1)[0]);
      else waits.push(cell);
    }
    for (const cell of waits) {
      const spot = open.shift() || spotFor(0, 2);
      if (spot) put(cell.key, spot);
    }
  }

  for (const cell of loose) {
    const was = kept.get(cell.key);
    const spot = was && free(was) && !besides(was) ? was : spotFor(0, 2) || spotFor(0, 0);
    if (spot) put(cell.key, spot);
  }
  return { at, rows, taken };
}

const colsIn = (width) => Math.max(1, Math.floor((width - CELL_W - STEP_X / 2) / STEP_X) + 1);

const placeOf = ([c, r]) => ({ x: c * STEP_X + (r & 1) * (STEP_X / 2), y: r * STEP_Y });

const sizeOf = (cols, rows) => ({ width: (cols - 1) * STEP_X + CELL_W + STEP_X / 2, height: (rows - 1) * STEP_Y + CELL_H });

function marksOf(board) {
  const marks = new Map();
  for (const item of shownItems(board)) {
    for (const key of new Set([item.cid, item.uuid])) {
      if (!key) continue;
      if (!marks.has(key)) marks.set(key, []);
      marks.get(key).push({ id: item.id, kind: kindOf(item), title: nameOf(item) });
    }
  }
  return marks;
}

export { AROUND, KINDS, apart, around, colsIn, combOf, countsOf, floats, kindOf, layOut, marksOf, nameOf, placeOf, proofOf, shownItems, sizeOf, subOf };
