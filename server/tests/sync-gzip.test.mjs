import assert from "node:assert/strict";
import { createServer, request as ask } from "node:http";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { PACK_FLOOR, serveSync } from "../sync/mount.mjs";

const answered = (body, status = 200) => ({
  answer: async () => ({ status, headers: { "content-type": "application/json", "cache-control": "no-store" }, body })
});

async function reach(broker, headers = {}) {
  const http = createServer((request, response) => serveSync(broker, request, response, new URL(request.url, "http://sync")));
  await new Promise((ready) => http.listen(0, "127.0.0.1", ready));
  const { port } = http.address();
  try {
    return await new Promise((done, fail) => {
      ask({ port, host: "127.0.0.1", path: "/sync/seats", headers }, (response) => {
        const pieces = [];
        response.on("data", (piece) => pieces.push(piece));
        response.on("end", () => done({ status: response.statusCode, headers: response.headers, raw: Buffer.concat(pieces) }));
      }).on("error", fail).end();
    });
  } finally {
    await new Promise((done) => http.close(done));
  }
}

const roster = JSON.stringify({ seats: Array.from({ length: 200 }, (_, at) => ({ id: `seat-${at}`, title: "ação", kind: "mac" })) });

test("a long answer travels packed to whoever takes gzip, and says the same thing", async () => {
  const said = await reach(answered(roster), { "accept-encoding": "gzip, deflate, br" });
  assert.equal(said.status, 200);
  assert.equal(said.headers["content-encoding"], "gzip");
  assert.equal(said.headers.vary, "accept-encoding");
  assert.equal(said.headers["cache-control"], "no-store");
  assert.ok(said.raw.length < Buffer.byteLength(roster) / 4);
  assert.equal(gunzipSync(said.raw).toString("utf8"), roster);
});

test("a client that does not take gzip, or a short answer, gets it plain", async () => {
  for (const headers of [{}, { "accept-encoding": "br" }, { "accept-encoding": "gzip;q=0, br" }]) {
    const said = await reach(answered(roster), headers);
    assert.equal(said.headers["content-encoding"], undefined);
    assert.equal(said.raw.toString("utf8"), roster);
  }
  const short = JSON.stringify({ ok: true });
  assert.ok(short.length < PACK_FLOOR);
  const said = await reach(answered(short), { "accept-encoding": "gzip" });
  assert.equal(said.headers["content-encoding"], undefined);
  assert.equal(said.raw.toString("utf8"), short);
});

test("a refusal keeps its status when it is packed", async () => {
  const said = await reach(answered(roster, 409), { "accept-encoding": "gzip" });
  assert.equal(said.status, 409);
  assert.equal(gunzipSync(said.raw).toString("utf8"), roster);
});
