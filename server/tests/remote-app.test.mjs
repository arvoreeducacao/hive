import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { newIdentity } from "../identity.mjs";
import { REVOKED_CLOSE, TOKEN_LASTS_MS, originsOf } from "../remote-app/door.mjs";
import { PICTURE_BYTES_CEILING, PICTURE_LINK_MS, UPLOAD_LINK_MS } from "../remote-app/host.mjs";
import { CALLS, ROUTES } from "../remote-app/protocol.mjs";
import { createOnce } from "../remote-app/proof.mjs";
import { phraseIn, phrases } from "../remote-app/words.mjs";
import { createBroker } from "../server.mjs";
import { appOn, computerOn, newSigner, openStage, until } from "./remote-app-stage.mjs";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "remote-app");
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

let stage = null;
afterEach(async () => {
  await stage?.close();
  stage = null;
});

const why = (said) => said.body.dpopFailureReason ?? said.body.credentialFailureReason ?? said.body.reason;
const listOf = (watch) => {
  const rows = new Map();
  for (const one of watch.values) {
    if (one.kind === "snapshot") for (const thread of one.snapshot.threads) rows.set(thread.id, thread);
    if (one.kind === "thread.updated") rows.set(one.thread.id, one.thread);
    if (one.kind === "thread.removed") rows.delete(one.threadId);
  }
  return [...rows.values()];
};
const messagesOf = (watch) => {
  const rows = new Map();
  for (const one of watch.values) {
    if (one.kind === "snapshot") {
      rows.clear();
      for (const message of one.projection.messages) rows.set(message.id, message);
    }
    if (one.kind === "event" && one.event.type === "message.updated") rows.set(one.event.payload.id, one.event.payload);
  }
  return [...rows.values()];
};
const PIXEL_BYTES = Buffer.from(PIXEL, "base64");
const askUpload = (talk, given) => talk.call(CALLS.uploadLink, { name: "a.png", mimeType: "image/png", sizeBytes: PIXEL_BYTES.length, ...given });
const upload = async (link, body = PIXEL_BYTES) => (await fetch(`${stage.url}${link.relativeUrl}`, { method: "POST", headers: { "content-type": "image/png" }, body })).status;
const attached = (link) => [{ type: "image", id: link.attachmentId, name: "a.png", mimeType: "image/png", sizeBytes: PIXEL_BYTES.length }];
const say = (text, extra = {}) => ({ type: "message.dispatch", commandId: `command-${text}`, threadId: "queue", messageId: `message-${text}`, text, attachments: [], ...extra });

async function talking(given) {
  stage = await openStage(given);
  await stage.computer.openSeat();
  const app = await stage.pairedApp();
  const talk = await app.open();
  await until(async () => (await talk.call(CALLS.titles, { threadIds: ["queue"] })).queue === "The CRM queue", "the chat to reach the app");
  return { app, talk };
}

test("the app reads who the server is before it pairs, and nothing else opens without a signature", async () => {
  stage = await openStage();
  const app = appOn(stage.url);
  const said = await app.call("GET", ROUTES.descriptor, {});
  assert.equal(said.status, 200);
  assert.equal(said.body.orchestrationProtocolVersion, 2);
  assert.equal(said.body.capabilities.accessTokenRenewal, true, "without it the app falls back to a token that opens the door by being held");
  assert.deepEqual((await app.call("GET", ROUTES.session, {})).body.authenticated, false);
  assert.equal((await app.call("POST", ROUTES.ticket, {})).status, 401);
});

test("the code of who gets in pairs the app once, and the roster shows it as a phone", async () => {
  stage = await openStage();
  const code = await stage.computer.code();
  const app = appOn(stage.url);
  const said = await app.comeIn(code);
  assert.equal(said.status, 200, JSON.stringify(said.body));
  assert.equal(said.body.token_type, "DPoP");
  const row = stage.sync.state.devices.find((one) => one.name === "iPhone");
  assert.equal(row.kind, "phone");
  assert.equal(row.person, "jonas");
  assert.equal((await app.call("GET", ROUTES.session)).body.authenticated, true);
  assert.equal((await appOn(stage.url).comeIn(code)).status, 401, "the code worked twice");
});

