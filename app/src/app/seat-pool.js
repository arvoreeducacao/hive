const structPool = new Map();

function seatPart(e, selector) {
  const host = e?.host;
  if (!host?.querySelector) return null;
  if (e.parts?.host !== host) e.parts = { host, found: new Map() };
  const held = e.parts.found.get(selector);
  if (held) return held;
  const found = host.querySelector(selector);
  if (found) e.parts.found.set(selector, found);
  return found;
}

export { seatPart, structPool };
