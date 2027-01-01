import { test } from "node:test";
import assert from "node:assert/strict";

import { runBodyOf, scriptOf } from "../client.mjs";

const SCRIPT = "curl -fsS --max-time 3 http://127.0.0.1:4671/health || echo gateway-down; cat /etc/hostname";

test("a run travels encoded, so a firewall in front of the server never reads shell in the body", () => {
  const body = runBodyOf(SCRIPT, 5000);
  const wire = JSON.stringify(body);
  assert.doesNotMatch(wire, /127\.0\.0\.1|curl|\/etc\//);
  assert.equal(body.timeoutMs, 5000);
  assert.equal(scriptOf(body), SCRIPT);
});

test("an app from before the encoding still runs its plain script", () => {
  assert.equal(scriptOf({ script: SCRIPT }), SCRIPT);
  assert.equal(scriptOf({}), undefined);
});

test("accents and quotes come back exactly as they left", () => {
  const script = `node -e 'console.log("memória do time — ok")'`;
  assert.equal(scriptOf(runBodyOf(script)), script);
});
