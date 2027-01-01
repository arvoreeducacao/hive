import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import * as fs from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanDrive } from "../lib/config.mjs";
import {
  DRIVE_HTML_INLINE_MAX,
  DRIVE_MARKDOWN_MAX,
  DriveRefused,
  DriveSignedOut,
  callDriveTool,
  connectDrive,
  driveAddressOfShelfPage,
  driveAuthorizeUrl,
  driveEndpoints,
  driveGrantStore,
  driveItemTitle,
  driveOriginOf,
  drivePublishArgs,
  freshDriveToken,
  markdownTabOf,
  pkcePair,
  explainDriveRefusal,
  publishToDrive,
} from "../lib/drive.mjs";

const ORIGIN = "https://drive.northwind.example.com";
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

const home = () => mkdtempSync(join(tmpdir(), "hive-drive-"));

function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function toolReply(value, isError = false) {
  return reply(200, { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: isError ? value : JSON.stringify(value) }], isError } });
}

test("only an https origin, or a loopback one, is a Drive address", () => {
  assert.equal(driveOriginOf("https://drive.northwind.example.com/"), ORIGIN);
  assert.equal(driveOriginOf("http://127.0.0.1:4310"), "http://127.0.0.1:4310");
  assert.equal(driveOriginOf("http://drive.northwind.example.com"), "");
  assert.equal(driveOriginOf("https://drive.northwind.example.com/gateway"), "");
  assert.equal(driveOriginOf("not a url"), "");
});

test("the sign-in asks for read, write and refresh, with PKCE and the MCP as the resource", () => {
  const { verifier, challenge } = pkcePair();
  assert.ok(verifier.length >= 43);
  const url = new URL(driveAuthorizeUrl({ origin: ORIGIN, clientId: "client_1", redirectUri: "http://127.0.0.1:5555/callback", challenge, state: "s1" }));
  assert.equal(url.origin + url.pathname, driveEndpoints(ORIGIN).authorize);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), challenge);
  assert.equal(url.searchParams.get("scope"), "drive:read drive:write offline_access");
  assert.equal(url.searchParams.get("resource"), `${ORIGIN}/gateway/drive/mcp`);
  assert.equal(url.searchParams.get("state"), "s1");
});

test("the grant is kept only for this user, renewed before it runs out, and forgotten when the Drive ends it", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  await assert.rejects(freshDriveToken(store, { origin: ORIGIN, now: NOW }), DriveSignedOut);
  store.write({ client_id: "client_1", access_token: "old", refresh_token: "r1", expires_at: NOW + 30_000 });
  assert.equal((fs.statSync(join(root, "drive", "grant.json")).mode & 0o777).toString(8), "600");
  const asked = [];
  const ask = async (url, init) => {
    asked.push({ url, body: String(init.body) });
    return reply(200, { access_token: "new", refresh_token: "r2", expires_in: 900 });
  };
  assert.equal(await freshDriveToken(store, { origin: ORIGIN, ask, now: NOW }), "new");
  assert.match(asked[0].body, /grant_type=refresh_token/);
  assert.match(asked[0].body, /refresh_token=r1/);
  assert.equal(store.read().refresh_token, "r2");
  assert.equal(await freshDriveToken(store, { origin: ORIGIN, ask, now: NOW }), "new");
  assert.equal(asked.length, 1);
  store.write({ ...store.read(), expires_at: NOW });
  await assert.rejects(freshDriveToken(store, { origin: ORIGIN, ask: async () => reply(400, { error: "invalid_grant" }), now: NOW }), DriveSignedOut);
  assert.equal(store.read(), null);
});

test("a tool answer that is an error becomes a refusal with the Drive's words", async () => {
  const ask = async (url, init) => {
    assert.equal(url, `${ORIGIN}/gateway/drive/mcp`);
    assert.equal(init.headers.Authorization, "Bearer tok");
    assert.equal(JSON.parse(init.body).method, "tools/call");
    return toolReply("You cannot do this on that item.", true);
  };
  await assert.rejects(callDriveTool({ origin: ORIGIN, token: "tok", name: "drive_publish_page", args: {}, ask }), (wrong) => wrong instanceof DriveRefused && wrong.message === "You cannot do this on that item.");
  await assert.rejects(callDriveTool({ origin: ORIGIN, token: "tok", name: "x", args: {}, ask: async () => reply(401, {}) }), DriveSignedOut);
});

