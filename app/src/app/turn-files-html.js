const SECOND = 1000;

function checkpointsOfTurns(asks, list) {
  const found = new Map();
  for (const one of list || []) {
    if (one.baseline || !one.files) continue;
    let turn = -1;
    asks.forEach((at, index) => { if (at && at <= one.at + SECOND - 1) turn = index; });
    if (turn >= 0) found.set(turn, one);
  }
  return found;
}

function pathIn(turn, file) {
  const said = String(file || "");
  return (turn?.paths || []).map((one) => one.path).filter((path) => said === path || said.endsWith(`/${path}`)).sort((a, b) => b.length - a.length)[0] || "";
}

export { checkpointsOfTurns, pathIn };
