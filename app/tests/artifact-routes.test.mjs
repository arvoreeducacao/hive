import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { registerArtifactRoutes, withShelfFiles } from "../routes/artifacts.mjs";

function artifactHarness({ driveSetting } = {}) {
  const routes = new Map();
  const calls = { kept: [], shelved: [], mirrored: [], markdown: [], proposals: [], proposalThumbs: [], files: [], shelfPages: [], pulls: 0, prints: [], shelfFiles: [], thumbs: [], thumbReads: [] };
  let printKept = { slug: "one", print: { n: 1 }, link: "hive://shelf/one?tab=prints#p1" };
  let shelfFile = { type: "image/jpeg", data: Buffer.from("jpg") };
  const indexes = new Map();
  let kept = { key: "kept-key" };
  let mirrored = { pushed: true };
  let markdownPublished = { drive: { id: "item_page_01", tab: "document", version: 2, document: { id: "doc_01", version: 5, link: "https://drive.example.com/drive/i/doc_01" } } };
  let pages = [{ key: "one" }];
  let shelfPage = { html: Buffer.from("<title>Shelf</title>") };
  let repo = "https://github.com/acme/artifacts";
  let pull = { ok: true };
  let shelfPages = [{ slug: "one" }];
  let file = Buffer.from("<title>Kept</title>");
  let fileError = null;
  let dev = "rita";

  registerArtifactRoutes((method, path, handler) => routes.set(path, { method, handler }), {
    bodyOf: async (req) => req.body || {},
    isSeatName: (name) => name === "seat",
    ...(driveSetting ? { driveSetting } : {}),
    keepArtifact: async (asked) => { calls.kept.push(asked); return kept; },
    shelveKeptWithoutDrive: async (asked) => { calls.shelved.push(asked); return {}; },
    askedTab: (tab) => tab === "wrong" ? { tab: "", error: "bad tab" } : { tab: tab || "" },
    publishPage: async (asked) => { calls.mirrored.push(asked); return mirrored; },
    publishProposal: async (asked) => { calls.proposals.push(asked); return { drive: { id: "item_page_01", tab: "screens", version: 1 } }; },
    publishMarkdown: async (asked) => { calls.markdown.push(asked); return markdownPublished; },
    labelError: (label) => (String(label || "").startsWith("pronto") ? "not a state the shelf knows" : ""),
    TELAS_TAKE_PROPOSALS: "the telas tab keeps Screens proposals from the Drive",
    readProposalThumb: (slug) => { calls.proposalThumbs.push(slug); return { data: Buffer.from("proposal-webp") }; },
    artifactIndex: (key) => indexes.get(key) || null,
    artifactKey: (name, path) => `${name}:${path}`,
    keptArtifacts: () => pages,
    ARTIFACT_HOME: "/hive/artifacts",
    readFileSync: (path) => { calls.files.push(path); if (fileError) throw fileError; return file; },
    join,
    canonicalLabel: (label) => label === "rascunho" ? "draft" : String(label || "").toLowerCase(),
    SHELF_SLUG: /^[a-z0-9][a-z0-9-]{0,59}$/,
    TABS: ["documento", "telas", "plano", "lente"],
    readShelfPage: (...args) => { calls.shelfPages.push(args); return shelfPage; },
    SHELF_HOME: "/hive/shelf",
    shelfRepoUrl: async () => repo,
    shelfPull: async () => { calls.pulls += 1; return pull; },
    shelfIndex: () => ({ pages: shelfPages }),
    getDev: () => dev,
    keepPrintToShelf: async (asked) => { calls.prints.push(asked); return printKept; },
    readShelfFile: (slug, name) => { calls.shelfFiles.push([slug, name]); return shelfFile; },
    keepThumbOnShelf: async (asked) => { calls.thumbs.push(asked); return asked.data ? { ok: true } : { error: "no picture came back for that page" }; },
    readShelfThumb: (slug, tab, v) => { calls.thumbReads.push([slug, tab, v]); return v === 3 ? { data: Buffer.from("webp"), type: "image/webp" } : v === 2 ? { data: Buffer.from("png"), type: "image/png" } : { error: "that version has no thumbnail yet" }; },
    now: () => 77
  });

  const call = async (path, { body = {}, query = "" } = {}) => {
    const answers = [];
    const writes = [];
    const ended = [];
    const json = (value, status = 200) => answers.push({ value, status });
    const res = {
      writeHead: (status, headers) => writes.push({ status, headers }),
      end: (value) => ended.push(value)
    };
    await routes.get(path).handler({ body }, res, new URL(`http://hive${path}${query}`), json);
    return { answers, writes, ended };
  };

  return {
    routes,
    calls,
    indexes,
    call,
    setKept: (value) => { kept = value; },
    setMirrored: (value) => { mirrored = value; },
    setMarkdownPublished: (value) => { markdownPublished = value; },
    setPages: (value) => { pages = value; },
    setShelfPage: (value) => { shelfPage = value; },
    setRepo: (value) => { repo = value; },
    setPull: (value) => { pull = value; },
    setShelfPages: (value) => { shelfPages = value; },
    setDev: (value) => { dev = value; },
    setFile: (value) => { file = value; fileError = null; },
    setFileError: (value) => { fileError = value; }
  };
}

