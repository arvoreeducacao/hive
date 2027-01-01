import { test } from "node:test";
import assert from "node:assert/strict";
import { commitInCheckout, createReleaseHome, homeQuery, isRetired } from "../lib/release-home.mjs";

const HOUR = 60 * 60 * 1000;

function home(answers, { configured = "acme/old-hive", own = "acme-open/hive" } = {}) {
  const asked = [];
  let clock = 1000;
  const releaseHome = createReleaseHome({
    own,
    ask: async (args) => { asked.push(args); return answers.length > 1 ? answers.shift() : answers[0]; },
    now: () => clock
  });
  return { read: (named = configured) => releaseHome(named), asked, later: (ms) => { clock += ms; } };
}

test("a build that reads its own repository asks nobody where the releases live", async () => {
  const same = home([{ ok: true, out: "true\n" }], { configured: "acme-open/hive" });
  assert.equal(await same.read(), "acme-open/hive");
  const unset = home([{ ok: true, out: "true\n" }], { configured: "" });
  assert.equal(await unset.read(), "acme-open/hive");
  const nameless = home([{ ok: true, out: "true\n" }], { own: "" });
  assert.equal(await nameless.read(), "acme/old-hive");
  assert.deepEqual([...same.asked, ...unset.asked, ...nameless.asked], []);
});

test("the address somebody configured wins while that repository still publishes", async () => {
  const live = home([{ ok: true, out: "false\n" }]);
  assert.equal(await live.read(), "acme/old-hive");
  assert.deepEqual(live.asked, [homeQuery("acme/old-hive")]);
});

test("a configured repository that was archived or is gone gives way to the one the build names", async () => {
  assert.equal(await home([{ ok: true, out: "true\n" }]).read(), "acme-open/hive");
  assert.equal(await home([{ ok: false, error: "gh: Not Found (HTTP 404)" }]).read(), "acme-open/hive");
});

test("no network and a refused token say nothing about the repository, so the last answer stays and the next look asks again", async () => {
  for (const error of ["error connecting to api.github.com", "gh: Bad credentials (HTTP 401)", "gh: API rate limit exceeded (HTTP 403)", ""]) {
    assert.equal(isRetired({ ok: false, error }), false, error);
  }
  const flaky = home([{ ok: true, out: "true\n" }, { ok: false, error: "error connecting to api.github.com" }, { ok: true, out: "false\n" }]);
  assert.equal(await flaky.read(), "acme-open/hive");
  flaky.later(HOUR);
  assert.equal(await flaky.read(), "acme-open/hive");
  assert.equal(await flaky.read(), "acme/old-hive", "a repository that came out of the archive is read again");
  assert.equal(flaky.asked.length, 3);
});

test("the question is asked once an hour, not at every look for an update", async () => {
  const one = home([{ ok: true, out: "true\n" }]);
  await one.read();
  one.later(HOUR - 1);
  await one.read();
  assert.equal(one.asked.length, 1);
  one.later(1);
  await one.read();
  assert.equal(one.asked.length, 2);
});

test("a change of the configured address is asked about at once", async () => {
  const moved = home([{ ok: true, out: "true\n" }, { ok: true, out: "false\n" }]);
  assert.equal(await moved.read(), "acme-open/hive");
  assert.equal(await moved.read("acme/fork"), "acme/fork");
  assert.deepEqual(moved.asked, [homeQuery("acme/old-hive"), homeQuery("acme/fork")]);
});

test("an installed app compares itself only with a checkout that holds the commit it was built from", async () => {
  const knows = async (sha) => sha === "abc123";
  assert.equal(await commitInCheckout({ packaged: true, builtFrom: "abc123", knows }), "abc123");
  assert.equal(await commitInCheckout({ packaged: true, builtFrom: "fed987", knows }), "", "a checkout of another repository would offer to rebuild the app from old code");
  assert.equal(await commitInCheckout({ packaged: true, builtFrom: "", knows }), "HEAD");
  assert.equal(await commitInCheckout({ packaged: false, builtFrom: "fed987", knows }), "HEAD");
});
