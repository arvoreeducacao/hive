const listeners = new Set();

let openPlace = null;

function whenBondsMove(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function bondsMoved() {
  for (const listener of listeners) listener();
}

function setPeoplePlace(open) {
  openPlace = open;
}

function goToPeople() {
  if (!openPlace) return false;
  openPlace();
  return true;
}

export { bondsMoved, goToPeople, setPeoplePlace, whenBondsMove };
