import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { registerArtifactRoutes } from "../routes/artifacts.mjs";

function artifactHarness() {
  const routes = new Map();
  const calls = { kept: [], files: [] };
  const indexes = new Map();
  let kept = { key: "kept-key" };
  let pages = [{ key: "one" }];
  let file = Buffer.from("<title>Kept</title>");
  let fileError = null;

  registerArtifactRoutes((method, path, handler) => routes.set(path, { method, handler }), {
    bodyOf: async (req) => req.body || {},
    isSeatName: (name) => name === "seat",
    keepArtifact: async (asked) => { calls.kept.push(asked); return kept; },
    artifactIndex: (key) => indexes.get(key) || null,
    keptArtifacts: () => pages,
    ARTIFACT_HOME: "/hive/artifacts",
    readFileSync: (path) => { calls.files.push(path); if (fileError) throw fileError; return file; },
    join,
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
    setFile: (value) => { file = value; fileError = null; },
    setFileError: (value) => { fileError = value; }
  };
}

test("the artifact room registers every artifact path with the original methods", () => {
  const { routes } = artifactHarness();
  assert.deepEqual([...routes].map(([path, route]) => [path, route.method]), [
    ["/api/artifact/keep", "POST"],
    ["/api/artifacts", null],
    ["/api/artifact/page", null]
  ]);
});

test("keep validates the seat and normalizes its input", async () => {
  const hive = artifactHarness();
  const refused = await hive.call("/api/artifact/keep", { body: { name: "other" } });
  assert.deepEqual(refused.answers, [{ value: { error: "unknown session" }, status: 400 }]);
  assert.deepEqual(hive.calls.kept, []);

  const kept = await hive.call("/api/artifact/keep", {
    body: { name: "seat", where: "cloud", path: "/tmp/page.html", label: "draft", url: "https://page" }
  });
  assert.deepEqual(hive.calls.kept, [{ session: "seat", where: "cloud", path: "/tmp/page.html", label: "draft", url: "https://page", at: 77 }]);
  assert.deepEqual(kept.answers, [{ value: { key: "kept-key" }, status: 200 }]);

  hive.setKept({ error: "gone" });
  const failed = await hive.call("/api/artifact/keep", { body: { name: "seat", path: "/tmp/gone.html" } });
  assert.deepEqual(failed.answers, [{ value: { error: "gone" }, status: 404 }]);
});

test("artifact list and page retain their guards, version choice and byte response", async () => {
  const hive = artifactHarness();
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
