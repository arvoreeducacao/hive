import { connect } from "node:net";
import { networkInterfaces } from "node:os";

export const ANSWER_MS = 3000;
export const REST_MS = 3000;
export const KNOCK_MS = 600000;
export const BLIPS_MAX = 3;
export const BLIP_REST_MS = 2000;

export const CUT_TEXT = "[hive] The internet connection dropped while this chat was working, and the turn was cut off. It is back now. Continue where you left off: check what is already done before repeating any step.";

const PUBLIC_DOORS = [["api.anthropic.com", 443], ["1.1.1.1", 443], ["8.8.8.8", 443]];
const LINK_LOCAL = /^(?:fe80:|169\.254\.)/i;
const CUT = /connection (?:error|lost|reset|closed|refused|aborted|timed out)|unable to connect|fetch failed|network (?:error|is unreachable)|socket hang up|stream disconnected|error sending request|ECONN(?:RESET|REFUSED|ABORTED)|ENOTFOUND|EAI_AGAIN|ENET(?:UNREACH|DOWN)|EHOSTUNREACH|ETIMEDOUT/i;

export const cutByTheNetwork = (text) => CUT.test(String(text ?? ""));

function doorIn(address) {
  try {
    const { protocol, hostname, port } = new URL(address);
    return hostname ? [hostname.replace(/^\[|\]$/g, ""), Number(port) || (protocol === "http:" ? 80 : 443)] : null;
  } catch {
    return null;
  }
}

export function doorsOf(env = process.env) {
  const proxy = doorIn(env.HTTPS_PROXY || env.https_proxy || env.ALL_PROXY || env.all_proxy || "");
  if (proxy) return [proxy];
  const own = doorIn(env.ANTHROPIC_BASE_URL || "");
  return own ? [own, ...PUBLIC_DOORS] : PUBLIC_DOORS;
}

export function doorAnswers([host, port], { waitMs = ANSWER_MS, dial = connect } = {}) {
  return new Promise((settle) => {
    const socket = dial({ host, port });
    const done = (up) => {
      clearTimeout(timer);
      socket.destroy();
      settle(up);
    };
    const timer = setTimeout(() => done(false), waitMs);
    socket.once("connect", () => done(true));
    socket.on("error", (trouble) => done(trouble?.code === "ECONNREFUSED"));
  });
}

const TUNNEL = /^(?:utun|tun|tap|wg|ipsec|tailscale|docker|veth|virbr|vmnet|bridge|br-|awdl|llw|anpi)/i;

export const pluggedIn = (nets = networkInterfaces()) => Object.entries(nets).some(([name, ways]) => !TUNNEL.test(name) && (ways || []).some((one) => !one.internal && !LINK_LOCAL.test(one.address)));

export async function internetIsOff({ doors = doorsOf(), asks = doorAnswers, nets = networkInterfaces } = {}) {
  if (!pluggedIn(nets())) return true;
  const [first, ...rest] = doors;
  if (await asks(first)) return false;
  const others = (rest.length ? rest : [first]).map(async (door) => {
    if (!(await asks(door))) throw new Error("no answer");
  });
  return Promise.any(others).then(() => false, () => true);
}

const MODEL_SPEAKS = new Set(["assistant", "stream_event"]);

const isNote = (message) => message?.type === "assistant" && !message.parent_tool_use_id && message.message?.model === "<synthetic>";

const noteText = (message) => (Array.isArray(message.message?.content) ? message.message.content : []).map((block) => block?.text || "").join("\n");

export function internetWait({
  emit = () => {},
  resume = () => {},
  close = () => {},
  off = internetIsOff,
  plugged = pluggedIn,
  later = (fn, ms) => { const timer = setTimeout(fn, ms); timer.unref?.(); return timer; },
  now = () => Date.now(),
} = {}) {
  let lostAt = 0;
  let looking = false;
  let asking = null;
  let waiting = false;
  let held = null;
  let blips = 0;

  const isOff = async () => {
    try { return await off(); } catch { return false; }
  };

  function lost() {
    if (lostAt) return;
    lostAt = now();
    emit({ type: "driver", subtype: "internet_lost" });
    look();
  }

  function look() {
    later(async () => {
      if (!lostAt) return;
      if (await isOff() && (now() - lostAt < KNOCK_MS || !plugged())) return look();
      back();
    }, REST_MS);
  }

  function back() {
    if (!lostAt) return;
    lostAt = 0;
    emit({ type: "driver", subtype: "internet_back" });
    carryOn();
  }

  function carryOn() {
    if (!waiting) return;
    waiting = false;
    resume(CUT_TEXT);
  }

  async function suspect() {
    if (lostAt || looking) return;
    looking = true;
    if (await isOff()) lost();
    looking = false;
  }

  function holds(message) {
    if (message?.type === "system" && message.subtype === "api_retry" && !message.error_status) suspect();
    if (message?.type === "result" && !message.is_error) blips = 0;
    if (isNote(message)) {
      if (!cutByTheNetwork(noteText(message))) return false;
      held = message;
      return true;
    }
    if (lostAt && MODEL_SPEAKS.has(message?.type)) back();
    return false;
  }

  function letGo() {
    const kept = held;
    held = null;
    return kept;
  }

  async function takes(result) {
    if (Number.isFinite(result?.api_error_status)) return false;
    if (waiting) return true;
    const mine = {};
    asking = mine;
    const gone = !!lostAt || await isOff();
    if (asking !== mine) return true;
    asking = null;
    const cut = cutByTheNetwork(result?.result);
    if (!gone && (!cut || blips >= BLIPS_MAX)) return false;
    held = null;
    waiting = true;
    if (gone) {
      lost();
      return true;
    }
    blips += 1;
    emit({ type: "driver", subtype: "internet_blinked", tries: blips });
    later(carryOn, BLIP_REST_MS * blips);
    return true;
  }

  function weighs(events, finish) {
    const ended = events.find((event) => event.type === "result");
    if (!ended?.is_error) return false;
    const last = events.filter((event) => event === ended || event.type === "driver");
    for (const event of events) if (!last.includes(event)) emit(event);
    takes(ended).then((taken) => { if (!taken) finish(last); });
    return true;
  }

  function drop() {
    const was = waiting || !!asking;
    waiting = false;
    asking = null;
    held = null;
    return was;
  }

  return {
    get off() { return !!lostAt; },
    get waiting() { return waiting || !!asking; },
    holds,
    letGo,
    takes,
    weighs,
    drop,
    leave() {
      if (!drop()) return false;
      close();
      return true;
    },
  };
}
