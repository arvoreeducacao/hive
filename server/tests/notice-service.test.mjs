import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNoticeService, TRIES } from "../sync/notice-service.mjs";

function serviceSaying(answers, more = {}) {
  const tokenFile = join(mkdtempSync(join(tmpdir(), "hive-notice-")), "token");
  writeFileSync(tokenFile, "first\n");
  const asked = [];
  const lines = [];
  const announce = createNoticeService({
    url: "http://notices.example/v1/notices",
    tokenFile,
    ownUrl: () => "https://hive.example",
    retryMs: 0,
    log: (line) => lines.push(line),
    fetchImpl: async (url, init) => {
      asked.push({ url, token: init.headers.authorization, body: JSON.parse(init.body) });
      const answer = answers[Math.min(asked.length, answers.length) - 1];
      if (answer instanceof Error) throw answer;
      return new Response("{}", { status: answer });
    },
    ...more
  });
  return { announce, asked, lines, tokenFile };
}

test("a hive with no notice service has nobody to announce to", () => {
  assert.equal(createNoticeService({}), null);
  assert.equal(createNoticeService({ url: "http://notices.example" }), null);
});

test("a question is announced with the chat's address and none of its words", async () => {
  const { announce, asked } = serviceSaying([202]);
  assert.equal(await announce({ seat: "jonas-1", at: 7 }), true);
  assert.deepEqual(asked, [{
    url: "http://notices.example/v1/notices",
    token: "Bearer first",
    body: { id: "needs:jonas-1:7", title: "A Hive chat is waiting on you", body: "It asked a question. Tap to answer.", url: "https://hive.example/phone/?open=jonas-1" }
  }]);
});

test("a notification a chat sends is announced with words of its own", async () => {
  const { announce, asked } = serviceSaying([202], { language: "pt-BR" });
  await announce({ seat: "jonas-1", at: 7, why: "buzz" });
  assert.deepEqual(asked[0].body, { id: "buzz:jonas-1:7", title: "Um chat do Hive tem um aviso para você", body: "Toque para ler.", url: "https://hive.example/phone/?open=jonas-1" });
});

test("a call says it rings and which call it is, and one that is late only tells", async () => {
  const { announce, asked } = serviceSaying([202]);
  await announce({ seat: "jonas-1", at: 7, why: "call", call: { id: "a1b2c3d4", late: false } });
  await announce({ seat: "jonas-1", at: 7, why: "call", call: { id: "a1b2c3d4", late: true } });
  const told = { id: "call:jonas-1:a1b2c3d4", title: "A Hive chat called you", body: "Tap to see what it wanted.", url: "https://hive.example/phone/?open=jonas-1&call=a1b2c3d4" };
  assert.deepEqual(asked.map((one) => one.body), [{ ...told, rings: true }, told]);
});

test("the words follow the language the hive was given, and an unknown one falls back to English", async () => {
  const spoken = async (language) => {
    const { announce, asked } = serviceSaying([202], { language });
    await announce({ seat: "jonas-1", at: 7 });
    return asked[0].body.title;
  };
  assert.equal(await spoken("pt-BR"), "Um chat do Hive espera você");
  assert.equal(await spoken("xx"), "A Hive chat is waiting on you");
});

test("the token is read again for every notice, because the cluster rotates it", async () => {
  const { announce, asked, tokenFile } = serviceSaying([202]);
  await announce({ seat: "jonas-1", at: 7 });
  writeFileSync(tokenFile, "second\n");
  await announce({ seat: "jonas-1", at: 8 });
  assert.deepEqual(asked.map((one) => one.token), ["Bearer first", "Bearer second"]);
});

test("a service that is away is asked again with the same id, then left alone", async () => {
  const back = serviceSaying([new Error("offline"), 503, 202]);
  assert.equal(await back.announce({ seat: "jonas-1", at: 7 }), true);
  assert.deepEqual(new Set(back.asked.map((one) => one.body.id)), new Set(["needs:jonas-1:7"]));
  assert.deepEqual(back.lines, []);

  const gone = serviceSaying([503]);
  assert.equal(await gone.announce({ seat: "jonas-1", at: 7 }), false);
  assert.equal(gone.asked.length, TRIES);
  assert.equal(gone.lines.length, 1);
});

test("a refusal is not asked again", async () => {
  const { announce, asked, lines } = serviceSaying([401]);
  assert.equal(await announce({ seat: "jonas-1", at: 7 }), false);
  assert.equal(asked.length, 1);
  assert.match(lines[0], /jonas-1: 401$/);
});

test("a hive with no address of its own does not announce a link nobody can open", async () => {
  const { announce, asked } = serviceSaying([202], { ownUrl: () => "" });
  assert.equal(await announce({ seat: "jonas-1", at: 7 }), false);
  assert.equal(asked.length, 0);
});