test("a pairing with no signature is refused and leaves the code for the one who signs", async () => {
  stage = await openStage();
  const code = await stage.computer.code();
  const app = appOn(stage.url);
  const said = await app.exchange({ subject_token: code }, {});
  assert.equal(said.status, 401);
  assert.equal(why(said), "invalid_proof");
  assert.equal((await app.comeIn(code)).status, 200);
});

test("a proof that already paired one app pairs no other", async () => {
  stage = await openStage();
  const app = appOn(stage.url);
  const proof = app.prove({ method: "POST", url: `${stage.url}${ROUTES.token}` });
  assert.equal((await app.exchange({ subject_token: await stage.computer.code() }, { dpop: proof })).status, 200);
  const code = await stage.computer.code();
  const again = await app.exchange({ subject_token: code }, { dpop: proof });
  assert.equal(again.status, 401);
  assert.equal(why(again), "replay");
  assert.equal(readdirSync(stage.dir).length, 1);
  assert.equal((await appOn(stage.url).comeIn(code)).status, 200, "the replay spent the code");
});

test("five wrong codes close the pairing here too", async () => {
  stage = await openStage();
  const code = await stage.computer.code();
  for (let round = 0; round < 5; round += 1) assert.equal((await appOn(stage.url).comeIn("WRONG123")).status, 401);
  assert.equal((await appOn(stage.url).comeIn(code)).status, 401, "the code outlived five wrong tries");
});

test("a service code does not let a chat app in", async () => {
  stage = await openStage();
  const said = await appOn(stage.url).comeIn(await stage.computer.code({ kind: "service" }));
  assert.equal(said.status, 401);
  assert.deepEqual(stage.sync.state.devices.filter((one) => one.kind === "service" && !one.revokedAt), []);
  assert.equal(existsSync(stage.dir), false);
});

test("holding the token opens nothing: every request needs the key, once, for this address, on time", async () => {
  stage = await openStage();
  const app = await stage.pairedApp();
  const url = `${stage.url}${ROUTES.session}`;
  const ask = (proof, scheme = "DPoP") => app.call("GET", ROUTES.session, { authorization: `${scheme} ${app.token}`, ...(proof ? { dpop: proof } : {}) });
  const fresh = (given = {}) => app.prove({ method: "GET", url, token: app.token, ...given });

  assert.equal(why(await ask(null, "Bearer")), "invalid_proof");
  assert.equal(why(await ask(null)), "invalid_proof");
  assert.equal(why(await ask(newSigner().prove({ method: "GET", url, token: app.token }))), "key_mismatch");
  assert.equal(why(await ask(fresh({ method: "POST" }))), "request_mismatch");
  assert.equal(why(await ask(fresh({ url: `https://elsewhere.example${ROUTES.session}` }))), "request_mismatch");
  assert.equal(why(await ask(fresh({ token: "another" }))), "token_mismatch");
  assert.equal(why(await ask(fresh({ at: Date.now() - 5 * 60 * 1000 }))), "time_window");
  assert.equal(why(await ask(fresh({ header: { alg: "none" } }))), "invalid_proof");
  const [head, body, signature] = fresh().split(".");
  const forged = Buffer.from(signature, "base64url");
  forged[10] ^= 1;
  assert.equal(why(await ask(`${head}.${body}.${forged.toString("base64url")}`)), "invalid_proof");

  const proof = fresh();
  assert.equal((await ask(proof)).status, 200);
  assert.equal(why(await ask(proof)), "replay");
});

test("a token somebody edits is not a token", async () => {
  stage = await openStage();
  const app = await stage.pairedApp();
  const [id, until, seal] = app.token.split(".");
  for (const token of [`${id}.${until}z.${seal}`, `${id}.${until}`, `../..${id}.${until}.${seal}`, `${"0".repeat(24)}.${until}.${seal}`]) {
    app.token = token;
    assert.equal((await app.call("GET", ROUTES.session)).status, 401, token);
  }
});

test("the address a proof names is the server's own, whatever the request says it is", () => {
  assert.deepEqual(originsOf("evil.example", "https://hive.example"), ["https://hive.example"]);
  assert.deepEqual(originsOf("127.0.0.1:8791", "https://hive.example"), ["https://hive.example", "https://127.0.0.1:8791", "http://127.0.0.1:8791"]);
  assert.deepEqual(originsOf("hive.local:8791", ""), ["https://hive.local:8791", "http://hive.local:8791"]);
});

