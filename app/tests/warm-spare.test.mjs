import { test } from "node:test";
import assert from "node:assert/strict";
import { batterySaver, batterySaverIn, createSpareKeeper, idleFor, spareAllowed, spareFit, spareRefusal, spareSessionOf, strainRefusal, SPARE_IDLE_MS, TAKE_PATIENCE_MS } from "../lib/warm-spare.mjs";

const chat = { agent: "claude", structured: true, where: "local" };

test("a plain Claude chat on this machine takes a spare", () => {
  assert.equal(spareRefusal({ asked: chat }), "");
  assert.equal(spareRefusal({ asked: { ...chat, agent: "" } }), "");
  assert.equal(spareRefusal({ asked: { ...chat, worktree: true, tree: "/hub/app/.worktrees/x" } }), "", "a folder that already exists can be warmed");
});

test("a chat the spare cannot stand for is refused by name", () => {
  for (const [asked, says] of [
    [{ where: "cloud" }, /server/],
    [{ anon: true }, /anonymous/],
    [{ agent: "codex" }, /only Claude/],
    [{ structured: false }, /terminal/],
    [{ worktree: true }, /new worktree/],
    [{ by: "another-chat" }, /another chat/],
  ]) assert.match(spareRefusal({ asked: { ...chat, ...asked } }), says);
  assert.match(spareRefusal({ native: true, asked: chat }), /tmux/);
  assert.match(spareRefusal({ rex: true, asked: chat }), /tmux/);
  assert.match(spareRefusal({ allowed: false, asked: chat }), /turned off/);
});

test("HIVE_WARM_CHAT=0 turns the spare off from the environment or from the config file", () => {
  assert.equal(spareAllowed({}, {}), true);
  assert.equal(spareAllowed({ HIVE_WARM_CHAT: "0" }, {}), false);
  assert.equal(spareAllowed({}, { HIVE_WARM_CHAT: "0" }), false);
  assert.equal(spareAllowed({ HIVE_WARM_CHAT: "1" }, { HIVE_WARM_CHAT: "0" }), true);
});

test("no spare on battery saver or on a machine out of memory, and a shorter life on a hot one", () => {
  assert.match(strainRefusal({ saver: true }), /battery/);
  assert.match(strainRefusal({ heat: "full" }), /memory/);
  assert.equal(strainRefusal({ heat: "hot" }), "");
  assert.equal(idleFor(""), SPARE_IDLE_MS);
  assert.ok(idleFor("hot") < idleFor(""));
});

test("the battery saver is read from pmset, only on a Mac, and not on every question", async () => {
  assert.equal(batterySaverIn(" standby 1\n lowpowermode         1\n"), true);
  assert.equal(batterySaverIn(" lowpowermode         0\n"), false);
  assert.equal(batterySaverIn(""), false);
  let runs = 0;
  let clock = 0;
  const run = async () => { runs += 1; return { ok: true, out: " lowpowermode 1\n" }; };
  const mac = batterySaver({ platform: "darwin", run, now: () => clock });
  assert.equal(await mac(), true);
  assert.equal(await mac(), true);
  assert.equal(runs, 1);
  clock = 60_000;
  await mac();
  assert.equal(runs, 2);
  assert.equal(await batterySaver({ platform: "linux", run })(), false);
  assert.equal(runs, 2);
});

test("the folder, the login, the size, the engine and the environment each change the fit", () => {
  const born = { driver: "/v1/driver.mjs", cwd: "/hub", account: "work", compactAt: "200k", envRevision: 1 };
  const fit = spareFit(born);
  assert.equal(spareFit({ ...born }), fit);
  for (const other of [{ driver: "/v2/driver.mjs" }, { cwd: "/hub/app" }, { account: "home" }, { compactAt: "300k" }, { envRevision: 2 }]) {
    assert.notEqual(spareFit({ ...born, ...other }), fit, JSON.stringify(other));
  }
});

test("the spare's tmux session never answers for the session the chats live in", () => {
  assert.ok(!spareSessionOf("hive-local").startsWith("hive-local"), "tmux takes a target by prefix when the exact name is gone");
});

function room({ alive = async () => true, closeMs = 0 } = {}) {
  const seen = { living: 0, most: 0, opened: [], closed: [], log: [], timers: [] };
  const keeper = createSpareKeeper({
    open: async (plan) => {
      seen.living += 1;
      seen.most = Math.max(seen.most, seen.living);
      seen.opened.push(plan);
      await new Promise((done) => setTimeout(done, 1));
      return { id: `s${seen.opened.length}` };
    },
    alive,
    close: async (one) => {
      await new Promise((done) => setTimeout(done, closeMs));
      seen.living -= 1;
      seen.closed.push(one.id);
    },
    later: (run, ms) => { const timer = { run, ms, off: false }; seen.timers.push(timer); return timer; },
    forget: (timer) => { if (timer) timer.off = true; },
    log: (line) => seen.log.push(line),
  });
  return { keeper, seen };
}

