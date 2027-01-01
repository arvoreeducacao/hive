import { WebSocket } from "ws";

export const LINK_PIECE_CEILING = 1 << 20;
export const SILENCE_MS = 70000;
const quiet = () => {};

export const linkUrlOf = (host, id) => `${String(host).replace(/^http/, "ws")}/link?id=${id}`;

function whyOf(response) {
  return new Promise((done) => {
    let text = "";
    response.on("data", (chunk) => { if (text.length < 4000) text += chunk; });
    response.on("error", () => done({}));
    response.on("end", () => { try { done(JSON.parse(text)); } catch { done({}); } });
  });
}

export async function openLinkSocket(device, id, { make = (url, options) => new WebSocket(url, options), silenceMs = SILENCE_MS } = {}) {
  const headers = await device.signed("GET", `/link?id=${id}`);
  const socket = make(linkUrlOf(device.host, id), { headers, maxPayload: LINK_PIECE_CEILING, perMessageDeflate: false, handshakeTimeout: 15000 });
  const texts = textsOf(socket);
  return new Promise((done, fail) => {
    let settled = false;
    const wrong = (error, more = {}) => {
      if (settled) return;
      settled = true;
      socket.on("error", quiet);
      try { socket.terminate(); } catch {}
      fail(Object.assign(new Error(error), more));
    };
    socket.on("unexpected-response", async (_request, response) => {
      const said = await whyOf(response);
      if (Number.isFinite(said.serverAt)) device.clockOffset = said.serverAt - Date.now();
      wrong(said.error || `the server answered ${response.statusCode}`, { status: response.statusCode, clock: Number.isFinite(said.serverAt) });
    });
    socket.on("error", (error) => wrong(error.message || "the server could not be reached"));
    socket.on("close", () => wrong("the server closed the link"));
    socket.on("open", () => {
      if (settled) return;
      settled = true;
      let heardAt = Date.now();
      socket.on("ping", () => { heardAt = Date.now(); });
      socket.on("message", () => { heardAt = Date.now(); });
      const watch = setInterval(() => { if (Date.now() - heardAt > silenceMs) socket.terminate(); }, 10000);
      watch.unref?.();
      socket.on("close", () => clearInterval(watch));
      done({ socket, texts });
    });
  });
}

export function textsOf(socket) {
  const kept = [];
  const waiting = [];
  let over = "";
  const settle = () => {
    while (waiting.length && kept.length) waiting.shift().done(kept.shift());
    if (over) while (waiting.length) waiting.shift().fail(new Error(over));
  };
  const hear = (data, binary) => {
    if (binary) return;
    try { kept.push(JSON.parse(String(data))); } catch { over = "the link said something unreadable"; }
    settle();
  };
  const close = (_code, why) => { over ||= String(why || "") || "the link closed"; settle(); };
  socket.on("message", hear);
  socket.on("close", close);
  return {
    next(ms) {
      return new Promise((done, fail) => {
        const timer = setTimeout(() => { const at = waiting.indexOf(one); if (at >= 0) waiting.splice(at, 1); fail(new Error("the other computer did not answer in time")); }, ms);
        timer.unref?.();
        const one = { done: (said) => { clearTimeout(timer); done(said); }, fail: (wrong) => { clearTimeout(timer); fail(wrong); } };
        waiting.push(one);
        settle();
      });
    },
    stop() { socket.off("message", hear); socket.off("close", close); }
  };
}
