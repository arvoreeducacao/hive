const ATTACHED = /(^|\s)(?:@"\/[^"\n]+"|@\/[\w./~-]+|\[Image #\d+\])/g;
const ATTACHED_NAME = /@(?:"\/(?:[^"\n]*\/)?([^"\n/]+)"|\/(?:\S*\/)?([^\s/]+))/;

export const withoutAttached = (text) => String(text || "").replace(ATTACHED, "$1 ");

export function attachedName(text) {
  const file = ATTACHED_NAME.exec(String(text || ""));
  return file?.[1] || file?.[2] || "";
}