test("the shelf's tabs and labels become the Drive's", () => {
  assert.deepEqual(drivePublishArgs({ title: "Rollout", folderId: "folder_team01", tab: "plano", html: "<p>x</p>", label: "decided-option-b", reopen: false, model: "claude-opus-5-5" }).args, {
    title: "Rollout",
    tab: "plan",
    folderId: "folder_team01",
    html: "<p>x</p>",
    label: "decided-option-b",
    model: "claude-opus-5-5",
  });
  assert.deepEqual(drivePublishArgs({ title: "Rollout", tab: "telas", link: { url: "https://screens.example.com/p/1", title: "Screens" } }).args, {
    title: "Rollout",
    tab: "screens",
    link: { url: "https://screens.example.com/p/1", title: "Screens" },
  });
  assert.equal(drivePublishArgs({ title: "Rollout", tab: "lente", html: "<p>x</p>" }).args.tab, "lens");
  assert.match(drivePublishArgs({ title: "Rollout", tab: "prints", html: "<p>x</p>" }).error, /no tab/);
  const big = drivePublishArgs({ title: "Rollout", tab: "documento", html: "x".repeat(DRIVE_HTML_INLINE_MAX + 1) });
  assert.equal(big.args.html, undefined);
  assert.equal(big.upload.bytes.byteLength, DRIVE_HTML_INLINE_MAX + 1);
  assert.match(big.upload.sha256, /^[a-f0-9]{64}$/);
});

test("a Markdown page goes inline on the document tab or on the hidden context tab, and nowhere else", () => {
  assert.deepEqual(drivePublishArgs({ title: "Rollout", folderId: "folder_team01", tab: "documento", markdown: "# Rollout", label: "in-review", model: "claude-opus-5-5", documentVersion: 4 }).args, {
    title: "Rollout",
    tab: "document",
    folderId: "folder_team01",
    markdown: "# Rollout",
    documentVersion: 4,
    label: "in-review",
    model: "claude-opus-5-5",
  });
  assert.deepEqual(drivePublishArgs({ title: "Rollout", tab: "contexto", markdown: "notes", documentVersion: 4 }).args, { title: "Rollout", tab: "context", markdown: "notes" }, "the context tab has no document to be out of date with");
  assert.equal("documentVersion" in drivePublishArgs({ title: "Rollout", tab: "documento", markdown: "# Rollout" }).args, false);
  for (const tab of ["plano", "lente", "telas", "prints"]) {
    assert.match(drivePublishArgs({ title: "Rollout", tab, markdown: "x" }).error, /documento or contexto tab, not on/);
  }
  assert.match(markdownTabOf("plano").error, /documento or contexto/);
  assert.deepEqual(markdownTabOf(""), { tab: "documento", driveTab: "document" });
  assert.deepEqual(markdownTabOf(" Contexto "), { tab: "contexto", driveTab: "context" });
});

test("Markdown over what the Drive takes inline is refused before anything is sent", () => {
  const edge = drivePublishArgs({ title: "Rollout", tab: "contexto", markdown: "x".repeat(DRIVE_MARKDOWN_MAX) });
  assert.equal(edge.args.markdown.length, DRIVE_MARKDOWN_MAX);
  assert.equal(edge.upload, undefined, "Markdown never goes up as a file");
  const over = drivePublishArgs({ title: "Rollout", tab: "documento", markdown: "x".repeat(DRIVE_MARKDOWN_MAX + 1) });
  assert.match(over.error, /200,001 characters and the Drive takes up to 200,000/);
  assert.equal(over.args, undefined);
});

test("html publishing ignores the Markdown arguments and keeps its own shape", () => {
  assert.deepEqual(drivePublishArgs({ title: "Rollout", tab: "documento", html: "<p>x</p>", documentVersion: 4 }).args, { title: "Rollout", tab: "document", html: "<p>x</p>" });
  assert.match(drivePublishArgs({ title: "Rollout", tab: "contexto", html: "<p>x</p>" }).error, /no tab for "contexto"/);
});

