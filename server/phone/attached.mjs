const AT_THE_END = /(?:(?:^|\s+)@(?:"\/[^"\n]+"|\/[\w./~-]+))+\s*$/;
const ONE = /@(?:"([^"\n]+)"|(\/[\w./~-]+))/g;
const FROM_THE_PHONE = /^phone-[0-9a-f]{16}-/;

export function splitAttached(text) {
  const whole = String(text || "");
  const found = AT_THE_END.exec(whole);
  if (!found) return { text: whole, names: [] };
  const names = [...found[0].matchAll(ONE)].map(([, quoted, plain]) => (quoted || plain).split("/").pop().replace(FROM_THE_PHONE, ""));
  return { text: whole.slice(0, found.index), names };
}