test("a token lasts an hour, and only the key that paired renews it", async () => {
  let ahead = 0;
  stage = await openStage({ now: () => Date.now() + ahead });
  const app = await stage.pairedApp();
  const old = app.token;
  ahead = TOKEN_LASTS_MS + 1000;
  const late = (method, path, token) => app.prove({ method, url: `${stage.url}${path}`, token, at: Date.now() + ahead });
  const asked = await app.call("GET", ROUTES.session, { authorization: `DPoP ${old}`, dpop: late("GET", ROUTES.session, old) });
  assert.equal(why(asked), "session_expired");

  const renewal = { subject_token: old, subject_token_type: "urn:ietf:params:oauth:token-type:access_token" };
  const thief = newSigner().prove({ method: "POST", url: `${stage.url}${ROUTES.token}`, at: Date.now() + ahead });
  assert.equal(why(await app.exchange(renewal, { dpop: thief })), "key_mismatch");
  assert.equal((await app.exchange(renewal, { dpop: late("POST", ROUTES.token) })).status, 200);
  assert.notEqual(app.token, old);
  assert.equal((await app.call("GET", ROUTES.session, { authorization: `DPoP ${app.token}`, dpop: late("GET", ROUTES.session, app.token) })).status, 200);
});

test("a socket ticket works once and only for the key it was given to", async () => {
  stage = await openStage();
  const app = await stage.pairedApp();
  const refused = (live) => new Promise((done) => { live.once("unexpected-response", (_, response) => done(response.statusCode)); live.once("open", () => done("open")); live.on("error", () => {}); });
  assert.equal(await refused(app.dial(await app.ticket(), { by: newSigner() })), 401);
  assert.equal(await refused(app.dial("made-up")), 401);
  const ticket = await app.ticket();
  const live = app.dial(ticket);
  assert.equal(await refused(live), "open");
  assert.equal(await refused(app.dial(ticket)), 401);
  live.close();
});

test("the app lists the chats and follows a new one, its title and its end", async () => {
  const { talk } = await talking();
  const watch = talk.watch(CALLS.watchList);
  const [row] = await until(() => (listOf(watch).length === 1 ? listOf(watch) : null), "the list");
  assert.equal(row.title, "The CRM queue");
  assert.equal(row.status, "completed");
  assert.equal(row.latestVisibleMessage.text, "I found three contacts.");
  assert.deepEqual(row.modelSelection.options, [{ id: "effort", value: "high" }]);
  await stage.computer.openSeat("other", "Another one");
  await until(() => listOf(watch).some((one) => one.title === "Another one" && one.status === "completed"), "the new chat");
  await stage.computer.mac.closeSeat("other");
  await until(() => listOf(watch).find((one) => one.id === "other")?.settledOverride === "settled", "the closed chat");
});

test("a message sent from the app reaches the computer once and the answer comes back", async () => {
  const { talk } = await talking();
  const watch = talk.watch(CALLS.watchThread, { threadId: "queue" });
  await until(() => messagesOf(watch).length === 2, "the chat");
  await Promise.all([talk.call(CALLS.command, say("Call Ana")), talk.call(CALLS.command, say("Call Ana"))]);
  await until(async () => (await talk.call(CALLS.thread, { threadId: "queue" })).runs.at(-1).status === "running", "the message in the chat");
  await stage.computer.mac.write("queue", { type: "assistant", text: "I called." });
  await until(() => messagesOf(watch).at(-1)?.text === "I called.", "the answer");
  assert.deepEqual(messagesOf(watch).map((one) => one.text), ["Read the queue", "I found three contacts.", "Call Ana", "I called."]);
  assert.equal(messagesOf(watch)[2].id, "message-Call Ana", "the app shows the message twice when its id changes");
  assert.deepEqual(stage.computer.heard.filter((one) => one.type === "say").map((one) => one.text), ["Call Ana"]);
});

