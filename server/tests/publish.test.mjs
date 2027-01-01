import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { publishPage, publishProposal, hiveDoor } from "../peer/peer.mjs";
import { PEER_TOOLS, peerCalls } from "../peer/peer-tools.mjs";
import { socketPathFor, canonicalLabel, shelfPageUrl, shelfDeepLink } from "../door.mjs";
import { socketPathFor as appSocketPathFor } from "../../app/lib/doorstep.mjs";

async function hive() {
  const base = await mkdtemp(join(tmpdir(), "hive-publish-"));
  await mkdir(join(base, "sessions"), { recursive: true });
  await writeFile(join(base, "sessions", "seat.json"), JSON.stringify({ session_id: "s1", cwd: "/w/hub" }));
  await writeFile(join(base, "page.html"), "<!doctype html><title>A Page</title>");
  return base;
}

const DRIVE_LINK = "https://drive.northwind.example.com/drive/i/item_page_01?tab=document&v=3";
const DOCUMENT_LINK = "https://drive.northwind.example.com/drive/i/doc_01";
const DOCUMENT_CHANGED = "Someone edited this document after your last publish (it is at version 5). Read it with drive_read, fold their changes in, and publish again passing documentVersion: 5.";

async function fakeApp(base, { refuse = "", refusal = "the Drive sign-in ended — connect the Drive again", shelf = false } = {}) {
  const seen = [];
  const app = createServer((req, res) => {
    let body = "";
    req.on("data", (piece) => { body += piece; });
    req.on("end", () => {
      seen.push({ path: req.url, body: body ? JSON.parse(body) : null });
      res.setHeader("content-type", "application/json");
      if (refuse && req.url === refuse) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: refusal }));
      }
      if (req.url === "/api/shelf" && shelf) return res.end(JSON.stringify({ repo: "https://github.com/northwind/pages", pages: [] }));
      if (req.url === "/api/shelf/publish" && shelf && seen.at(-1).body?.proposal) {
        return res.end(JSON.stringify({
          meta: { slug: "a-page", title: "A Page", label: "decided", tabs: { telas: { kind: "link", proposals: [
            { url: "https://screenbook.example.com/crm/?proposal=old", product: "crm", id: "old", screens: {}, at: 1 },
            { url: "https://desk.example.com/drive/i/prop_steps01", product: "drive", id: "prop_steps01", at: 2 }
          ] } } },
          proposal: { url: "https://desk.example.com/drive/i/prop_steps01", product: "drive", id: "prop_steps01", at: 2 },
          tab: "telas", pushed: true, held: "the page is already decided"
        }));
      }
      if (req.url === "/api/shelf/publish" && shelf) {
        return res.end(JSON.stringify({
          meta: { slug: "a-page", title: "A Page", label: "draft", tabs: { documento: { versions: [{ n: 3 }] } } },
          tab: "documento", pushed: false, kept: "k1"
        }));
      }
      if (req.url === "/api/shelf/publish" && /\.md$/.test(seen.at(-1).body?.path || "")) {
        const onContext = seen.at(-1).body.tab === "contexto";
        return res.end(JSON.stringify({ drive: {
          id: "item_page_01", title: seen.at(-1).body.title, tab: onContext ? "context" : "document", version: 2, status: "in-review", label: "in-review",
          moved: false, created: false, unchanged: false, url: onContext ? "https://drive.northwind.example.com/drive/i/item_page_01?tab=context" : DRIVE_LINK,
          ...(onContext ? {} : { document: { id: "doc_01", version: 5, link: DOCUMENT_LINK } })
        } }));
      }
      if (req.url === "/api/shelf/publish" && seen.at(-1).body?.proposal) {
        return res.end(JSON.stringify({ drive: {
          id: "item_page_01", title: "A Page", tab: "screens", version: 2, status: "decided", label: "decided",
          moved: false, created: false, unchanged: false, url: "https://drive.northwind.example.com/drive/i/item_page_01?tab=screens&v=2"
        } }));
      }
      if (req.url === "/api/shelf/publish") {
        return res.end(JSON.stringify({ drive: {
          id: "item_page_01", title: "A Page", tab: "document", version: 3, status: "draft", label: "draft",
          moved: true, created: true, unchanged: false, url: DRIVE_LINK
        }, kept: "k1" }));
      }
      res.end(JSON.stringify({ error: "unknown route" }));
    });
  });
  await new Promise((up) => app.listen({ path: hiveDoor(base) }, up));
  return { seen, close: () => new Promise((done) => app.close(done)) };
}