test("a Markdown document publish sends the markdown on the document tab and hands back the document's link", async () => {
  const store = driveGrantStore(home(), { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const sent = [];
  const ask = async (url, init) => {
    sent.push(JSON.parse(init.body).params);
    return toolReply({
      id: "item_page_01",
      title: "Rollout",
      tab: "document",
      tabVersion: 2,
      status: "in-review",
      statusLabel: "in-review",
      statusMoved: true,
      created: false,
      unchanged: false,
      tabLink: `${ORIGIN}/drive/i/item_page_01?tab=document`,
      document: { id: "doc_01", version: 5, link: `${ORIGIN}/drive/i/doc_01` },
    });
  };
  const done = await publishToDrive({
    origin: ORIGIN,
    folderId: "folder_team01",
    store,
    ask,
    now: () => NOW,
    page: { title: "Rollout", tab: "documento", markdown: "# Rollout\n\nthe plan", label: "in-review", documentVersion: 4, model: "claude-opus-5-5" },
  });
  assert.deepEqual(sent, [{
    name: "drive_publish_page",
    arguments: { title: "Rollout", tab: "document", folderId: "folder_team01", markdown: "# Rollout\n\nthe plan", documentVersion: 4, label: "in-review", model: "claude-opus-5-5" },
  }]);
  assert.deepEqual(done.drive.document, { id: "doc_01", version: 5, link: `${ORIGIN}/drive/i/doc_01` });
  assert.equal(done.drive.version, 2);
  assert.equal(done.drive.url, `${ORIGIN}/drive/i/item_page_01?tab=document`);
});

test("a Markdown publish on the context tab sends no document version, and an html answer carries no document", async () => {
  const store = driveGrantStore(home(), { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const sent = [];
  const ask = async (url, init) => {
    sent.push(JSON.parse(init.body).params.arguments);
    return toolReply({ id: "item_page_01", title: "Rollout", tab: sent.at(-1).tab, tabVersion: 1, status: "draft", statusLabel: "draft", statusMoved: false, created: false, unchanged: false, tabLink: `${ORIGIN}/drive/i/item_page_01?tab=${sent.at(-1).tab}` });
  };
  const context = await publishToDrive({ origin: ORIGIN, store, ask, now: () => NOW, page: { title: "Rollout", tab: "contexto", markdown: "notes", documentVersion: 4 } });
  assert.deepEqual(sent[0], { title: "Rollout", tab: "context", markdown: "notes" });
  assert.equal(context.drive.tab, "context");
  assert.equal("document" in context.drive, false);
  const html = await publishToDrive({ origin: ORIGIN, store, ask, now: () => NOW, page: { title: "Rollout", tab: "documento", html: "<p>x</p>" } });
  assert.deepEqual(sent[1], { title: "Rollout", tab: "document", html: "<p>x</p>" });
  assert.equal("document" in html.drive, false);
});

test("when the document changed in the Drive, the Drive's own words reach the caller untouched, and nothing is sent for a refused tab or size", async () => {
  const store = driveGrantStore(home(), { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const changed = 'Someone edited this document after your last publish (it is at version 5). Read it with drive_read, fold their changes in, and publish again passing documentVersion: 5.';
  let calls = 0;
  const done = await publishToDrive({
    origin: ORIGIN,
    folderId: "folder_team01",
    store,
    ask: async () => {
      calls += 1;
      return toolReply(changed, true);
    },
    now: () => NOW,
    page: { title: "Rollout", tab: "documento", markdown: "# Rollout" },
  });
  assert.equal(done.error, changed);
  assert.equal(calls, 1);
  const wrongTab = await publishToDrive({ origin: ORIGIN, store, ask: async () => { calls += 1; return toolReply({}); }, now: () => NOW, page: { title: "Rollout", tab: "plano", markdown: "x" } });
  const tooBig = await publishToDrive({ origin: ORIGIN, store, ask: async () => { calls += 1; return toolReply({}); }, now: () => NOW, page: { title: "Rollout", tab: "documento", markdown: "x".repeat(DRIVE_MARKDOWN_MAX + 1) } });
  assert.match(wrongTab.error, /documento or contexto/);
  assert.match(tooBig.error, /200,001 characters and the Drive takes up to 200,000/);
  assert.equal(calls, 1, "a refusal made here never reaches the Drive");
});

test("publishing with no sign-in connects first, then publishes and gives the link to announce", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  let connected = 0;
  const connect = async () => {
    connected += 1;
    store.write({ client_id: "client_1", access_token: "fresh", refresh_token: "r1", expires_at: NOW + 900_000 });
  };
  const ask = async (url, init) => {
    const call = JSON.parse(init.body);
    assert.equal(call.params.name, "drive_publish_page");
    assert.deepEqual(call.params.arguments, { title: "Rollout", tab: "document", folderId: "folder_team01", html: "<h1>Rollout</h1>", label: "in-review" });
    return toolReply({
      id: "item_page_01",
      title: "Rollout",
      tab: "document",
      tabVersion: 3,
      status: "in-review",
      statusLabel: "in-review",
      statusMoved: true,
      created: false,
      unchanged: false,
      tabLink: `${ORIGIN}/drive/i/item_page_01?tab=document&v=3`,
    });
  };
  const done = await publishToDrive({
    origin: ORIGIN,
    folderId: "folder_team01",
    store,
    connect,
    ask,
    now: () => NOW,
    page: { title: "Rollout", tab: "documento", html: "<h1>Rollout</h1>", label: "in-review" },
  });
  assert.equal(connected, 1);
  assert.deepEqual(done.drive, {
    id: "item_page_01",
    title: "Rollout",
    tab: "document",
    version: 3,
    status: "in-review",
    label: "in-review",
    moved: true,
    created: false,
    unchanged: false,
    url: `${ORIGIN}/drive/i/item_page_01?tab=document&v=3`,
  });
});

test("the title of a proposal is read from the Drive with the publish's own sign-in, and a read that fails gives no title", async () => {
  const store = driveGrantStore(home(), { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "held", refresh_token: "r1", expires_at: NOW + 900_000 });
  const asked = [];
  const ask = async (url, init) => {
    asked.push({ url, token: init.headers.Authorization, call: JSON.parse(init.body).params });
    return toolReply({ item: { id: "prop_steps01", kind: "screens", title: "  Steps of an activity  " }, text: "", offset: 0, total: 0, nextOffset: null });
  };
  assert.equal(await driveItemTitle({ origin: ORIGIN, store, ask, now: () => NOW, itemId: "prop_steps01" }), "Steps of an activity");
  assert.deepEqual(asked, [{ url: `${ORIGIN}/gateway/drive/mcp`, token: "Bearer held", call: { name: "drive_read", arguments: { itemId: "prop_steps01" } } }]);
  assert.equal(await driveItemTitle({ origin: ORIGIN, store, ask: async () => toolReply("Not found, or you cannot open it.", true), now: () => NOW, itemId: "prop_gone01" }), "");
  assert.equal(await driveItemTitle({ origin: ORIGIN, store: driveGrantStore(home(), { fs, now: () => NOW }), ask, now: () => NOW, itemId: "prop_steps01" }), "", "with no sign-in and nobody to connect, there is no title");
});

test("the browser sign-in comes back to a port on loopback that closes when it is done", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  let redirect = "";
  const ask = async (url, init) => {
    if (url.endsWith("/oauth/register")) {
      redirect = JSON.parse(init.body).redirect_uris[0];
      return reply(201, { client_id: "client_9" });
    }
    if (url.endsWith("/oauth/token")) {
      const body = new URLSearchParams(String(init.body));
      assert.equal(body.get("code"), "the-code");
      assert.equal(body.get("redirect_uri"), redirect);
      assert.ok(body.get("code_verifier"));
      return reply(200, { access_token: "a1", refresh_token: "r1", expires_in: 900 });
    }
    throw new Error(`unexpected ${url}`);
  };
  const openUrl = async (url) => {
    const asked = new URL(url);
    assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    const back = await fetch(`${redirect}?code=the-code&state=${asked.searchParams.get("state")}`);
    assert.match(await back.text(), /connected to the Drive/);
  };
  const done = await connectDrive({ origin: ORIGIN, store, createServer, openUrl, ask, now: () => NOW });
  assert.equal(done.connected, true);
  assert.equal(store.read().access_token, "a1");
  await assert.rejects(fetch(redirect), Error);
});

test("a sign-in that comes back for another request is refused", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  const ask = async (url) => (url.endsWith("/oauth/register") ? reply(201, { client_id: "client_9" }) : reply(500, {}));
  const openUrl = async (url) => {
    const redirect = new URL(url).searchParams.get("redirect_uri");
    await fetch(`${redirect}?code=the-code&state=someone-else`);
  };
  await assert.rejects(connectDrive({ origin: ORIGIN, store, createServer, openUrl, ask, now: () => NOW }), DriveRefused);
  assert.equal(store.read(), null);
});

test("a page too large to send inline goes up as a file first, then publishes by its digest", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const html = `<h1>Big</h1>${"x".repeat(DRIVE_HTML_INLINE_MAX)}`;
  const calls = [];
  const ask = async (url, init) => {
    calls.push(url);
    if (url.startsWith(`${ORIGIN}/gateway/drive/blobs?sha256=`)) {
      assert.equal(init.method, "PUT");
      assert.equal(init.headers.Authorization, "Bearer tok");
      assert.equal(init.body.byteLength, Buffer.byteLength(html));
      return reply(201, { sha256: url.split("=")[1], size: init.body.byteLength });
    }
    const call = JSON.parse(init.body);
    assert.equal(call.params.arguments.html, undefined);
    assert.equal(call.params.arguments.blob.size, Buffer.byteLength(html));
    assert.equal(call.params.arguments.blob.mediaType, "text/html;charset=utf-8");
    assert.equal(call.params.arguments.label, "in-review-big");
    assert.equal(call.params.arguments.model, "Opus");
    return toolReply({ id: "item_page_02", title: "Big", tab: "document", tabVersion: 1, status: "draft", statusLabel: "draft", statusMoved: true, created: true, unchanged: false, tabLink: `${ORIGIN}/drive/i/item_page_02?tab=document` });
  };
  const done = await publishToDrive({ origin: ORIGIN, folderId: "", store, ask, now: () => NOW, page: { title: "Big", tab: "documento", html, label: "in-review-big", model: "Opus" } });
  assert.equal(done.drive.id, "item_page_02");
  assert.equal(calls.length, 2);
});

test("a refused page file says why: a sign-in that may not save, or the company's rule", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const html = `<h1>Big</h1>${"x".repeat(DRIVE_HTML_INLINE_MAX)}`;
  const page = { title: "Big", tab: "documento", html };
  const scope = await publishToDrive({ origin: ORIGIN, folderId: "", store, ask: async () => reply(403, { error: "insufficient_scope" }), now: () => NOW, page });
  assert.match(scope.error, /connect the Drive again/);
  const rule = await publishToDrive({
    origin: ORIGIN,
    folderId: "",
    store,
    ask: async () => reply(403, { error: "access_denied", error_description: "The company does not let other AI tools save to the Drive." }),
    now: () => NOW,
    page,
  });
  assert.equal(rule.error, "The company does not let other AI tools save to the Drive.");
});

test("a publish the company asks to approve opens the approval page and goes through once the person allows it", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const opened = [];
  let calls = 0;
  const link = `${ORIGIN}/gateway/drive/approvals/pdw_abc`;
  const waiting = `The company asks the person to approve this save. Give them this link to approve it: ${link} . Once they allow it, call this tool again with exactly the same arguments and approvalId "pdw_abc".`;
  const ask = async (url, init) => {
    calls += 1;
    const sent = JSON.parse(init.body).params.arguments;
    if (calls === 1) {
      assert.equal(sent.approvalId, undefined);
      return toolReply(waiting, true);
    }
    assert.equal(sent.approvalId, "pdw_abc");
    if (calls === 2) return toolReply(waiting, true);
    return toolReply({ id: "item_page_03", title: "Rollout", tab: "plan", tabVersion: 1, status: "draft", statusLabel: "draft", statusMoved: true, created: true, unchanged: false, tabLink: `${ORIGIN}/drive/i/item_page_03?tab=plan` });
  };
  const done = await publishToDrive({
    origin: ORIGIN,
    store,
    ask,
    now: () => NOW,
    sleep: async () => {},
    openUrl: async (url) => opened.push(url),
    page: { title: "Rollout", tab: "plano", html: "<p>plan</p>" },
  });
  assert.deepEqual(opened, [link]);
  assert.equal(calls, 3);
  assert.equal(done.drive.id, "item_page_03");
});