test("a question is answered from the app, and the stop button stops", async () => {
  const { talk } = await talking();
  await stage.computer.mac.write("queue", { type: "question", id: "ask-1", questions: [{ question: "Which one?", header: "Choice", options: [{ label: "A" }, { label: "B" }] }] });
  await until(async () => (await talk.call(CALLS.thread, { threadId: "queue" })).runtimeRequests.length === 1, "the question");
  await talk.call(CALLS.command, { type: "runtime-request.respond", commandId: "c1", threadId: "queue", requestId: "ask-1", answers: { q0: "B" } });
  await until(() => stage.computer.heard.some((one) => one.type === "answer"), "the answer");
  assert.deepEqual(stage.computer.heard.find((one) => one.type === "answer").answers, { "Which one?": "B" });
  await talk.call(CALLS.command, { type: "run.interrupt", commandId: "c2", threadId: "queue" });
  await until(() => stage.computer.heard.some((one) => one.type === "interrupt"), "the stop");
});

test("the model changes from the app, and a refusal comes back as words", async () => {
  const { talk } = await talking();
  const config = await until(async () => {
    const said = await talk.call(CALLS.config);
    return said.providers.length ? said : null;
  }, "the models");
  assert.deepEqual(config.providers.map((one) => one.displayName), ["Claude · work", "Claude · spare", "Codex"]);
  const { modelSelection } = (await talk.call(CALLS.thread, { threadId: "queue" })).thread;
  const pick = (model, commandId) => ({ type: "thread.model-selection.set", commandId, threadId: "queue", modelSelection: { ...modelSelection, model } });
  await talk.call(CALLS.command, pick("default", "m1"));
  assert.deepEqual(stage.computer.heard.at(-1), { type: "control", op: "setModel", model: "default" });
  await until(async () => (await talk.call(CALLS.thread, { threadId: "queue" })).thread.modelSelection.model === "default", "the new model");
  stage.computer.behaviour.refuse = "busy";
  await assert.rejects(talk.call(CALLS.command, pick("opus", "m2")), /The chat refused the change: busy/);
});

test("every account the app sees is switched on, so its send button is not locked", async () => {
  const { talk } = await talking();
  const config = await until(async () => {
    const said = await talk.call(CALLS.config);
    return said.providers.length ? said : null;
  }, "the accounts");
  const { modelSelection } = (await talk.call(CALLS.thread, { threadId: "queue" })).thread;
  const instances = config.settings.providerInstances;
  assert.deepEqual(instances[modelSelection.instanceId], { driver: "claudeAgent", enabled: true });
  for (const { instanceId, driver } of config.providers) assert.deepEqual(instances[instanceId], { driver, enabled: true });
});

test("a chat that says the full name of its model finds it in the app's list", async () => {
  const { talk } = await talking();
  const config = await until(async () => {
    const said = await talk.call(CALLS.config);
    return said.providers.length ? said : null;
  }, "the models");
  const [usual, opus] = config.providers[0].models;
  assert.equal(usual.aliases, undefined);
  assert.deepEqual(opus.aliases, ["claude-opus-5-6[1m]", "claude-opus-5-6"]);
});

test("a new chat opens on the computer and keeps the id the app gave it", async () => {
  const { talk } = await talking();
  stage.computer.behaviour.onBirth = async () => {
    await stage.computer.openSeat("fresh", "Fresh");
    return { id: "job-1", name: "fresh" };
  };
  const said = await talk.call(CALLS.launch, { commandId: "l1", threadId: "thread-1", projectId: "hive-computer", title: "Look at this", initialMessage: { messageId: "first", text: "Look at this", attachments: [] } });
  assert.equal(said.threadId, "thread-1");
  await until(async () => (await talk.call(CALLS.thread, { threadId: "thread-1" })).messages.some((one) => one.text === "I found three contacts."), "the chat behind the new thread");
  assert.equal(stage.computer.births[0].where, "local");
  assert.equal(stage.computer.births[0].prompt, "Look at this");
});

