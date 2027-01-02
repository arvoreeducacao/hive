export const SHARE_READY_MESSAGE = "tools-app-share-ready";
export const SHARED_EVENT = "toolsappshared";

const bytesOf = (base64) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));

const PLACES_CEILING = 10;

const inTheApp = (host) => typeof host.ReactNativeWebView?.postMessage === "function";

export function filesOnTheWay(params, host = globalThis) {
  if (!inTheApp(host)) return 0;
  const said = Number(params.get("share") ?? 1);
  return Number.isInteger(said) && said > 0 ? Math.min(said, PLACES_CEILING) : 0;
}

export function sharedParts(done, coming = () => {}) {
  const texts = [];
  const files = [];
  return (part) => {
    if (part?.kind === "text" && typeof part.text === "string") texts.push(part.text);
    else if (part?.kind === "file" && part.name) {
      files.push({ name: String(part.name), type: String(part.mime || ""), pieces: [] });
      coming(files.length);
    }
    else if (part?.kind === "chunk" && typeof part.base64 === "string") files.at(-1)?.pieces.push(bytesOf(part.base64));
    else if (part?.kind === "end") done({ text: texts.join("\n\n").trim(), files: files.map(({ name, type, pieces }) => new File(pieces, name, { type })) });
  };
}

export function receiveShared(done, { host = globalThis, coming } = {}) {
  if (!inTheApp(host)) return () => {};
  const take = sharedParts((shared) => { stop(); done(shared); }, coming);
  const hear = (event) => take(event.detail);
  const stop = () => host.removeEventListener(SHARED_EVENT, hear);
  host.addEventListener(SHARED_EVENT, hear);
  host.ReactNativeWebView.postMessage(JSON.stringify({ type: SHARE_READY_MESSAGE }));
  return stop;
}