test("when the browser cannot open, the sign-in and the approval say so at once instead of waiting", async () => {
  const signIn = driveGrantStore(home(), { fs, now: () => NOW });
  const register = async (url) => (url.endsWith("/oauth/register") ? reply(201, { client_id: "client_9" }) : reply(500, {}));
  await assert.rejects(
    connectDrive({ origin: ORIGIN, store: signIn, createServer, openUrl: async () => ({ ok: false }), ask: register, now: () => NOW }),
    (wrong) => wrong instanceof DriveSignedOut && /could not open the browser to sign in/.test(wrong.message),
  );
  const store = driveGrantStore(home(), { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const link = `${ORIGIN}/gateway/drive/approvals/pdw_def`;
  let calls = 0;
  const done = await publishToDrive({
    origin: ORIGIN,
    store,
    ask: async () => {
      calls += 1;
      return toolReply(`Give them this link to approve it: ${link} . Then call again with approvalId "pdw_def".`, true);
    },
    now: () => NOW,
    sleep: async () => {},
    openUrl: async () => ({ ok: false }),
    page: { title: "Rollout", tab: "plano", html: "<p>plan</p>" },
  });
  assert.equal(calls, 1);
  assert.match(done.error, new RegExp(`open ${link}, allow it`));
});

test("a publish the person did not allow says so", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  let calls = 0;
  const ask = async () => {
    calls += 1;
    return calls === 1
      ? toolReply(`approve it: ${ORIGIN}/gateway/drive/approvals/pdw_x . call again with approvalId "pdw_x".`, true)
      : toolReply("The person did not allow this save.", true);
  };
  const done = await publishToDrive({ origin: ORIGIN, store, ask, now: () => NOW, sleep: async () => {}, openUrl: async () => {}, page: { title: "Rollout", tab: "plano", html: "<p>plan</p>" } });
  assert.equal(done.error, "The person did not allow this save.");
});

test("someone outside the pages folder is told how to get in, instead of a bare refusal", async () => {
  const root = home();
  const store = driveGrantStore(root, { fs, now: () => NOW });
  store.write({ client_id: "client_1", access_token: "tok", refresh_token: "r1", expires_at: NOW + 900_000 });
  const done = await publishToDrive({
    origin: ORIGIN,
    folderId: "folder_team01",
    store,
    ask: async () => toolReply("Not found, or you cannot open it.", true),
    now: () => NOW,
    page: { title: "Rollout", tab: "documento", html: "<p>x</p>" },
  });
  assert.match(done.error, /cannot open the team's pages folder/);
  assert.match(done.error, new RegExp(`Sign in once at ${ORIGIN}`));
  assert.match(done.error, /Ask the team to add you/);
  assert.match(
    explainDriveRefusal("Not found, or you cannot open it.", { origin: ORIGIN, folderId: "folder_team01", help: "Ask in the team channel to join the editors group." }),
    /Ask in the team channel to join the editors group\. Then publish again\.$/,
  );
  assert.match(explainDriveRefusal("You cannot do this on that item.", { origin: ORIGIN, folderId: "folder_team01" }), /not add to it/);
  assert.equal(explainDriveRefusal("Not found, or you cannot open it.", { origin: ORIGIN, folderId: "" }), "Not found, or you cannot open it.");
});

test("the drive setting takes an address alone or with the folder and the access help", () => {
  const problems = [];
  assert.deepEqual(cleanDrive("https://drive.northwind.example.com/", "config", problems), { url: "https://drive.northwind.example.com", folder: "", help: "" });
  assert.deepEqual(
    cleanDrive({ url: "https://drive.northwind.example.com", folder: "folder_team01", help: "Ask in\nthe team channel." }, "config", problems),
    { url: "https://drive.northwind.example.com", folder: "folder_team01", help: "Ask in the team channel." },
  );
  assert.equal(cleanDrive({ url: "https://drive.northwind.example.com", help: "x".repeat(400) }, "config", problems).help.length, 300);
  assert.deepEqual(problems, []);
  assert.equal(cleanDrive(undefined, "config", problems), null);
  assert.equal(cleanDrive({ url: "http://drive.northwind.example.com" }, "config", problems), null);
  assert.deepEqual(cleanDrive({ url: "https://drive.northwind.example.com", folder: "../x" }, "config", problems), { url: "https://drive.northwind.example.com", folder: "", help: "" });
  assert.equal(problems.length, 2);
});

test("a page of the hidden shelf has one address on the Drive, on the same tab", () => {
  assert.equal(driveAddressOfShelfPage(`${ORIGIN}/`, "chat-orquestrador", "plano"), `${ORIGIN}/drive/a/shelf:chat-orquestrador?tab=plan`);
  assert.equal(driveAddressOfShelfPage(ORIGIN, "chat-orquestrador", "prints"), `${ORIGIN}/drive/a/shelf:chat-orquestrador`, "a tab the Drive does not have opens the page itself");
  assert.equal(driveAddressOfShelfPage(ORIGIN, "", "plano"), "");
  assert.equal(driveAddressOfShelfPage("", "chat-orquestrador", "plano"), "");
});