test("the artifact room registers every artifact and shelf path with the original methods", () => {
  const { routes } = artifactHarness();
  assert.deepEqual([...routes].map(([path, route]) => [path, route.method]), [
    ["/api/artifact/keep", "POST"],
    ["/api/artifact/index", null],
    ["/api/drive/where", null],
    ["/api/artifacts", null],
    ["/api/artifact/page", null],
    ["/api/shelf/publish", "POST"],
    ["/api/shelf/page", null],
    ["/api/shelf/file", null],
    ["/api/shelf/thumb", null],
    ["/api/shelf/thumb/taken", "POST"],
    ["/api/shelf/keep-print", "POST"],
    ["/api/shelf/comments", null],
    ["/api/shelf/comment", "POST"],
    ["/api/shelf/here", "POST"],
    ["/api/shelf/watching", null],
    ["/api/shelf/comment/settle", "POST"],
    ["/api/shelf", null]
  ]);
});

test("keep validates the seat and normalizes its input, hands a kept page to the shelf hook, and publishes nothing", async () => {
  const hive = artifactHarness();
  const refused = await hive.call("/api/artifact/keep", { body: { name: "other" } });
  assert.deepEqual(refused.answers, [{ value: { error: "unknown session" }, status: 400 }]);
  assert.deepEqual(hive.calls.kept, []);

  const kept = await hive.call("/api/artifact/keep", {
    body: { name: "seat", where: "cloud", path: "/tmp/page.html", label: "draft", url: "https://page", tab: "plano" }
  });
  const expected = { session: "seat", where: "cloud", path: "/tmp/page.html", label: "draft", url: "https://page", at: 77, tab: "plano" };
  assert.deepEqual(hive.calls.kept, [expected]);
  assert.deepEqual(hive.calls.mirrored, [], "keeping a page publishes nothing to the Drive");
  assert.deepEqual(hive.calls.shelved, [expected], "the hook puts it on the shelf only for a hive with no Drive");
  assert.deepEqual(kept.answers, [{ value: { key: "kept-key" }, status: 200 }]);

  await hive.call("/api/artifact/keep", { body: { name: "seat", path: "/tmp/page.html", shelve: false } });
  assert.equal(hive.calls.shelved.length, 1, "a page the seat already shelved is not shelved again");
  await hive.call("/api/artifact/keep", { body: { name: "seat", path: "/tmp/page.html", tab: "wrong" } });
  assert.equal(hive.calls.shelved.length, 1, "a tab nobody knows never reaches the shelf");

  hive.setKept({ error: "gone" });
  const failed = await hive.call("/api/artifact/keep", { body: { name: "seat", path: "/tmp/gone.html" } });
  assert.deepEqual(failed.answers, [{ value: { error: "gone" }, status: 404 }]);
  assert.equal(hive.calls.mirrored.length, 0);
  assert.equal(hive.calls.shelved.length, 1, "a page that was not kept is not shelved");
});

test("artifact index, list and page retain their guards, version choice and byte response", async () => {
  const hive = artifactHarness();
  const missingIndex = await hive.call("/api/artifact/index", { query: "?name=seat&path=%2Ftmp%2Fnone.html" });
  assert.deepEqual(missingIndex.answers, [{ value: { versions: [] }, status: 200 }]);
  const listed = await hive.call("/api/artifacts");
  assert.deepEqual(listed.answers, [{ value: { pages: [{ key: "one" }] }, status: 200 }]);

  const bad = await hive.call("/api/artifact/page", { query: "?key=..%2Foutside" });
  assert.deepEqual(bad.answers, [{ value: { error: "that is not a page this hive kept" }, status: 400 }]);

  const key = "abcdef".repeat(2);
  hive.indexes.set(key, { versions: [{ n: 1 }, { n: 3 }] });
  const bytes = Buffer.from("<title>First</title>");
  hive.setFile(bytes);
  const page = await hive.call("/api/artifact/page", { query: `?key=${key}&v=1` });
  assert.deepEqual(hive.calls.files, [join("/hive/artifacts", key, "v1.html")]);
  assert.deepEqual(page.writes, [{ status: 200, headers: {
    "content-type": "text/html; charset=utf-8",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
    "content-length": bytes.length
  } }]);
  assert.deepEqual(page.ended, [bytes]);

  hive.setFileError(new Error("gone"));
  const gone = await hive.call("/api/artifact/page", { query: `?key=${key}` });
  assert.deepEqual(gone.answers, [{ value: { error: "that version is no longer on disk" }, status: 404 }]);
});

