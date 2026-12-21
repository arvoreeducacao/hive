import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.HIVE_HUB = mkdtempSync(join(tmpdir(), "hive-slack-hub-"));
process.env.SLACK_TOKEN_FILE = join(process.env.HIVE_HUB, "no-slack-login.json");

const REF = "op://Employee/hub-env/SLACK_USER_TOKEN";
let fresh = 0;

async function slackModuleWith(token) {
  process.env.SLACK_USER_TOKEN = token;
  fresh += 1;
  return import(`../lib/slack.mjs?case=${fresh}`);
}

test("a SLACK_USER_TOKEN kept in 1Password reaches slack as the real token, read once", async () => {
  const { tokenForSlack } = await slackModuleWith(REF);
  const asked = [];
  const read = async (value) => { asked.push(value); return { value: "xoxp-real" }; };
  const both = await Promise.all([tokenForSlack({ read }), tokenForSlack({ read })]);
  assert.deepEqual(both, ["xoxp-real", "xoxp-real"]);
  assert.equal(await tokenForSlack({ read }), "xoxp-real");
  assert.deepEqual(asked, [REF]);
});

test("a token written in the clear is used as it is", async () => {
  const { tokenForSlack } = await slackModuleWith("xoxp-clear");
  assert.equal(await tokenForSlack(), "xoxp-clear");
});

test("a refused 1Password read does not open a new window on the next background call", async () => {
  const { tokenForSlack } = await slackModuleWith(REF);
  let asked = 0;
  const read = async () => { asked += 1; return asked === 1 ? { value: "", error: "authorization prompt dismissed" } : { value: "xoxp-later" }; };
  let clock = 1000;
  const now = () => clock;
  assert.equal(await tokenForSlack({ read, now }), "");
  clock += 45 * 1000;
  assert.equal(await tokenForSlack({ read, now }), "");
  assert.equal(asked, 1);
  clock += 10 * 60 * 1000;
  assert.equal(await tokenForSlack({ read, now }), "xoxp-later");
});

test("an action of the person asks 1Password again right away", async () => {
  const { tokenForSlack } = await slackModuleWith(REF);
  const answers = [{ value: "", error: "authorization prompt dismissed" }, { value: "xoxp-now" }];
  const read = async () => answers.shift();
  assert.equal(await tokenForSlack({ read }), "");
  assert.equal(await tokenForSlack({ read, insist: true }), "xoxp-now");
});

test("by default the token comes from the value the hub gateway already read from 1Password", async (t) => {
  const asked = [];
  const gateway = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      asked.push({ path: req.url, refs: JSON.parse(body).refs });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ values: { [REF]: "xoxp-from-gateway" } }));
    });
  });
  await new Promise((done) => gateway.listen(0, "127.0.0.1", done));
  t.after(() => { gateway.close(); delete process.env.HIVE_MCP_GATEWAY_PORT; });
  process.env.HIVE_MCP_GATEWAY_PORT = String(gateway.address().port);
  const { tokenForSlack } = await slackModuleWith(REF);
  assert.equal(await tokenForSlack(), "xoxp-from-gateway");
  assert.deepEqual(asked, [{ path: "/vault/read", refs: [REF] }]);
});

test.after(() => { delete process.env.SLACK_USER_TOKEN; });

test("a token from slack_login wins over the hub .env and is picked up without a restart", async () => {
  const { tokenForSlack, signedInSlackToken } = await slackModuleWith("xoxp-from-env-test");
  const dir = mkdtempSync(join(tmpdir(), "hive-slack-login-"));
  const file = join(dir, "token.json");
  assert.equal(await signedInSlackToken(file), "");
  assert.equal(await tokenForSlack({ signedIn: () => signedInSlackToken(file) }), "xoxp-from-env-test");
  writeFileSync(file, JSON.stringify({ token: "xoxp-signed-in-test" }));
  assert.equal(await tokenForSlack({ signedIn: () => signedInSlackToken(file) }), "xoxp-signed-in-test");
  writeFileSync(file, JSON.stringify({ token: "xoxb-bot-test-value" }));
  assert.equal(await signedInSlackToken(file), "");
});
