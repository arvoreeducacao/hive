const SLACK = 1;

export function markEdges(strip) {
  const past = Math.abs(strip.scrollLeft);
  const room = strip.scrollWidth - strip.clientWidth;
  strip.classList.toggle("more-before", past > SLACK);
  strip.classList.toggle("more-after", room - past > SLACK);
}

export function softenEdges(strip) {
  const look = () => markEdges(strip);
  strip.addEventListener("scroll", look, { passive: true });
  if (typeof ResizeObserver === "function") new ResizeObserver(look).observe(strip);
}

export function wholeIn(strip, one) {
  if (!one) return false;
  const frame = strip.getBoundingClientRect();
  const box = one.getBoundingClientRect();
  return box.left >= frame.left - SLACK && box.right <= frame.right + SLACK;
}
