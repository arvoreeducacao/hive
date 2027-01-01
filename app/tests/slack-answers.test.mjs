import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.HIVE_HUB = mkdtempSync(join(tmpdir(), "hive-slack-hub-"));
process.env.SLACK_TOKEN_FILE = join(process.env.HIVE_HUB, "no-slack-login.json");
process.env.SLACK_USER_TOKEN = "xoxp-made-up";

const PEOPLE = {
  UME: { real_name: "Ana", profile: { display_name: "ana" } },
  UTHEO: { real_name: "Theo Prado", profile: { display_name: "Theo" } },
  UBOT: { real_name: "Deploys", is_bot: true, profile: {} }
};
const CHANNELS = {
  C1: { name: "fair" },
  D1: { is_im: true, user: "UTHEO" },
  G1: { is_mpim: true, name: "mpdm-ana--theo--clara-1" }
};
const asked = [];
const threads = {
  C1: [
    { ts: "100.000100", user: "UME", text: "can we print it?" },
    { ts: "110.000100", user: "UBOT", bot_id: "B1", text: "build passed" },
    { ts: "120.000100", user: "UTHEO", bot_id: "B2", text: "yes <@UME>, see <https://x.test/a|the file> &amp; print", files: [{ name: "banner.pdf" }] },
    { ts: "125.000100", user: "UTHEO", subtype: "channel_join", text: "joined" },
    { ts: "130.000100", user: "UME", text: "thanks" }
  ],
  D1: [{ ts: "100.000100", user: "UME", text: "hi" }]
};
const history = { D1: [{ ts: "140.000100", user: "UTHEO", text: "approved" }, { ts: "100.000100", user: "UME", text: "hi" }] };

const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const { pathname, searchParams } = new URL(String(url));
  const method = pathname.split("/").pop();
  const q = Object.fromEntries(searchParams);
  asked.push([method, q]);
  const body = {
    "auth.test": () => ({ ok: true, user_id: "UME", user: "ana" }),
    "users.info": () => ({ ok: true, user: PEOPLE[q.user] }),
    "conversations.info": () => (CHANNELS[q.channel] ? { ok: true, channel: CHANNELS[q.channel] } : { ok: false, error: "channel_not_found" }),
    "conversations.replies": () => (q.channel === "C1" && !q.cursor && q.oldest
      ? { ok: true, messages: threads.C1.slice(0, 2), response_metadata: { next_cursor: "more" } }
      : { ok: true, messages: q.cursor ? threads.C1.slice(2) : threads[q.channel] }),
    "conversations.history": () => ({ ok: true, messages: history[q.channel] })
  }[method]();
  return { ok: true, status: 200, headers: new Headers(), json: async () => body };
};
after(() => { globalThis.fetch = realFetch; });

const { answersOnSlack, placeOnSlack } = await import("../lib/slack.mjs?case=answers");

test("a place on Slack is named as the person knows it", async () => {
  assert.deepEqual(await placeOnSlack("C1", "100.000100"), { name: "#fair", direct: false });
  assert.deepEqual(await placeOnSlack("D1", ""), { name: "Theo", direct: true });
  assert.deepEqual(await placeOnSlack("G1", ""), { name: "theo, clara", direct: true });
  await assert.rejects(placeOnSlack("C404", "1.0"), /channel_not_found/);
});

test("the answers of a thread come from every page, say who wrote, and mark the person and the robots", async () => {
  const said = await answersOnSlack({ channel: "C1", ts: "100.000100", after: 100.0001 });
  assert.deepEqual(said.map((one) => [one.who, one.mine, one.app]), [["Deploys", false, true], ["Theo", false, false], ["ana", true, false]]);
  assert.equal(said[1].text, "yes @ana, see the file (https://x.test/a) & print (banner.pdf)");
  assert.equal(asked.filter(([method]) => method === "conversations.history").length, 0, "a channel is read only inside the thread");
  assert.equal(asked.find(([method, q]) => method === "conversations.replies" && q.oldest)[1].oldest, "100.000100");
});

test("in a direct conversation an answer outside the thread counts too", async () => {
  const said = await answersOnSlack({ channel: "D1", ts: "100.000100", direct: true, after: 100.0001 });
  assert.deepEqual(said.map((one) => [one.at, one.who, one.text]), [[140.0001, "Theo", "approved"]]);
});
