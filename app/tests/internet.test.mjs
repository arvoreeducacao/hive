import test from "node:test";
import assert from "node:assert/strict";
import { DOWN_FOR_MS, UP_FOR_MS, createInternet } from "../lib/internet.mjs";
import { registerHiveRoutes } from "../routes/hive.mjs";
import { netOff, netSays, setNet, waitsForNet, whenNetMoves, writtenOffline } from "../src/app/net-state.js";

function stage({ off = false, plugged = true } = {}) {
  const net = { off, plugged, now: 5000, asks: 0 };
  const read = createInternet({ off: async () => { net.asks += 1; return net.off; }, plugged: () => net.plugged, now: () => net.now });
  return { net, read };
}

test("the window learns that the internet fell, and since when, without asking all the time", async () => {
  const { net, read } = stage();
  assert.deepEqual(await read(), { off: false, since: 0 });
  net.off = true;
  net.now += UP_FOR_MS - 1;
  assert.equal((await read()).off, false);
  assert.equal(net.asks, 1, "an answer this fresh is still good");
  net.now += 1;
  const fell = net.now;
  assert.deepEqual(await read(), { off: true, since: fell });
  net.now += DOWN_FOR_MS;
  assert.deepEqual(await read(), { off: true, since: fell }, "it counts from the first time");
  net.off = false;
  assert.equal((await read()).off, true);
  assert.deepEqual(await read({ fresh: true }), { off: false, since: 0 });
});

test("a machine that never reached the outside is not told it lost the internet, unless nothing is plugged in", async () => {
  assert.equal((await stage({ off: true }).read()).off, false);
  assert.equal((await stage({ off: true, plugged: false }).read()).off, true);
});

test("a check that breaks counts as internet on", async () => {
  const read = createInternet({ off: async () => { throw new Error("no"); }, plugged: () => true });
  assert.equal((await read()).off, false);
});

test("the window asks for a fresh answer when it wants one", async () => {
  const routes = [];
  const asked = [];
  registerHiveRoutes((method, path, handler) => routes.push({ path, handler }), { collect: async () => ({}), internet: async (how) => { asked.push(how.fresh); return { off: true, since: 7 }; } });
  const ask = async (address) => { let said; await routes.find((one) => one.path === "/api/internet").handler({}, {}, new URL(address), (value) => { said = value; }); return said; };
  assert.deepEqual(await ask("http://hive/api/internet"), { off: true, since: 7 });
  await ask("http://hive/api/internet?fresh=1");
  assert.deepEqual(asked, [false, true]);
});

test("with no internet a chat of this computer waits and one of the cloud goes on", () => {
  const heard = [];
  whenNetMoves(({ off }) => heard.push(off));
  assert.deepEqual([netOff(), netSays({ where: "local" }), waitsForNet({ where: "local" })], [false, "", false]);
  setNet(true);
  setNet(true);
  assert.deepEqual([netSays({ where: "local" }), netSays({ where: "cloud" }), waitsForNet({ where: "cloud" })], ["waits", "cloud", false]);
  setNet(true, { since: Date.parse("2027-01-10T12:00:00Z") });
  assert.deepEqual(["2027-01-10T11:59:59Z", "2027-01-10T12:00:01Z", undefined].map((ts) => writtenOffline({ where: "local" }, ts)), [false, true, false], "what the chat already had is not waiting to leave");
  assert.equal(writtenOffline({ where: "cloud" }, "2027-01-10T12:00:01Z"), false);
  setNet(false);
  assert.deepEqual(heard, [true, false], "the same news twice is told once");
});
