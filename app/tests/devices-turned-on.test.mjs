import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

await state();
let booted = [];
let refusal = "";
const posts = [];
globalThis.fetch = async (url, init) => {
  const said = String(url);
  if (said === "/api/device/stop") {
    const asked = JSON.parse(init.body);
    posts.push(asked);
    if (refusal) return { ok: false, json: async () => ({ ok: false, stopped: [{ platform: asked.platform, serial: asked.serial, killed: false, error: refusal }] }) };
    booted = asked.all ? [] : booted.filter((one) => !(one.platform === asked.platform && one.serial === asked.serial));
    return { ok: true, json: async () => ({ ok: true, stopped: [] }) };
  }
  if (said === "/api/device/list") return { ok: true, json: async () => ({ ok: true, avds: ["Pixel_8"], sims: [], android: "", ios: "no xcrun", booted }) };
  return { ok: true, json: async () => ({}) };
};
await views();
const { paintDevicesHere } = await app("behavior-settings");

const group = () => document.getElementById("devices-on-group");
const rows = () => [...document.querySelectorAll("#devices-on li")];
const settle = async () => { for (let n = 0; n < 8; n += 1) await new Promise((done) => setTimeout(done, 0)); };

const PIXEL = { platform: "android", serial: "emulator-5554", name: "Pixel_8", seat: "cadencia" };
const IPHONE = { platform: "ios", serial: "AAAA-1", name: "iPhone 16", seat: "" };

test("with nothing on, the settings show no list of devices to turn off", async () => {
  booted = [];
  await paintDevicesHere();
  assert.equal(group().hidden, true);
});

test("each device that is on gets its own stop button, and turning one off leaves the others", async () => {
  booted = [PIXEL, IPHONE];
  await paintDevicesHere();
  assert.equal(group().hidden, false);
  const [pixel, iphone, all] = rows();
  assert.equal(pixel.querySelector("b").textContent, "Pixel_8");
  assert.equal(pixel.querySelector(".dh-sub").textContent, "Android");
  assert.match(pixel.title, /In use by the chat cadencia/);
  assert.match(iphone.title, /No chat is using it/);
  const stop = pixel.querySelector('[data-act="device-off"]');
  assert.equal(stop.getAttribute("aria-label"), "Turn off Pixel_8");
  assert.ok(all.querySelector('[data-act="devices-off-all"]'), "two or more get a button for all of them");
  posts.length = 0;
  stop.click();
  await settle();
  assert.deepEqual(posts, [{ platform: "android", serial: "emulator-5554" }]);
  assert.deepEqual(rows().map((one) => one.querySelector("b")?.textContent), ["iPhone 16"]);
  assert.equal(document.querySelector('#devices-on [data-act="devices-off-all"]'), null, "one device left needs no button for all");
});

test("turn off all asks once for every device and the list empties", async () => {
  booted = [PIXEL, IPHONE];
  await paintDevicesHere();
  posts.length = 0;
  document.querySelector('#devices-on [data-act="devices-off-all"]').click();
  await settle();
  assert.deepEqual(posts, [{ all: true }]);
  assert.equal(group().hidden, true);
});

test("a device that would not turn off says why, and the button comes back", async () => {
  booted = [IPHONE];
  refusal = "Unable to shutdown device in current state: Shutdown";
  await paintDevicesHere();
  rows()[0].querySelector('[data-act="device-off"]').click();
  await settle();
  const trouble = document.querySelector("#devices-on .dh-trouble");
  assert.ok(trouble);
  assert.equal(trouble.getAttribute("role"), "alert");
  assert.equal(trouble.textContent, "Could not turn it off: Unable to shutdown device in current state: Shutdown");
  assert.equal(rows()[0].querySelector('[data-act="device-off"]').disabled, false);
  refusal = "";
});