test("publish validates before writing and reports a Drive failure without losing the kept key", async () => {
  const hive = artifactHarness();
  const invalid = await hive.call("/api/shelf/publish", { body: { name: "seat", tab: "wrong" } });
  assert.deepEqual(invalid.answers, [{ value: { error: "bad tab" }, status: 400 }]);
  assert.deepEqual(hive.calls.kept, []);

  hive.setMirrored({ error: "the Drive sign-in ended — connect the Drive again" });
  const published = await hive.call("/api/shelf/publish", {
    body: { name: "seat", path: "/tmp/page.html", label: "rascunho", at: 12, model: "claude-opus-5-5" }
  });
  const expected = { session: "seat", where: "local", path: "/tmp/page.html", label: "draft", url: "", reopen: false, at: 12 };
  assert.deepEqual(hive.calls.kept, [{ ...expected, tab: "" }]);
  assert.deepEqual(hive.calls.mirrored, [{ ...expected, tab: "", model: "claude-opus-5-5" }]);
  assert.deepEqual(published.answers, [{ value: { error: "the Drive sign-in ended — connect the Drive again", kept: "kept-key" }, status: 400 }]);
});

test("a proposal goes to the telas tab of its page, and html never does", async () => {
  const hive = artifactHarness();
  const linked = await hive.call("/api/shelf/publish", {
    body: { name: "seat", proposal: "https://desk.example.com/drive/i/prop_steps01", title: "A page", label: "decided", reopen: true, at: 12 }
  });
  assert.deepEqual(hive.calls.proposals, [{ session: "seat", proposal: "https://desk.example.com/drive/i/prop_steps01", title: "A page", label: "decided", reopen: true }]);
  assert.equal(linked.answers[0].status, 200);
  assert.deepEqual(hive.calls.kept, [], "a proposal is not a file this machine keeps");

  const canvas = await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/canvas.html", tab: "telas", at: 12 } });
  assert.deepEqual(canvas.answers, [{ value: { error: "the telas tab keeps Screens proposals from the Drive" }, status: 400 }]);
  assert.deepEqual(hive.calls.mirrored, []);
});

const COMPANY_DRIVE = { url: "https://drive.example.com", folder: "folder_team01" };

test("a Markdown file goes to the company Drive with the page's title, on documento unless it asks for contexto", async () => {
  const hive = artifactHarness({ driveSetting: async () => COMPANY_DRIVE });
  const sent = await hive.call("/api/shelf/publish", {
    body: { name: "seat", path: "/tmp/plan.md", title: "  A page ", label: "rascunho", reopen: true, model: "claude-opus-5-5", documentVersion: 4, at: 12 }
  });
  assert.deepEqual(hive.calls.markdown, [{
    drive: COMPANY_DRIVE, session: "seat", where: "local", path: "/tmp/plan.md", title: "A page", tab: "documento",
    label: "draft", reopen: true, model: "claude-opus-5-5", documentVersion: 4
  }]);
  assert.equal(sent.answers[0].status, 200);
  assert.equal(sent.answers[0].value.drive.document.id, "doc_01");
  assert.deepEqual(hive.calls.kept, [], "a Markdown file is not an html page this machine keeps");
  assert.deepEqual(hive.calls.mirrored, [], "and it never takes the html path");

  await hive.call("/api/shelf/publish", { body: { name: "seat", where: "cloud", path: "/tmp/notes.MD", title: "A page", tab: "Contexto", at: 12 } });
  assert.deepEqual(hive.calls.markdown[1], {
    drive: COMPANY_DRIVE, session: "seat", where: "cloud", path: "/tmp/notes.MD", title: "A page", tab: "contexto",
    label: "", reopen: false, model: "", documentVersion: 0
  });
});

