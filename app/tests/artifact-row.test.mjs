import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { artifactPublish, artifactSaid, artifactFace } = await app("subagents-dock");
const { unwrapHiveCall } = await app("tool-face");

test("the row knows which file it is", () => {
  assert.equal(artifactFace({ file_path: "/tmp/a/rfc.html" }).name, "rfc.html");
});

test("an answer with no address still leaves a row standing", () => {
  const said = artifactSaid("the page is kept on this machine, but nothing took it");
  assert.equal(said.url, "");
  assert.equal(said.path, "");
});

test("a published artifact opens a row with its file and its address", () => {
  const said = artifactSaid("Published /tmp/page.html at https://claude.ai/code/artifact/84e1f98a-bdb9-40fc-82ad-c334bfc09a96");
  assert.equal(said.path, "/tmp/page.html");
  assert.equal(said.url, "https://claude.ai/code/artifact/84e1f98a-bdb9-40fc-82ad-c334bfc09a96");
  assert.equal(artifactPublish("Artifact", { file_path: "/tmp/page.html" }), true);
  assert.equal(artifactPublish("Artifact", { action: "list" }), false);
});

test("a tool that is not publishing opens no row", () => {
  assert.equal(artifactPublish("mcp__hive__peers", {}), false);
  assert.equal(artifactPublish("mcp__drive__drive_publish_page", { file_path: "/tmp/a.html" }), false);
  assert.equal(artifactPublish("Artifact", { file_path: "   " }), false);
  assert.equal(artifactPublish("Bash", { command: "publish" }), false);
});

test("unwrapHiveCall unwraps hive call_tool blocks and leaves other tools untouched", () => {
  const unwrapped = unwrapHiveCall({ id: "t1", name: "mcp__hive__call_tool", input: { name: "html_preview", arguments: { path: "/tmp/a/rfc.html" } } });
  assert.equal(unwrapped.name, "mcp__hive__html_preview");
  assert.deepEqual(unwrapped.input, { path: "/tmp/a/rfc.html" });

  const prefixed = unwrapHiveCall({ id: "t2", name: "hive:call_tool", input: { name: "browser_navigate" } });
  assert.equal(prefixed.name, "mcp__hive__browser_navigate");
  assert.deepEqual(prefixed.input, {});

  const other = { id: "t3", name: "mcp__other__call_tool", input: { name: "html_preview", arguments: { path: "/tmp/a.html" } } };
  assert.equal(unwrapHiveCall(other), other);

  const badName = { id: "t4", name: "mcp__hive__call_tool", input: { name: "Not Valid!", arguments: {} } };
  assert.equal(unwrapHiveCall(badName), badName);
});