test("the pictures of a first message wait for the chat, and go again when the first try fails", async () => {
  const { talk } = await talking();
  stage.computer.behaviour.onBirth = async () => {
    await stage.computer.openSeat("fresh", "Fresh");
    return { id: "job-1", name: "fresh" };
  };
  const real = stage.sync.answer;
  let refused = 0;
  stage.sync.answer = (request) => {
    if (refused === 0 && request.method === "POST" && /\/blobs$/.test(request.path)) {
      refused += 1;
      return { status: 503, headers: {}, body: JSON.stringify({ error: "not now" }) };
    }
    return real(request);
  };
  const { attachments } = await talk.call(CALLS.keepPictures, { threadId: "thread-2", attachments: [{ type: "image", name: "a.png", mimeType: "image/png", dataUrl: `data:image/png;base64,${PIXEL}` }] });
  await talk.call(CALLS.launch, { commandId: "l2", threadId: "thread-2", projectId: "hive-computer", title: "Look", initialMessage: { messageId: "first", text: "Look", attachments } });
  await until(() => refused === 1, "the first try");
  await stage.computer.mac.write("fresh", { type: "assistant", text: "Ready." });
  await until(() => stage.computer.heard.some((one) => one.images?.length === 1), "the picture on the second try");
  await stage.computer.mac.write("fresh", { type: "assistant", text: "Seen." });
  await until(async () => (await talk.call(CALLS.thread, { threadId: "thread-2" })).messages.some((one) => one.text === "Seen."), "the next line");
  assert.equal(stage.computer.heard.filter((one) => one.images).length, 1, "the picture went twice");
});

test("the app cannot pretend a chat runs with less access than it does", async () => {
  const { talk } = await talking();
  const mode = (runtimeMode) => talk.call(CALLS.command, { type: "thread.runtime-mode.set", commandId: runtimeMode, threadId: "queue", runtimeMode });
  await mode("full-access");
  await assert.rejects(mode("approval-required"), /does not do this from the phone yet/);
  await assert.rejects(talk.call(CALLS.command, { type: "thread.interaction-mode.set", commandId: "plan", threadId: "queue", interactionMode: "plan" }), /does not do this from the phone yet/);
});

