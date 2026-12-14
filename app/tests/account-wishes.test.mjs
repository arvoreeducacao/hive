import test from "node:test";
import assert from "node:assert/strict";
import { createAccountWishes, loginOfWish } from "../lib/account-wishes.mjs";

const MID_TURN = "this chat is mid-turn — stop it or let it finish, and the login changes after that";

function driverFleet(busy = new Set()) {
  const sent = [];
  const command = async (name, cmd) => {
    sent.push([name, cmd.op, cmd.account]);
    if (busy.has(name)) return { ok: false, error: MID_TURN };
    if (name === "gone") return { ok: false, error: "this machine holds no account called spare" };
    return { ok: true, data: { account: cmd.account } };
  };
  return { sent, command, busy };
}

test("the default login travels to the driver as an empty name, the way the drivers know it", () => {
  assert.equal(loginOfWish("default"), "");
  assert.equal(loginOfWish("work"), "work");
});

test("an idle chat moves at once and a chat mid-turn keeps the wish for when its turn ends", async () => {
  const fleet = driverFleet(new Set(["busy"]));
  const wishes = createAccountWishes({ command: fleet.command });
  const results = await wishes.move(["idle", "busy", "gone"], "work");
  assert.deepEqual(results, [
    { name: "idle", ok: true, account: "work" },
    { name: "busy", ok: true, pending: "work" },
    { name: "gone", ok: false, error: "this machine holds no account called spare" }
  ]);
  assert.equal(wishes.pendingOf("idle"), null);
  assert.equal(wishes.pendingOf("busy"), "work");
  assert.equal(wishes.pendingOf("gone"), null);
});

test("a held wish waits while the chat works and lands once the turn is over", async () => {
  const fleet = driverFleet(new Set(["busy"]));
  const wishes = createAccountWishes({ command: fleet.command });
  await wishes.move(["busy"], "default");
  fleet.sent.length = 0;
  wishes.settle([{ name: "busy", where: "local", state: "working" }]);
  assert.deepEqual(fleet.sent, []);
  fleet.busy.delete("busy");
  wishes.settle([{ name: "busy", where: "local", state: "idle" }]);
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(fleet.sent, [["busy", "setAccount", ""]]);
  assert.equal(wishes.pendingOf("busy"), null);
});

test("a wish dies with its chat, and undo drops it", async () => {
  const fleet = driverFleet(new Set(["one", "two"]));
  const wishes = createAccountWishes({ command: fleet.command });
  await wishes.move(["one", "two"], "work");
  wishes.settle([{ name: "two", where: "local", state: "working" }]);
  assert.equal(wishes.pendingOf("one"), null);
  assert.equal(wishes.cancel("two"), true);
  assert.equal(wishes.pendingOf("two"), null);
});

test("the listing carries the waiting login, and drops it once it lands", async () => {
  const fleet = driverFleet(new Set(["busy"]));
  const wishes = createAccountWishes({ command: fleet.command });
  await wishes.move(["busy"], "work");
  const row = { name: "busy", where: "local" };
  wishes.stamp([row, { name: "busy", where: "cloud" }]);
  assert.equal(row.accountPending, "work");
  wishes.cancel("busy");
  wishes.stamp([row]);
  assert.equal("accountPending" in row, false);
});

test("a newer pick replaces the one still waiting", async () => {
  const fleet = driverFleet(new Set(["busy"]));
  const wishes = createAccountWishes({ command: fleet.command });
  await wishes.move(["busy"], "work");
  await wishes.move(["busy"], "default");
  assert.equal(wishes.pendingOf("busy"), "default");
});

test("undo while a retry is still on its way is not undone by the late answer", async () => {
  let answer;
  const sent = [];
  const command = (name, cmd) => {
    sent.push(cmd.account);
    if (sent.length === 1) return Promise.resolve({ ok: false, error: MID_TURN });
    return new Promise((done) => { answer = done; });
  };
  const wishes = createAccountWishes({ command });
  await wishes.move(["busy"], "work");
  wishes.settle([{ name: "busy", where: "local", state: "idle" }]);
  await new Promise((done) => setImmediate(done));
  wishes.cancel("busy");
  answer({ ok: false, error: MID_TURN });
  await new Promise((done) => setImmediate(done));
  assert.equal(wishes.pendingOf("busy"), null);
});
