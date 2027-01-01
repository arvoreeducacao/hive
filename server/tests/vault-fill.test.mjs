import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fillVaultFile, fillVaultRefs } from "../engine/vault-fill.mjs";

test("a 1Password reference the container already holds a value for takes that value, and the rest stays as written", () => {
  const text = [
    "# keys",
    "SLACK_USER_TOKEN=op://Team/hub-keys/SLACK_USER_TOKEN",
    "POSTHOG_API_KEY=\"op://Employee/hub-env/POSTHOG_API_KEY\"",
    "ORDERS_MCP_TOKEN=op://Team/hub-keys/ORDERS_MCP_TOKEN",
    "METABASE_API_KEY=op://Team/hub-keys/METABASE_API_KEY",
    "MYSQL_HOST=db.internal",
    ""
  ].join("\n");
  const env = { SLACK_USER_TOKEN: "slack-value", POSTHOG_API_KEY: " spaced ", ORDERS_MCP_TOKEN: "op://Team/hub-keys/ORDERS_MCP_TOKEN", MYSQL_HOST: "other" };
  const { text: out, filled } = fillVaultRefs(text, env);
  assert.deepEqual(filled, ["SLACK_USER_TOKEN", "POSTHOG_API_KEY"]);
  assert.deepEqual(out.split("\n"), [
    "# keys",
    "SLACK_USER_TOKEN=slack-value",
    "POSTHOG_API_KEY=\" spaced \"",
    "ORDERS_MCP_TOKEN=op://Team/hub-keys/ORDERS_MCP_TOKEN",
    "METABASE_API_KEY=op://Team/hub-keys/METABASE_API_KEY",
    "MYSQL_HOST=db.internal",
    ""
  ]);
});

test("the file is rewritten only when something changed, and stays readable by its owner alone", () => {
  const dir = mkdtempSync(join(tmpdir(), "vault-fill-"));
  try {
    const file = join(dir, ".env");
    writeFileSync(file, "A=op://Hub/x/A\nB=plain\n", { mode: 0o644 });
    assert.deepEqual(fillVaultFile(file, {}).filled, []);
    assert.equal(statSync(file).mode & 0o777, 0o644);
    assert.deepEqual(fillVaultFile(file, { A: "value" }).filled, ["A"]);
    assert.equal(readFileSync(file, "utf8"), "A=value\nB=plain\n");
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(fillVaultFile(join(dir, "missing"), { A: "x" }).filled, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a HIVE_HUB_ENV_ value from the container wins over what the hub file holds, and a key the file lacks is added", () => {
  const text = ["SLACK_USER_TOKEN=op://Team/hub-keys/SLACK_USER_TOKEN", "POSTHOG_BASE_URL=https://posthog.example", "KEEP=1", ""].join("\n");
  const env = { HIVE_HUB_ENV_SLACK_USER_TOKEN: "bot-value", HIVE_HUB_ENV_POSTHOG_BASE_URL: "http://posthog.internal:3000", HIVE_HUB_ENV_CF_ACCESS_CLIENT_ID: "id", HIVE_HUB_ENV_BAD: "op://Hub/x/BAD", SLACK_USER_TOKEN: "person-value" };
  const { text: out, filled } = fillVaultRefs(text, env);
  assert.deepEqual(filled, ["SLACK_USER_TOKEN", "POSTHOG_BASE_URL", "CF_ACCESS_CLIENT_ID"]);
  assert.deepEqual(out.split("\n"), ["SLACK_USER_TOKEN=bot-value", "POSTHOG_BASE_URL=http://posthog.internal:3000", "KEEP=1", "CF_ACCESS_CLIENT_ID=id", ""]);
  assert.deepEqual(fillVaultRefs(out, env).filled, [], "a second boot changes nothing");
});
