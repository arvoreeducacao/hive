import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoOfManifest } from "../lib/env.mjs";

const HERE = new URL(".", import.meta.url).pathname;

test("the bundle still knows which repository releases it after packaging strips the build block", () => {
  const source = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8"));
  assert.equal(repoOfManifest(source), "arvoreeducacao-oss/hive", "from a checkout the build block names it");

  const packaged = { ...source };
  delete packaged.build;
  assert.equal(
    repoOfManifest(packaged),
    "arvoreeducacao-oss/hive",
    "electron-builder drops the build block, and a bundle that cannot name its repository asks github for repos//releases, gets a 404 and falls back to rebuilding on the machine without saying why"
  );
});

test("a manifest that names no github repository names none", () => {
  assert.equal(repoOfManifest({}), "");
  assert.equal(repoOfManifest(null), "");
  assert.equal(repoOfManifest({ homepage: "https://example.com/acme/hive" }), "");
  assert.equal(repoOfManifest({ homepage: "not a url" }), "");
});

test("the homepage is read the way people write it", () => {
  assert.equal(repoOfManifest({ homepage: "https://github.com/acme/hive.git" }), "acme/hive");
  assert.equal(repoOfManifest({ homepage: "https://github.com/acme/hive/" }), "acme/hive");
  assert.equal(repoOfManifest({ homepage: "http://github.com/a/b" }), "a/b");
});