const envOf = (base) => ({ HIVE_SEAT: "seat", HIVE_STATE_DIR: base });

test("the door the driver knocks on is the one the app opens", () => {
  for (const home of ["/Users/x/.hive", "/workspace/hive", `/Users/${"y".repeat(120)}/.hive`]) {
    assert.equal(socketPathFor({ home }), appSocketPathFor({ home }));
  }
});

test("the labels of the shelf are english, and the portuguese ones are rewritten to them", () => {
  assert.equal(canonicalLabel("rascunho"), "draft");
  assert.equal(canonicalLabel("em-revisao-pos-feedback"), "in-review-pos-feedback");
  assert.equal(canonicalLabel("In-Review"), "in-review");
  assert.equal(canonicalLabel("entregue"), "delivered");
  assert.equal(canonicalLabel(""), "");
  assert.equal(canonicalLabel("qualquer-coisa"), "qualquer-coisa");
});

test("the link to announce opens the page in the hive", () => {
  assert.equal(shelfDeepLink("uma-pagina", "telas", 2), "hive://shelf/uma-pagina?tab=telas", "the link names the page — a version frozen in it turns a live document into a screenshot");
  assert.equal(shelfDeepLink("uma-pagina", "telas", 0), "");
});

test("the shelf link points at the version, and needs every piece", () => {
  assert.equal(
    shelfPageUrl("https://github.com/acme/artifacts", "uma-pagina", "documento", 3),
    "https://github.com/acme/artifacts/blob/HEAD/a/uma-pagina/documento.v3.html"
  );
  assert.equal(shelfPageUrl("", "uma-pagina", "documento", 3), "");
  assert.equal(shelfPageUrl("https://github.com/a/b", "uma-pagina", "documento", 0), "");
});

test("a draft goes up like any other page, under the label the Drive speaks", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishPage({ path: join(base, "page.html"), label: "rascunho", env: envOf(base) });
  assert.equal(done.title, "A Page");
  assert.equal(done.url, DRIVE_LINK);
  assert.deepEqual(app.seen.map((call) => call.path), ["/api/shelf/publish"], "the app keeps the page and publishes it in one call");
  assert.equal(app.seen[0].body.label, "draft");
});

test("publishing gives the tab, the version, the status and the link to announce", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishPage({ path: join(base, "page.html"), label: "em-revisao", tab: "documento", model: "claude-opus-5-5", env: envOf(base) });
  assert.deepEqual(done, {
    on: "drive", title: "A Page", label: "draft", status: "draft", tab: "document", version: 3,
    created: true, unchanged: false, moved: true, url: DRIVE_LINK
  });
  assert.equal(app.seen[0].body.label, "in-review");
  assert.equal(app.seen[0].body.tab, "documento");
  assert.equal(app.seen[0].body.model, "claude-opus-5-5");
});

test("the lens of a pr is published under its own tab", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  await publishPage({ path: join(base, "page.html"), label: "draft", tab: "lente", env: envOf(base) });
  assert.equal(app.seen[0].body.tab, "lente", "the app hears lente, not a guess off the filename");
});

test("a page the Drive refused says so instead of pretending it landed", async (t) => {
  const base = await hive();
  const app = await fakeApp(base, { refuse: "/api/shelf/publish" });
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishPage({ path: join(base, "page.html"), label: "delivered", env: envOf(base) });
  assert.match(done.error, /kept on this machine, but it did not go up/);
  assert.match(done.error, /connect the Drive again/);
});

test("without a hive answering on this machine, publishing says what is missing", async () => {
  const base = await hive();
  const done = await publishPage({ path: join(base, "page.html"), label: "in-review", env: envOf(base) });
  assert.match(done.error, /no hive answering/);
  await rm(base, { recursive: true, force: true });
});

