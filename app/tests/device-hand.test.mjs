import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, state } from "./dom.mjs";

const root = mkdtempSync(join(tmpdir(), "device-hand-"));
mkdirSync(join(root, "platform-tools"));
mkdirSync(join(root, "avd"));
writeFileSync(join(root, "avd", "Pixel_8.ini"), "");
writeFileSync(join(root, "platform-tools", "adb"), `#!/bin/sh
case "$*" in
  devices) printf 'List of devices attached\\nemulator-5554\\tdevice\\n';;
  *"emu avd name") printf 'Pixel_8\\nOK\\n';;
  *boot_completed) echo 1;;
  *"wm size") echo "Physical size: 1080x2400";;
esac
exit 0
`);
chmodSync(join(root, "platform-tools", "adb"), 0o755);
process.env.ANDROID_HOME = root;
process.env.ANDROID_AVD_HOME = join(root, "avd");
test.after(() => rmSync(root, { recursive: true, force: true }));

const { HAND_WAIT, deviceState, registerDeviceRoutes } = await import("../routes/device.mjs");

const routes = new Map();
let nudges = 0;
registerDeviceRoutes((method, path, handler) => routes.set(path, handler), { isSeatName: () => true, bodyOf: async (req) => req.body, moved: () => { nudges += 1; } });

const call = async (path, body) => {
  let said = null;
  await routes.get(`/api/device/${path}`)({ body: { name: "ana", ...body } }, {}, new URL("http://hive/"), (one, status = 200) => { said = { ...one, status }; });
  return said;
};

const timed = async (work) => {
  const from = Date.now();
  await work();
  return Date.now() - from;
};

const lastAct = () => deviceState("ana").acts.at(-1);

test("the screen learns what the AI did on the phone, and never the words it typed", async () => {
  assert.equal((await call("open", { where: "local" })).ok, true);
  const before = nudges;
  await call("tap", { where: "local", x: 300, y: 900 });
  assert.equal(nudges, before + 1, "the page has to hear about it at once");
  const { at, ...act } = lastAct();
  assert.deepEqual(act, { kind: "tap", x: 300, y: 900 });
  assert.ok(at > 0);
  await call("type", { where: "local", text: "my own words" });
  assert.ok(!JSON.stringify(deviceState("ana")).includes("my own words"));
  await call("key", { where: "local", key: "back" });
  assert.equal(lastAct().key, "BACK");
  for (let n = 0; n < 9; n += 1) await call("key", { where: "local", key: "HOME" });
  assert.ok(deviceState("ana").acts.length <= 4);
  assert.equal(new Set(deviceState("ana").acts.map((one) => one.at)).size, deviceState("ana").acts.length, "two acts never share a stamp");
  assert.deepEqual(deviceState("ana", Date.now() + 60000).acts, [], "an old act is not told again");
});

test("what the person taps with their own mouse is not the AI's hand", async () => {
  const before = lastAct();
  await call("tap", { x: 5, y: 5 });
  assert.deepEqual(lastAct(), before);
});

test("the tap waits for the finger only while a screen is really showing it", async () => {
  assert.ok(await timed(() => call("tap", { where: "local", x: 1, y: 1 })) < HAND_WAIT, "nobody has shown a finger yet");
  await call("landed", { at: lastAct().at });

  let tapped = false;
  const tap = call("tap", { where: "local", x: 2, y: 2 }).then(() => { tapped = true; });
  await new Promise((next) => setTimeout(next, 60));
  assert.equal(tapped, false, "the finger is still on its way");
  const took = await timed(async () => { await call("landed", { at: lastAct().at }); await tap; });
  assert.ok(took < HAND_WAIT);

  assert.ok(await timed(() => call("tap", { where: "local", x: 3, y: 3 })) >= HAND_WAIT - 20, "the screen went away in the middle");
  assert.ok(await timed(() => call("tap", { where: "local", x: 4, y: 4 })) < HAND_WAIT, "and it is not waited for twice");
});

test("the glass over the phone covers the drawn picture, not the empty sides", async () => {
  await state();
  const { glassBox } = await app("device-hand");
  const face = { naturalWidth: 1080, naturalHeight: 2400, getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 600 }) };
  const box = glassBox(face, { left: 100, top: 50 });
  assert.equal(Math.round(box.width), 270);
  assert.equal(Math.round(box.height), 600);
  assert.equal(Math.round(box.left), 265);
  assert.equal(glassBox({ ...face, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) }, { left: 0, top: 0 }), null);
});
