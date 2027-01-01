const MARK = "arting";

const wanted = new WeakSet();

function askBeside(el) {
  wanted.delete(el);
}

function standBeside(el) {
  wanted.add(el);
  if (!el.classList.contains(MARK)) el.classList.add(MARK);
}

function settleBeside(el) {
  if (!wanted.has(el) && el.classList.contains(MARK)) el.classList.remove(MARK);
}

export { askBeside, settleBeside, standBeside };
