export function createMorph({ doc, able }) {
  let running = null;
  let named = [];

  const clear = () => {
    for (const el of named) el.style.viewTransitionName = "";
    named = [];
  };

  const name = (pairs) => {
    for (const [as, el] of Object.entries(pairs)) {
      if (!el) continue;
      el.style.viewTransitionName = as;
      named.push(el);
    }
  };

  return function morph(kind, { before, after, change }) {
    if (typeof doc.startViewTransition !== "function" || !able()) { change(); return; }
    running?.skipTransition();
    const root = doc.documentElement;
    clear();
    name(before());
    root.dataset.morph = kind;
    const moving = doc.startViewTransition(() => {
      clear();
      change();
      name(after());
    });
    running = moving;
    const rest = () => {
      if (running !== moving) return;
      running = null;
      clear();
      delete root.dataset.morph;
    };
    moving.ready.catch(() => {});
    moving.finished.then(rest, rest);
  };
}
