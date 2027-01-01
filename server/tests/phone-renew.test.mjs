import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAME_BACK_MS, STILL_MS, createRenewal } from "../phone/renew.mjs";
import { createSyncBroker } from "../sync/broker.mjs";
import { Device } from "../sync/device.mjs";
import { BUILD_HEADER, isSyncPath, phoneBuild, serveSync } from "../sync/mount.mjs";
import { newIdentity } from "../identity.mjs";

function page({ own = "old", busy = false, onList = true, kept = new Map() } = {}) {
  const said = { at: 1_000_000, busy, onList, reloads: 0 };
  const renewal = createRenewal({
    own,
    kept: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) },
    busy: () => said.busy,
    onList: () => said.onList,
    reload: () => { said.reloads += 1; },
    now: () => said.at
  });
  return { said, renewal, kept };
}

test("a page left open on the list renews itself once when the server has a new version", () => {
  const { said, renewal } = page();
  assert.equal(renewal.heard("old"), false);
  assert.equal(renewal.heard("new"), true);
  assert.equal(renewal.heard("new"), false);
  assert.equal(said.reloads, 1);
});

test("a page that came back still old does not go round in circles, and a later version tries again", () => {
  const kept = new Map();
  page({ kept }).renewal.heard("new");
  const again = page({ kept });
  assert.equal(again.renewal.heard("new"), false);
  assert.equal(again.renewal.heard("newer"), true);
});

test("a chat being read is left alone until the person goes back to the list", () => {
  const { said, renewal } = page({ onList: false });
  assert.equal(renewal.heard("new"), false);
  said.onList = true;
  assert.equal(renewal.settle(), true);
});

test("an open chat renews when the person comes back to the app, before the first touch", () => {
  const { said, renewal } = page({ onList: false });
  renewal.heard("new");
  renewal.cameBack();
  said.at += 1500;
  assert.equal(renewal.heard("new"), true);

  const touched = page({ onList: false });
  touched.renewal.cameBack();
  touched.said.at += 500;
  touched.renewal.touched();
  assert.equal(touched.renewal.heard("new"), false);

  const late = page({ onList: false });
  late.renewal.cameBack();
  late.said.at += CAME_BACK_MS + 1;
  assert.equal(late.renewal.heard("new"), false);
});

test("nothing is lost: a message, a picture or a recording under way holds the new version back", () => {
  const { said, renewal } = page({ busy: true });
  assert.equal(renewal.heard("new"), false);
  said.busy = false;
  renewal.touched();
  assert.equal(renewal.settle(), false);
  said.at += STILL_MS;
  assert.equal(renewal.settle(), true);
});

test("a page that does not know its own version never reloads", () => {
  assert.equal(page({ own: "" }).renewal.heard("new"), false);
});

test("the server stamps the page with its version and says the same one on every answer and on the stream", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "hive-phone-build-"));
  const pod = newIdentity("pod");
  const broker = createSyncBroker({ dataDir, audience: pod.fingerprint, owner: "ana" });
  const http = createServer((request, response) => {
    const url = new URL(request.url, "http://sync");
    if (isSyncPath(url.pathname)) return serveSync(broker, request, response, url);
    response.writeHead(404);
    response.end();
  });
  await new Promise((ready) => http.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${http.address().port}`;
  try {
    const html = await (await fetch(`${url}/phone/`)).text();
    assert.equal(html.match(/<meta name="hive-build" content="([^"]+)">/)[1], phoneBuild());
    assert.equal((await fetch(`${url}/sync/hello`)).headers.get(BUILD_HEADER), phoneBuild());

    const heard = [];
    const { code } = broker.openCode({ person: "ana" });
    const phone = await Device.create({ name: "iPhone" });
    phone.onPageBuild = (build) => heard.push(build);
    await phone.pair(`${url}/sync`, code);
    await phone.sync();
    assert.ok(heard.length > 0);
    const before = heard.length;
    const up = new Promise((done) => phone.listen((note) => { if (note.kind === "state" && note.up) done(); }));
    await up;
    assert.ok(heard.length > before);
    assert.deepEqual([...new Set(heard)], [phoneBuild()]);
    phone.stream?.stop();
  } finally {
    http.closeAllConnections();
    http.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
