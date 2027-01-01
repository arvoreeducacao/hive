const net = { off: false, since: 0 };

const watchers = [];

const netOff = () => net.off;

const whenNetMoves = (watch) => { watchers.push(watch); };

function setNet(off, { first = false, since = 0 } = {}) {
  net.since = off ? since || net.since || Date.now() : 0;
  if (net.off === off) return;
  net.off = off;
  for (const watch of watchers) watch({ off, first });
}

const waitsForNet = (e) => net.off && e?.where !== "cloud";

const writtenOffline = (e, ts) => waitsForNet(e) && Date.parse(ts) >= net.since;

const netSays = (e) => (!net.off ? "" : waitsForNet(e) ? "waits" : "cloud");

export { netOff, netSays, setNet, waitsForNet, whenNetMoves, writtenOffline };