test("only an html file is a page", async () => {
  const base = await hive();
  const done = await publishPage({ path: join(base, "page.txt"), label: "in-review", env: envOf(base) });
  assert.match(done.error, /html/);
  await rm(base, { recursive: true, force: true });
});

test("a session with no seat cannot publish", async () => {
  const base = await hive();
  const done = await publishPage({ path: join(base, "page.html"), label: "in-review", env: { HIVE_STATE_DIR: base } });
  assert.match(done.error, /seat/);
  await rm(base, { recursive: true, force: true });
});

test("a proposal goes to the screens tab of the page it belongs to", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishProposal({ proposal: "https://desk.example.com/drive/i/prop_steps01", page: "A Page", label: "em-revisao", env: envOf(base) });
  assert.deepEqual(app.seen.map((call) => call.path), ["/api/shelf/publish"], "nothing is kept on this machine: there is no file");
  assert.equal(app.seen[0].body.title, "A Page");
  assert.equal(app.seen[0].body.label, "in-review");
  assert.equal(app.seen[0].body.tab, "telas");
  assert.equal(done.tab, "screens");
  assert.equal(done.moved, false);
  assert.equal(done.proposal, "https://desk.example.com/drive/i/prop_steps01");
  assert.equal(done.url, "https://drive.northwind.example.com/drive/i/item_page_01?tab=screens&v=2");
});

test("a proposal needs the page it belongs to", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishProposal({ proposal: "https://desk.example.com/drive/i/prop_steps01", env: envOf(base) });
  assert.match(done.error, /which page/);
  assert.deepEqual(app.seen, []);
});

test("a hive with no company Drive puts the page on the shelf, with the hive link and the file in the repo, as before", async (t) => {
  const base = await hive();
  const app = await fakeApp(base, { shelf: true });
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishPage({ path: join(base, "page.html"), label: "rascunho", env: envOf(base) });
  assert.deepEqual(done, {
    on: "shelf", title: "A Page", label: "draft", slug: "a-page", tab: "documento", version: 3, pushed: false,
    url: "hive://shelf/a-page?tab=documento",
    source: "https://github.com/northwind/pages/blob/HEAD/a/a-page/documento.v3.html",
    held: ""
  });
  assert.deepEqual(app.seen.map((call) => call.path), ["/api/shelf/publish", "/api/shelf"]);
});

test("a hive with no company Drive puts a proposal on the shelf page's telas tab, as before", async (t) => {
  const base = await hive();
  const app = await fakeApp(base, { shelf: true });
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishProposal({ proposal: "https://desk.example.com/drive/i/prop_steps01", page: "A Page", label: "decided", env: envOf(base) });
  assert.equal(done.on, "shelf");
  assert.equal(done.slug, "a-page");
  assert.equal(done.proposals, 2);
  assert.deepEqual(done.proposal, { url: "https://desk.example.com/drive/i/prop_steps01", product: "drive", id: "prop_steps01", at: 2 });
  assert.equal("pinned" in done, false, "a link to the Drive pins no screens");
  assert.equal(done.pushed, true);
  assert.equal(done.held, "the page is already decided");
  assert.equal(done.url, "hive://shelf/a-page?tab=telas");
});

test("html publishing sends no title and no document version, whatever the Markdown arguments say", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  await publishPage({ path: join(base, "page.html"), page: "Ignored", documentVersion: 4, label: "draft", env: envOf(base) });
  assert.equal("title" in app.seen[0].body, false);
  assert.equal("documentVersion" in app.seen[0].body, false);
});

