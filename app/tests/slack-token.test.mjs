import { test } from "node:test";
import assert from "node:assert/strict";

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

test("a failed 1Password read is not kept, so the next call asks again", async () => {
  const { tokenForSlack } = await slackModuleWith(REF);
  let answers = [{ value: "", error: "authorization prompt dismissed" }, { value: "xoxp-later" }];
  const read = async () => answers.shift();
  assert.equal(await tokenForSlack({ read }), "");
  assert.equal(await tokenForSlack({ read }), "xoxp-later");
  assert.equal(answers.length, 0);
});

test.after(() => { delete process.env.SLACK_USER_TOKEN; });
