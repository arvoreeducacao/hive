export function fewAtOnce(most) {
  const waiting = [];
  let busy = 0;
  return async function turn(work) {
    if (busy >= most) await new Promise((go) => waiting.push(go));
    else busy += 1;
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy -= 1;
    }
  };
}