test("a Markdown file goes up with the title of its page, on the document tab unless it asks for contexto", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishPage({ path: join(base, "plan.md"), page: "  A Page ", label: "em-revisao", model: "claude-opus-5-5", documentVersion: 4, env: envOf(base) });
  assert.deepEqual(app.seen.map((call) => call.path), ["/api/shelf/publish"]);
  assert.deepEqual(app.seen[0].body, {
    name: "seat", where: app.seen[0].body.where, path: join(base, "plan.md"), title: "A Page", label: "in-review", tab: "", url: "",
    reopen: false, model: "claude-opus-5-5", at: app.seen[0].body.at, documentVersion: 4
  });
  assert.deepEqual(done, {
    on: "drive", title: "A Page", label: "in-review", status: "in-review", tab: "document", version: 2,
    created: false, unchanged: false, moved: false, url: DRIVE_LINK,
    document: { id: "doc_01", version: 5, link: DOCUMENT_LINK }
  });

  const notes = await publishPage({ path: join(base, "notes.md"), page: "A Page", tab: "contexto", env: envOf(base) });
  assert.equal(app.seen[1].body.tab, "contexto");
  assert.equal("documentVersion" in app.seen[1].body, false);
  assert.equal(notes.tab, "context");
  assert.equal("document" in notes, false);
});

test("a Markdown file needs the title of its page, and a document version that is a whole number", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const untitled = await publishPage({ path: join(base, "plan.md"), env: envOf(base) });
  assert.match(untitled.error, /which page is this Markdown for/);
  const blank = await publishPage({ path: join(base, "plan.md"), page: "   ", env: envOf(base) });
  assert.match(blank.error, /which page is this Markdown for/);
  for (const documentVersion of [2.5, -1, "five"]) {
    const wrong = await publishPage({ path: join(base, "plan.md"), page: "A Page", documentVersion, env: envOf(base) });
    assert.match(wrong.error, /document_version is the whole number/);
  }
  assert.deepEqual(app.seen, [], "nothing reaches the app for a request that is wrong on its face");
});

test("the Drive's refusal of a Markdown file reaches the seat as it came", async (t) => {
  const base = await hive();
  const app = await fakeApp(base, { refuse: "/api/shelf/publish", refusal: DOCUMENT_CHANGED });
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const done = await publishPage({ path: join(base, "plan.md"), page: "A Page", env: envOf(base) });
  assert.equal(done.error, DOCUMENT_CHANGED);
});

test("the publish tool takes a Markdown file with its page, passes document_version on, and announces the page link and the document link", async (t) => {
  const base = await hive();
  const app = await fakeApp(base);
  t.after(async () => { await app.close(); await rm(base, { recursive: true, force: true }); });
  const calls = peerCalls(envOf(base));
  const reply = await calls.publish({ path: join(base, "plan.md"), page: "A Page", tab: "documento", label: "in-review", document_version: 4 });
  assert.equal(reply.isError, undefined);
  assert.equal(app.seen[0].body.title, "A Page");
  assert.equal(app.seen[0].body.documentVersion, 4);
  const lines = reply.content.map((one) => one.text).join("\n").split("\n");
  assert.equal(lines[0], 'in the company Drive as "A Page" · document v2 · status in-review (did not move)');
  assert.equal(lines[1], `${DRIVE_LINK} — this is the link to announce: it opens the page in the Drive for anyone the folder is shared with`);
  assert.match(lines[2], new RegExp(`^${DOCUMENT_LINK} — the page's document \\(v5\\): people edit and comment on it in the Drive`));

  const notes = await calls.publish({ path: join(base, "notes.md"), page: "A Page", tab: "contexto" });
  const text = notes.content.map((one) => one.text).join("\n");
  assert.match(text, /context v2/);
  assert.match(text, /the hidden Context tab: notes to resume the work, not a link to announce/);
  assert.doesNotMatch(text, /link to announce: it opens/);

  const untitled = await calls.publish({ path: join(base, "plan.md") });
  assert.equal(untitled.isError, true);
  assert.match(untitled.content[0].text, /which page is this Markdown for/);

  const refused = await calls.publish({ path: join(base, "page.txt") });
  assert.equal(refused.isError, true);
});

test("the publish tool names Markdown, its two tabs, the document version and drive_read for a document that changed", () => {
  const tool = PEER_TOOLS.find((one) => one.name === "publish");
  assert.equal(tool.inputSchema.properties.document_version.type, "integer");
  for (const word of ["Markdown", "documento", "contexto", "native document", "drive_read", "document_version"]) {
    assert.ok(tool.description.includes(word), `the description names ${word}`);
  }
  assert.match(tool.inputSchema.properties.page.description, /\.md/);
  assert.match(tool.inputSchema.properties.tab.description, /contexto/);
});
