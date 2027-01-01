const { originOf } = require("./passkey.js");
const { PhoneTrouble, askPhone, fitsAPhone, siteFits, siteOf } = require("./passkey-phone.js");

const KINDS = ["get", "create"];
const PERSON_WAIT = 180000;

const refusal = (name, message) => ({ error: { name, message } });

function createSeatPasskeys({ tell, radio, chrome, browserName = () => "", ownsSite = async () => false, openSettings = () => {}, phone = askPhone, wait = PERSON_WAIT }) {
  const held = new Map();
  let seq = 0;

  const say = (one, more) => {
    Object.assign(one.face, more);
    if (held.has(one.id)) tell({ id: one.id, wcId: one.wcId, kind: "passkey", host: new URL(one.origin).host, making: one.kind === "create", browser: browserName(), text: "", ...one.face });
  };

  const hush = (one) => {
    clearTimeout(one.timer);
    const session = one.session;
    one.session = null;
    session?.stop();
  };

  function finish(one, answer) {
    if (!held.delete(one.id)) return;
    hush(one);
    tell({ id: one.id, wcId: one.wcId, over: true });
    one.resolve(answer);
  }

  function start(one) {
    hush(one);
    one.face = {};
    const session = phone({ kind: one.kind, origin: one.origin, options: one.options, radio, tell: (more) => { if (!one.session || one.session === session) say(one, more); } });
    one.session = session;
    one.timer = setTimeout(() => {
      if (one.session !== session) return;
      hush(one);
      say(one, { step: "failed", why: "late", code: "" });
    }, wait);
    session.done.then((credential) => {
      if (one.session === session) finish(one, { credential });
    }, (err) => {
      if (one.session !== session) return;
      hush(one);
      if (err instanceof PhoneTrouble && err.why === "known") return finish(one, refusal(err.name, err.message));
      say(one, { step: "failed", why: err?.why || "strange", code: "" });
    });
  }

  function askChrome(one) {
    hush(one);
    say(one, { step: "chrome", code: "" });
    chrome.sign({ kind: one.kind, origin: one.origin, options: one.options }).then((answer) => finish(one, answer));
  }

  async function ask({ wcId, token = "", kind, origin, options }) {
    if (!KINDS.includes(kind)) return refusal("NotSupportedError", "only get and create are bridged");
    if (!origin || originOf(origin) !== origin) return refusal("SecurityError", "a passkey is only bridged for an https page");
    if (!options || typeof options.challenge !== "string" || (kind === "create" && !options.user?.id)) return refusal("TypeError", "the request is not complete");
    if (!fitsAPhone(kind, options)) return refusal("NotAllowedError", "the request is too big");
    drop(wcId);
    const one = { id: `k${++seq}`, wcId, token, kind, origin, options, face: {}, session: null, timer: null };
    const answered = new Promise((resolve) => { one.resolve = resolve; });
    held.set(one.id, one);
    const site = siteOf(kind, options, origin);
    if (siteFits(site, origin) && await ownsSite(site, origin)) {
      if (held.has(one.id)) start(one);
    } else if (held.delete(one.id)) one.resolve(await chrome.sign({ kind, origin, options }));
    return answered;
  }

  function answer(id, { ok = false, way = "" } = {}) {
    const one = held.get(String(id || ""));
    if (!one) return { error: "that passkey request is already over" };
    if (way === "settings") openSettings();
    else if (way === "again") start(one);
    else if (way === "chrome") askChrome(one);
    else if (ok) return { error: "only the phone of the person can approve a passkey" };
    else finish(one, refusal("NotAllowedError", "the person closed the passkey request"));
    return { ok: true };
  }

  function drop(wcId, token = "") {
    for (const one of [...held.values()]) if (one.wcId === wcId && (!token || one.token === token)) finish(one, refusal("AbortError", "the passkey request was closed"));
  }

  return { answer, ask, drop, holds: (id) => held.has(String(id || "")) };
}

module.exports = { createSeatPasskeys };