test("a Markdown file is refused on any other tab, and answers the Drive's refusal as it came", async () => {
  const hive = artifactHarness({ driveSetting: async () => COMPANY_DRIVE });
  const wrongTab = await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/plan.md", title: "A page", tab: "plano", at: 12 } });
  assert.equal(wrongTab.answers[0].status, 400);
  assert.match(wrongTab.answers[0].value.error, /documento or contexto tab, not on "plano"/);
  assert.deepEqual(hive.calls.markdown, []);

  const changed = "Someone edited this document after your last publish (it is at version 5). Read it with drive_read and publish again passing documentVersion: 5.";
  hive.setMarkdownPublished({ error: changed });
  const refused = await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/plan.md", title: "A page", at: 12 } });
  assert.deepEqual(refused.answers, [{ value: { error: changed }, status: 400 }]);
});

test("a hive with no company Drive refuses a Markdown file and never reaches the shelf with it", async () => {
  const hive = artifactHarness();
  const refused = await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/plan.md", title: "A page", tab: "documento", at: 12 } });
  assert.equal(refused.answers[0].status, 400);
  assert.match(refused.answers[0].value.error, /needs the company Drive/);
  assert.deepEqual(hive.calls.markdown, []);
  assert.deepEqual(hive.calls.mirrored, []);
  assert.deepEqual(hive.calls.kept, []);

  await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/page.html", at: 12 } });
  assert.equal(hive.calls.mirrored.length, 1, "html still takes the path it always took");
  assert.equal(hive.calls.kept.length, 1);
});

test("a label outside the five states is refused before anything is written", async () => {
  const hive = artifactHarness();
  const refused = await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/page.html", label: "pronto-pra-ver", at: 12 } });
  assert.deepEqual(refused.answers, [{ value: { error: "not a state the shelf knows" }, status: 400 }]);
  assert.deepEqual(hive.calls.kept, []);
  assert.deepEqual(hive.calls.mirrored, []);
});

test("the picture of the proposals is read fresh every time, never cached for a year", async () => {
  const hive = artifactHarness();
  const shot = await hive.call("/api/shelf/thumb", { query: "?slug=uma-pagina&tab=telas&v=proposal" });
  assert.deepEqual(hive.calls.proposalThumbs, ["uma-pagina"]);
  assert.equal(shot.writes[0].headers["cache-control"], "no-store");
  assert.equal(shot.writes[0].headers["content-type"], "image/webp");
  assert.equal(String(shot.ended[0]), "proposal-webp");
});

test("the tab a page was published to is kept with it, not only sent to the Drive", async () => {
  const hive = artifactHarness();
  await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/plano.html", tab: "plano", at: 12 } });
  assert.equal(hive.calls.kept.at(-1).tab, "plano");

  await hive.call("/api/artifact/keep", { body: { name: "seat", path: "/tmp/documento.html", tab: "documento", at: 12 } });
  assert.equal(hive.calls.kept.at(-1).tab, "documento", "the keep the seat writes carries it too");

  await hive.call("/api/shelf/publish", { body: { name: "seat", path: "/tmp/lente-do-pr.html", tab: "lente", at: 12 } });
  assert.equal(hive.calls.kept.at(-1).tab, "lente");
  assert.equal(hive.calls.mirrored.at(-1).tab, "lente", "the lens reaches the Drive under its own tab");
});

test("shelf page and index keep tab fallback, pull failure and owner behavior", async () => {
  const hive = artifactHarness();
  const badPage = await hive.call("/api/shelf/page", { query: "?slug=Bad" });
  assert.deepEqual(badPage.answers, [{ value: { error: "that is not a page on the shelf" }, status: 400 }]);

  const shelfPage = await hive.call("/api/shelf/page", { query: "?slug=my-page&tab=unknown&v=2" });
  assert.deepEqual(hive.calls.shelfPages, [["/hive/shelf", "my-page", "documento", 2]]);
  assert.equal(shelfPage.writes[0].status, 200);
  assert.equal(shelfPage.writes[0].headers["content-length"], Buffer.byteLength("<title>Shelf</title>"));

  hive.setRepo("");
  const empty = await hive.call("/api/shelf");
  assert.deepEqual(empty.answers, [{ value: { repo: "", pages: [], error: "no shelf repo yet" }, status: 200 }]);

  hive.setRepo("https://github.com/acme/artifacts");
  hive.setShelfPages([{ slug: "kept" }]);
  hive.setPull({ error: "cannot pull" });
  const failedPull = await hive.call("/api/shelf", { query: "?pull=1" });
  assert.deepEqual(failedPull.answers, [{ value: {
    repo: "https://github.com/acme/artifacts",
    pages: [{ slug: "kept" }],
    error: "cannot pull"
  }, status: 200 }]);
  assert.equal(hive.calls.pulls, 1);

  hive.setPull({ ok: true });
  hive.setDev("ada");
  const indexed = await hive.call("/api/shelf");
  assert.deepEqual(indexed.answers, [{ value: {
    repo: "https://github.com/acme/artifacts",
    me: "ada",
    pages: [{ slug: "kept" }]
  }, status: 200 }]);
});

