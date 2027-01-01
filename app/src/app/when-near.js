const NEAR = "600px 0px";

const asked = new WeakMap();
let watch = null;

function whenNear(el, run) {
  if (typeof IntersectionObserver !== "function") return run();
  watch ||= new IntersectionObserver((rows) => {
    for (const row of rows) {
      if (!row.isIntersecting) continue;
      watch.unobserve(row.target);
      const wanted = asked.get(row.target);
      asked.delete(row.target);
      wanted?.();
    }
  }, { rootMargin: NEAR });
  asked.set(el, run);
  watch.observe(el);
}

export { whenNear };
