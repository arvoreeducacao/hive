const AT_THE_END = /(?:(?:^|\s+)@(?:"\/[^"\n]+"|\/[\w./~-]+))+\s*$/;
const ONE = /@(?:"([^"\n]+)"|(\/[\w./~-]+))/g;
const FROM_THE_PHONE = /^phone-[0-9a-f]{16}-/;

export const OLD_FOR_FILES = "the Hive on the computer is older than this page: update it there to send files";

export const filesOf = (intent) => (Array.isArray(intent?.files) ? intent.files : []);

export function leftFilesBehind(value, intent) {
  if (value?.type !== "intent-done" || !value.ok || value.files || !filesOf(intent).length) return value;
  return { ...value, ok: false, error: OLD_FOR_FILES };
}

export function splitAttached(text) {
  const whole = String(text || "");
  const found = AT_THE_END.exec(whole);
  if (!found) return { text: whole, names: [] };
  const names = [...found[0].matchAll(ONE)].map(([, quoted, plain]) => (quoted || plain).split("/").pop().replace(FROM_THE_PHONE, ""));
  return { text: whole.slice(0, found.index), names };
}
