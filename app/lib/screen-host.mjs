import { connect as netConnect } from "node:net";
import { createLanes, joinEnds } from "../../server/sync/lanes.mjs";
import { answerWire } from "../../server/sync/wire.mjs";
import { openLinkSocket } from "./link-socket.mjs";

export const STEP_MS = 15000;
const REFUSED = { waiting: "this computer has not let that one in yet", off: "my other computers is off on this computer" };

export function createScreenHost({ socketPath, allowed = async () => true, connect = netConnect, openSocket = openLinkSocket, now = () => Date.now(), log = () => {}, onChange = () => {} }) {
  const open = new Map();

  async function serve(device, { id, from }) {
    const { socket, texts } = await openSocket(device, id);
    const say = (said) => socket.send(JSON.stringify(said));
    try {
      if ((await texts.next(STEP_MS))?.t !== "up") throw new Error("the server did not put the two computers together");
      const hello = await texts.next(STEP_MS);
      await device.refreshPeople();
      const callerSigner = device.trust.screenSigner(from);
      const why = !callerSigner ? "waiting" : (await allowed()) ? "" : "off";
      if (why) {
        say({ t: "no", why });
        socket.close(1000, why);
        return { refused: REFUSED[why] };
      }
      const wire = await answerWire({ link: id, audience: device.audience, caller: from, host: device.fingerprint, signer: device.signer.privateKey, callerSigner, hello });
      say({ t: "key", ...wire.reply });
      const sealer = await wire.finish(await texts.next(STEP_MS));
      texts.stop();
      const lanes = createLanes({
        send: (piece) => { if (socket.readyState === 1) socket.send(sealer.seal(piece)); },
        onLane: (lane) => joinEnds(connect({ path: socketPath(), allowHalfOpen: true }), lane),
        onWrong: () => socket.terminate()
      });
      const held = { from, at: now(), socket };
      open.set(id, held);
      socket.on("message", (data, binary) => {
        if (!binary) return;
        try { lanes.take(sealer.open(data)); } catch { socket.terminate(); }
      });
      socket.on("close", () => { lanes.close(); if (open.get(id) === held) open.delete(id); onChange(); });
      if (socket.readyState !== 1) { lanes.close(); open.delete(id); return { refused: "the link closed" }; }
      say({ t: "ready" });
      log(`screen: another computer of yours opened this one (${from})`);
      onChange();
      return { open: true };
    } catch (wrong) {
      texts.stop();
      try { socket.terminate(); } catch {}
      throw wrong;
    }
  }

  function cut(match = () => true) {
    for (const [id, one] of [...open]) if (match(one)) { open.delete(id); try { one.socket.terminate(); } catch {} }
  }

  return {
    async take(device, said) {
      try { return await serve(device, said); } catch (wrong) {
        log(`screen: a link from another computer did not open — ${wrong.message}`);
        return { refused: wrong.message };
      }
    },
    get open() { return [...open.values()].map(({ from, at }) => ({ from, at })); },
    cut: (fingerprint) => cut((one) => one.from === fingerprint),
    stop: () => cut()
  };
}