test("a picture goes to the chat, and its link opens that picture alone, for a while", async () => {
  let ahead = 0;
  const { app, talk } = await talking({ now: () => Date.now() + ahead });
  const { attachments } = await talk.call(CALLS.keepPictures, { threadId: "queue", attachments: [{ type: "image", name: "a.png", mimeType: "image/png", sizeBytes: 70, dataUrl: `data:image/png;base64,${PIXEL}` }] });
  await talk.call(CALLS.command, say("See this", { attachments }));
  await until(() => stage.computer.heard.some((one) => one.images?.length === 1), "the picture on the computer");
  const { relativeUrl } = await talk.call(CALLS.pictureLink, { resource: { _tag: "attachment", attachmentId: attachments[0].id } });
  assert.match(relativeUrl, /^\/api\/assets\/[\w.-]+\/[^/\\?#\s]+$/, "the app refuses any other shape of link");
  const opened = await fetch(`${stage.url}${relativeUrl}`);
  assert.equal(opened.headers.get("content-type"), "image/png");
  assert.equal(Buffer.from(await opened.arrayBuffer()).toString("base64"), PIXEL);
  assert.equal((await fetch(`${stage.url}${ROUTES.pictures}${attachments[0].id}`)).status, 404, "the name of a picture is not its link");
  ahead = PICTURE_LINK_MS + 1000;
  assert.equal((await fetch(`${stage.url}${relativeUrl}`)).status, 404, "the link never ended");
  await assert.rejects(talk.call(CALLS.keepPictures, { threadId: "queue", attachments: [{ type: "image", name: "a.svg", mimeType: "image/svg+xml", dataUrl: "data:image/svg+xml;base64,AAAA" }] }), /only takes pictures/);
  assert.equal((await app.call("GET", "/api/orchestration/shell")).status, 503, "the app takes another way only when the answer is 503");
});

test("the phone sends a picture through its own link, and the chat gets it once", async () => {
  const { talk } = await talking();
  const link = await askUpload(talk);
  assert.match(link.relativeUrl, /^\/api\/attachments\/upload\/(?!\.{1,2}$)[\w.-]+$/u, "the app refuses any other shape of link");
  assert.equal(await upload(link), 200);
  assert.equal(await upload(link), 404, "the link worked twice");
  const open = async () => {
    const { relativeUrl } = await talk.call(CALLS.pictureLink, { resource: { _tag: "attachment", attachmentId: link.attachmentId } });
    return relativeUrl;
  };
  const read = async (relativeUrl) => Buffer.from(await (await fetch(`${stage.url}${relativeUrl}`)).arrayBuffer()).toString("base64");
  const early = await open();
  assert.equal(await read(early), PIXEL);
  await talk.call(CALLS.command, say("See this", { attachments: attached(link) }));
  await until(() => stage.computer.heard.some((one) => one.images?.length === 1), "the picture on the computer");
  assert.equal(await read(early), PIXEL, "the link of the draft died when the message went");
  assert.equal(await read(await open()), PIXEL);
  await talk.call(CALLS.command, say("And again", { attachments: attached(link) }));
  await until(() => stage.computer.heard.filter((one) => one.images?.length === 1).length === 2, "the same picture again");
  const [first, second] = stage.computer.heard.filter((one) => one.images);
  assert.deepEqual(first.images, second.images);
});

test("an upload link takes only the picture it was made for", async () => {
  let ahead = 0;
  const { talk } = await talking({ now: () => Date.now() + ahead });
  await assert.rejects(askUpload(talk, { mimeType: "image/svg+xml" }), /only takes pictures/);
  await assert.rejects(askUpload(talk, { type: "file", mimeType: "image/png" }), /only takes pictures/);
  await assert.rejects(askUpload(talk, { sizeBytes: PICTURE_BYTES_CEILING + 1 }), /too big/);
  const link = await askUpload(talk);
  assert.equal(await upload(link, Buffer.concat([PIXEL_BYTES, PIXEL_BYTES])), 400);
  assert.equal(await upload(link, PIXEL_BYTES.subarray(1)), 400);
  assert.equal((await fetch(`${stage.url}${link.relativeUrl.replace(ROUTES.uploads, ROUTES.pictures)}`)).status, 404, "an upload link opened something");
  assert.equal(await upload({ relativeUrl: `${ROUTES.uploads}${link.attachmentId}` }), 404, "the name of a picture is not its link");
  assert.equal(await upload(link), 200, "a wrong try burned the link");
  const late = await askUpload(talk);
  ahead = UPLOAD_LINK_MS + 1000;
  assert.equal(await upload(late), 404, "the link never ended");
});

test("a picture that never arrived stops the message and tells the app to send it again", async () => {
  const { talk } = await talking();
  const link = await askUpload(talk);
  await assert.rejects(talk.call(CALLS.command, say("See this", { attachments: attached(link) })), /did not reach the Hive/);
  await assert.rejects(talk.call(CALLS.launch, { commandId: "l3", threadId: "thread-3", projectId: "hive-computer", initialMessage: { messageId: "first", text: "Look", attachments: attached(link) } }), /did not reach the Hive/);
  assert.equal(stage.computer.heard.some((one) => one.type === "say"), false);
  assert.equal(stage.computer.births.length, 0);
  const resource = { _tag: "attachment", attachmentId: link.attachmentId };
  await assert.rejects(talk.call(CALLS.pictureLink, { resource }), (wrong) => {
    assert.deepEqual(wrong.cause, { _tag: "Fail", error: { _tag: "AssetAttachmentNotFoundError", resource } });
    return true;
  });
  await upload(link);
  await talk.call(CALLS.dropUpload, { attachmentId: link.attachmentId });
  await assert.rejects(talk.call(CALLS.pictureLink, { resource }));
  const dropped = await askUpload(talk);
  await talk.call(CALLS.dropUpload, { attachmentId: dropped.attachmentId });
  assert.equal(await upload(dropped), 404, "a dropped picture still had a link");
});

test("a new chat opens with the picture the phone sent through its link", async () => {
  const { talk } = await talking();
  stage.computer.behaviour.onBirth = async () => {
    await stage.computer.openSeat("fresh", "Fresh");
    return { id: "job-1", name: "fresh" };
  };
  const link = await askUpload(talk);
  await upload(link);
  await talk.call(CALLS.launch, { commandId: "l4", threadId: "thread-4", projectId: "hive-computer", title: "Look", initialMessage: { messageId: "first", text: "Look", attachments: attached(link) } });
  await until(() => stage.computer.heard.some((one) => one.images?.length === 1), "the picture in the new chat");
});

test("a new chat keeps its picture when the draft lets go of it, and says so when the server lost it", async () => {
  const { app, talk } = await talking();
  const launch = (line, link, threadId) => line.call(CALLS.launch, { commandId: `launch-${threadId}`, threadId, projectId: "hive-computer", title: "Look", initialMessage: { messageId: `first-${threadId}`, text: "Look", attachments: attached(link) } });
  let release;
  const birthOf = (name) => async () => {
    await new Promise((done) => { release = done; });
    await stage.computer.openSeat(name, name);
    return { id: `job-${name}`, name };
  };
  stage.computer.behaviour.onBirth = birthOf("fresh");
  const link = await askUpload(talk);
  await upload(link);
  await launch(talk, link, "thread-5");
  await talk.call(CALLS.dropUpload, { attachmentId: link.attachmentId });
  await until(() => release, "the birth");
  release();
  await until(() => stage.computer.heard.some((one) => one.images?.length === 1), "the picture the draft let go of");
  release = null;
  stage.computer.behaviour.onBirth = birthOf("later");
  const second = await askUpload(talk);
  await upload(second);
  await launch(talk, second, "thread-6");
  await until(() => release, "the second birth");
  stage.restartDoor();
  await app.open();
  release();
  await until(() => stage.computer.heard.some((one) => /lost on the way/.test(one.text ?? "")), "the word about the lost picture");
  assert.equal(stage.computer.heard.filter((one) => one.images).length, 1);
});

test("an upload that goes past its size is cut, not read to the end", async () => {
  const { talk } = await talking();
  const link = await askUpload(talk);
  let sent = 0;
  const chunk = Buffer.alloc(64 << 10);
  const endless = new ReadableStream({ pull(out) { sent += chunk.length; if (sent > (64 << 20)) out.close(); else out.enqueue(chunk); } });
  const status = await fetch(`${stage.url}${link.relativeUrl}`, { method: "POST", body: endless, duplex: "half" }).then((said) => said.status, () => "cut");
  assert.ok(status === 400 || status === "cut", String(status));
  assert.ok(sent < (32 << 20), `the server read on: ${sent} bytes`);
  assert.equal(await upload(link), 200);
});

test("revoking the app hangs up at once, wipes its keys and tells it to pair again", async () => {
  const { app, talk } = await talking();
  const { relativeUrl } = await talk.call(CALLS.pictureLink, { resource: { _tag: "attachment", attachmentId: (await talk.call(CALLS.keepPictures, { threadId: "queue", attachments: [{ type: "image", name: "a.png", mimeType: "image/png", dataUrl: `data:image/png;base64,${PIXEL}` }] })).attachments[0].id } });
  const pending = await askUpload(talk);
  const phone = stage.sync.state.devices.find((one) => one.name === "iPhone");
  stage.sync.revoke(phone.fingerprint);
  assert.equal(await talk.closed, REVOKED_CLOSE);
  assert.equal(await upload(pending), 404);
  assert.equal(why(await app.call("POST", ROUTES.ticket)), "session_revoked");
  assert.equal(why(await app.renew()), "session_revoked");
  assert.equal((await fetch(`${stage.url}${relativeUrl}`)).status, 404);
  await until(() => readdirSync(stage.dir).length === 0, "the keys to go");
});

test("an app that leaves is put to rest, and comes back where it was", async () => {
  const { app, talk } = await talking({ idleMs: 40 });
  assert.equal(stage.door.open, 1);
  const { attachments } = await talk.call(CALLS.keepPictures, { threadId: "queue", attachments: [{ type: "image", name: "a.png", mimeType: "image/png", dataUrl: `data:image/png;base64,${PIXEL}` }] });
  await talk.call(CALLS.command, say("See this", { attachments }));
  const { relativeUrl } = await talk.call(CALLS.pictureLink, { resource: { _tag: "attachment", attachmentId: attachments[0].id } });
  talk.close();
  await until(() => stage.door.open === 0, "the rest");
  assert.equal((await fetch(`${stage.url}${relativeUrl}`)).status, 200, "the link died before its time");
  await until(() => stage.door.open === 0, "the rest after the picture");
  const again = await app.open();
  assert.equal((await again.call(CALLS.titles, { threadIds: ["queue"] })).queue, "The CRM queue");
  again.close();
});

test("a socket that went quiet is let go, and one that pings is not", async () => {
  const { app, talk } = await talking({ silenceMs: 300 });
  const quiet = await app.open();
  const beat = setInterval(() => talk.ping(), 50);
  assert.equal(await quiet.closed, 1006);
  assert.equal(talk.live.readyState, talk.live.OPEN);
  clearInterval(beat);
});

test("the pairing outlives a restart of the server", async () => {
  const { app } = await talking();
  const [id] = readdirSync(stage.dir);
  assert.equal(statSync(join(stage.dir, id, "session.json")).mode & 0o077, 0, "the session can be read by others");
  stage.restartDoor();
  const talk = await app.open();
  assert.equal((await talk.call(CALLS.titles, { threadIds: ["queue"] })).queue, "The CRM queue");
  talk.close();
});

test("what the server says follows the language of the person, then the phone's", async () => {
  const { talk } = await talking({ language: "pt-BR" });
  await assert.rejects(talk.call("terminal.open"), /O Hive ainda não faz isso pelo celular\./);
  await stage.close();
  stage = await openStage();
  const english = await (await stage.pairedApp()).open();
  await assert.rejects(english.call("terminal.open"), /The Hive does not do this from the phone yet\./);
  const portuguese = await (await stage.pairedApp({ language: "pt-BR,pt;q=0.9" })).open();
  await assert.rejects(portuguese.call("terminal.open"), /O Hive ainda não faz isso pelo celular\./);
  english.close();
  portuguese.close();
});

test("every phrase the app can show has its Portuguese, and no phrase is left over", () => {
  const code = ["host.mjs", "providers.mjs", "transcript.mjs"].map((one) => readFileSync(join(APP, one), "utf8")).join("\n");
  const used = new Set([...code.matchAll(/(?:phrase|refuse|say)\(\s*"((?:[^"\\]|\\.)+)"/g)].map((one) => one[1]));
  for (const [, first, second] of code.matchAll(/refuse\([^";]*\? "([^"]+)" : "([^"]+)"/g)) used.add(first).add(second);
  for (const [, one] of code.matchAll(/(?:NOT_HERE|PICTURE_LOST) = "([^"]+)"/g)) used.add(one);
  assert.deepEqual([...used].sort(), phrases().sort());
  assert.equal(phraseIn("pt-BR")("The chat called: {text}", { text: "{why}" }), "O chat chamou: {why}");
});

test("a proof is remembered for as long as it could be used again, and then forgotten", () => {
  let at = 0;
  const once = createOnce({ now: () => at, lastsMs: 100, ceiling: 2 });
  assert.equal(once.take("a"), true);
  assert.equal(once.take("a"), false);
  at = 50;
  assert.equal(once.take("b"), true);
  assert.equal(once.take("c"), false, "past the ceiling it refuses instead of forgetting one still in use");
  at = 101;
  assert.equal(once.take("c"), true);
  assert.equal(once.size, 2);
});

test("the whole server lets the app in beside its own routes", async () => {
  const home = mkdtempSync(join(tmpdir(), "hive-remote-app-server-"));
  const broker = createBroker({ home });
  await new Promise((done) => broker.http.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${broker.http.address().port}`;
  const identity = newIdentity("mac");
  const paired = await fetch(`${url}/api/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: broker.roster.open({ kind: "mac" }).code, key: identity.publicSsh, name: "mac" }) });
  assert.equal((await paired.json()).paired, true);
  const computer = await computerOn({ fetchImpl: fetch, host: `${url}/sync`, identity });
  try {
    await computer.openSeat();
    const app = appOn(url);
    assert.equal((await app.comeIn(await computer.code())).status, 200);
    const talk = await app.open();
    await until(async () => (await talk.call(CALLS.titles, { threadIds: ["queue"] })).queue === "The CRM queue", "the chat over the real door");
    assert.equal((await fetch(`${url}/api/me`)).status, 401);
    assert.equal((await fetch(`${url}/api/me`, { headers: { authorization: `DPoP ${app.token}` } })).status, 503);
    talk.close();
  } finally {
    await computer.stop();
    broker.http.closeAllConnections();
    await new Promise((done) => broker.http.close(done));
    broker.sync.close();
    rmSync(home, { recursive: true, force: true });
  }
});
