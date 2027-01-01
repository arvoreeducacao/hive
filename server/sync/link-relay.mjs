export const LINK_ID = /^[a-f0-9]{32}$/;
export const HOST_WAIT_MS = 15000;
export const LINK_BEAT_MS = 25000;
export const LINKS_CEILING = 8;
export const LINK_PIECE_CEILING = 1 << 20;
const HIGH = 4 << 20;
const LOW = 1 << 20;

const quiet = () => {};

export function createLinkRelay({ push, online, now = () => Date.now(), waitMs = HOST_WAIT_MS, beatMs = LINK_BEAT_MS } = {}) {
  const links = new Map();

  const refuse = (error, status) => ({ ok: false, error, status });

  function admit(device, id, hostOf) {
    if (!LINK_ID.test(id)) return refuse("a link id is 32 hex characters", 400);
    if (device.kind === "screen") {
      const host = hostOf(device);
      if (!host) return refuse("the computer this one opens is not on this server any more", 403);
      if (!online(host.fingerprint)) return refuse("that computer is not listening right now", 409);
      if (links.has(id)) return refuse("that link id is taken", 409);
      if ([...links.values()].filter((one) => one.from === device.fingerprint).length >= LINKS_CEILING) return refuse("this computer has too many links open", 429);
      return { ok: true, id, role: "caller", from: device.fingerprint, to: host.fingerprint };
    }
    const link = links.get(id);
    if (!link || link.to !== device.fingerprint || link.host) return refuse("no link waits for this computer with that id", 404);
    return { ok: true, id, role: "host", from: link.from, to: link.to };
  }

  function end(link, code = 1000, why = "") {
    if (links.get(link.id) !== link) return;
    links.delete(link.id);
    clearTimeout(link.waiting);
    clearInterval(link.beat);
    for (const socket of [link.caller, link.host]) { try { socket?.close(code, why); } catch {} }
    setTimeout(() => { for (const socket of [link.caller, link.host]) { try { socket?.terminate(); } catch {} } }, 2000).unref?.();
  }

  function carry(from, to) {
    from.on("message", (data, binary) => {
      if (to.readyState !== 1) return;
      to.send(data, { binary }, () => { if (from.isPaused && to.bufferedAmount < LOW) from.resume(); });
      if (to.bufferedAmount > HIGH) from.pause();
    });
  }

  function watch(link, socket) {
    socket.alive = true;
    socket.on("pong", () => { socket.alive = true; });
    socket.on("close", () => end(link, 1001, "the other side left"));
    socket.on("error", quiet);
  }

  function beatOf(link) {
    const beat = setInterval(() => {
      for (const socket of [link.caller, link.host]) {
        if (!socket) continue;
        if (!socket.alive) return end(link, 1001, "the other side stopped answering");
        socket.alive = false;
        try { socket.ping(); } catch {}
      }
    }, beatMs);
    beat.unref?.();
    return beat;
  }

  function join(socket, ticket) {
    if (ticket.role === "caller") {
      if (links.has(ticket.id)) return void socket.close(1008, "that link id is taken");
      const link = { id: ticket.id, from: ticket.from, to: ticket.to, caller: socket, host: null, at: now(), waiting: null, beat: null };
      links.set(link.id, link);
      watch(link, socket);
      link.waiting = setTimeout(() => end(link, 1013, "that computer did not answer"), waitMs);
      link.waiting.unref?.();
      push(link.to, "link", { id: link.id, from: link.from, at: link.at });
      return;
    }
    const link = links.get(ticket.id);
    if (!link || link.host || link.to !== ticket.to) return void socket.close(1008, "no link waits here");
    link.host = socket;
    clearTimeout(link.waiting);
    watch(link, socket);
    carry(link.caller, socket);
    carry(socket, link.caller);
    link.beat = beatOf(link);
    for (const one of [link.caller, socket]) one.send(JSON.stringify({ t: "up" }));
  }

  return {
    admit,
    join,
    get size() { return links.size; },
    cut(fingerprint) { for (const link of [...links.values()]) if (link.from === fingerprint || link.to === fingerprint) end(link, 4403, "that computer may not come in any more"); },
    close() { for (const link of [...links.values()]) end(link, 1001, "the server is leaving"); }
  };
}
