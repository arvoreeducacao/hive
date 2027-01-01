const BOARD = "board";
const boards = new Map();
const watchers = [];
const PULL_MS = 60;
const pulls = new Map();

const boardOf = (name) => boards.get(name) || null;

const onBoard = (watch) => watchers.push(watch);

function keepBoard(e, board) {
  if (!e?.name || !board || !Array.isArray(board.items)) return false;
  const had = boards.get(e.name);
  if (had && had.on === board.on && had.rev === board.rev) return false;
  boards.set(e.name, board);
  for (const watch of watchers) watch(e, board, had || null);
  return true;
}

function boardMoved(e, rev, pull) {
  if (!e?.name || Number(rev) <= (boards.get(e.name)?.rev ?? -1) || pulls.has(e.name)) return;
  pulls.set(e.name, setTimeout(() => {
    pulls.delete(e.name);
    void pull().then((said) => said?.ok && keepBoard(e, said.board));
  }, PULL_MS));
}

export { BOARD, boardMoved, boardOf, keepBoard, onBoard };