test("asking twice for the same chat keeps the one spare and gives it more time", async () => {
  const { keeper, seen } = room();
  assert.deepEqual(await keeper.want({ fit: "a" }), { ok: true, kept: false });
  assert.deepEqual(await keeper.want({ fit: "a" }), { ok: true, kept: true });
  assert.equal(seen.opened.length, 1);
  assert.equal(seen.timers.filter((one) => !one.off).length, 1);
});

test("there are never two spares, however fast the choices change", async () => {
  const { keeper, seen } = room({ closeMs: 5 });
  await Promise.all(["a", "b", "a", "c", "c", "d"].map((fit) => keeper.want({ fit })));
  await keeper.settled();
  assert.equal(seen.most, 1);
  assert.equal(seen.living, 1);
  assert.equal((await keeper.take("d"))?.id, "s5");
});

test("another model is worth another spare on the screen, and the chat still takes the one that is there", async () => {
  const { keeper, seen } = room();
  await keeper.want({ fit: "a", model: "opus" });
  await keeper.want({ fit: "a", model: "sonnet" });
  assert.deepEqual(seen.opened.map((one) => one.model), ["opus", "sonnet"]);
  assert.equal((await keeper.take("a")).model, "sonnet");
});

test("a spare is taken once", async () => {
  const { keeper, seen } = room();
  await keeper.want({ fit: "a" });
  const [first, second] = await Promise.all([keeper.take("a"), keeper.take("a")]);
  assert.equal(first.id, "s1");
  assert.equal(second, null);
  assert.equal(keeper.holding(), false);
  assert.deepEqual(seen.closed, [], "the spare that became a chat is not closed behind its back");
  assert.ok(seen.timers.every((one) => one.off), "nor by its own clock");
});

test("a spare that does not match, or does not answer, is dropped and the chat does not wait for it to close", async () => {
  const slow = room({ closeMs: 30 });
  await slow.keeper.want({ fit: "a" });
  assert.equal(await slow.keeper.take("b"), null);
  assert.deepEqual(slow.seen.closed, [], "the chat left on the normal road first");
  await slow.keeper.settled();
  assert.deepEqual(slow.seen.closed, ["s1"]);

  const dead = room({ alive: async () => false });
  await dead.keeper.want({ fit: "a" });
  assert.equal(await dead.keeper.take("a"), null);
  await dead.keeper.settled();
  assert.deepEqual(dead.seen.closed, ["s1"]);
});

test("a spare nobody writes to closes by itself, and the next one waits for that", async () => {
  const { keeper, seen } = room({ closeMs: 5 });
  await keeper.want({ fit: "a", idleMs: 1234 });
  assert.equal(seen.timers[0].ms, 1234);
  seen.timers[0].run();
  await keeper.want({ fit: "a" });
  assert.deepEqual(seen.closed, ["s1"]);
  assert.equal(seen.most, 1);
});

test("a chat sent while the spare is being changed does not wait for it, and the late one never opens", async () => {
  const { keeper, seen } = room({ closeMs: 20 });
  await keeper.want({ fit: "a", model: "opus" });
  const changing = keeper.want({ fit: "a", model: "sonnet" });
  await new Promise((done) => setImmediate(done));
  const taking = keeper.take("a");
  seen.timers.find((one) => one.ms === TAKE_PATIENCE_MS).run();
  assert.equal(await taking, null);
  assert.equal((await changing).ok, false);
  await keeper.settled();
  assert.equal(seen.opened.length, 1);
  assert.deepEqual(seen.closed, ["s1"]);
  assert.equal(keeper.holding(), false);
});

test("a chat sent before the change began takes the spare that is still there", async () => {
  const { keeper, seen } = room();
  await keeper.want({ fit: "a", model: "opus" });
  const changing = keeper.want({ fit: "a", model: "sonnet" });
  assert.equal((await keeper.take("a")).id, "s1");
  assert.equal((await changing).ok, false);
  assert.equal(seen.opened.length, 1);
});

test("a screen that was closed, sent or changed while its ask was on the way gets no spare", async () => {
  for (const meanwhile of [(keeper) => keeper.drop("the new chat screen was closed"), (keeper) => keeper.take("a"), (keeper) => keeper.asked()]) {
    const { keeper, seen } = room();
    const ask = keeper.asked();
    await meanwhile(keeper);
    assert.equal((await keeper.want({ fit: "a", ask })).ok, false);
    assert.deepEqual(seen.opened, []);
  }
});

test("a spare that failed to become the chat is closed before another one opens", async () => {
  const { keeper, seen } = room({ closeMs: 5 });
  await keeper.want({ fit: "a" });
  const one = await keeper.take("a");
  void keeper.giveBack(one);
  await keeper.want({ fit: "a" });
  assert.equal(seen.most, 1);
  assert.deepEqual(seen.closed, ["s1"]);
});

test("a spare that would not open leaves the keeper ready for the next one", async () => {
  let fails = true;
  const keeper = createSpareKeeper({ open: async () => { if (fails) throw new Error("no tmux"); return { id: "ok" }; }, alive: async () => true, close: async () => {}, later: () => null, forget: () => {} });
  await assert.rejects(keeper.want({ fit: "a" }), /no tmux/);
  assert.equal(await keeper.take("a"), null);
  fails = false;
  await keeper.want({ fit: "a" });
  assert.equal((await keeper.take("a")).id, "ok");
});