test("a print kept from the chat reaches the shelf with the chat, the caption and the picture", async () => {
  const hive = artifactHarness();
  const said = await hive.call("/api/shelf/keep-print", { body: { name: "seat", caption: "card inteiro", data: "data:image/jpeg;base64,AAAA", path: "/x/tela.png" } });
  assert.deepEqual(hive.calls.prints, [{ session: "seat", slug: "", caption: "card inteiro", data: "data:image/jpeg;base64,AAAA", from: "/x/tela.png", after: "last", at: 77 }]);
  assert.deepEqual(said.answers, [{ value: { slug: "one", print: { n: 1 }, link: "hive://shelf/one?tab=prints#p1" }, status: 200 }]);
  const refused = await hive.call("/api/shelf/keep-print", { body: { name: "nope", caption: "x", data: "" } });
  assert.deepEqual(refused.answers, [{ value: { error: "unknown session" }, status: 400 }]);
});

test("a file a page keeps is served by slug and name, and a bad name is refused", async () => {
  const hive = artifactHarness();
  const served = await hive.call("/api/shelf/file", { query: "?slug=one&f=prints%2F01-a.jpg" });
  assert.deepEqual(hive.calls.shelfFiles, [["one", "prints/01-a.jpg"]]);
  assert.equal(served.writes[0].headers["content-type"], "image/jpeg");
  assert.equal(String(served.ended[0]), "jpg");
  const bad = await hive.call("/api/shelf/file", { query: "?slug=..&f=prints%2Fa.jpg" });
  assert.equal(bad.answers[0].status, 400);
});

test("a card's thumbnail is served by page, tab and version, in the format it was kept, and cached for good because a version never changes", async () => {
  const hive = artifactHarness();
  const served = await hive.call("/api/shelf/thumb", { query: "?slug=one&tab=telas&v=3" });
  assert.deepEqual(hive.calls.thumbReads, [["one", "telas", 3]]);
  assert.equal(served.writes[0].headers["content-type"], "image/webp");
  assert.match(served.writes[0].headers["cache-control"], /immutable/);
  assert.equal(String(served.ended[0]), "webp");
  const older = await hive.call("/api/shelf/thumb", { query: "?slug=one&tab=telas&v=2" });
  assert.equal(older.writes[0].headers["content-type"], "image/png");
  const missing = await hive.call("/api/shelf/thumb", { query: "?slug=one&tab=telas&v=4" });
  assert.equal(missing.answers[0].status, 404);
  const bad = await hive.call("/api/shelf/thumb", { query: "?slug=..&tab=telas&v=3" });
  assert.equal(bad.answers[0].status, 400);
});

test("the window hands a thumbnail back by the id it was asked for", async () => {
  const hive = artifactHarness();
  const kept = await hive.call("/api/shelf/thumb/taken", { body: { id: "job-1", data: "data:image/webp;base64,AAAA" } });
  assert.deepEqual(hive.calls.thumbs, [{ id: "job-1", data: "data:image/webp;base64,AAAA" }]);
  assert.equal(kept.answers[0].status, 200);
  const empty = await hive.call("/api/shelf/thumb/taken", { body: { id: "job-2" } });
  assert.equal(empty.answers[0].status, 400);
});

test("a relative print in a page points at the file route when the page is served", () => {
  const html = withShelfFiles('<a href="prints/01-a.jpg"><img src="prints/01-a.jpg" alt="a"></a> <img src="https://x/y.png">', "card-do-livro");
  assert.match(html, /href="\/api\/shelf\/file\?slug=card-do-livro&f=prints%2F01-a\.jpg"/);
  assert.match(html, /src="\/api\/shelf\/file\?slug=card-do-livro&f=prints%2F01-a\.jpg"/);
  assert.match(html, /src="https:\/\/x\/y\.png"/);
});

test("the app asks where the Drive is and gets only its address", async () => {
  const none = artifactHarness();
  assert.deepEqual((await none.call("/api/drive/where")).answers[0].value, { url: "" });
  const set = artifactHarness({ driveSetting: async () => ({ url: "https://drive.northwind.example.com", folder: "folder_team01", help: "Ask." }) });
  assert.deepEqual((await set.call("/api/drive/where")).answers[0].value, { url: "https://drive.northwind.example.com" });
});
