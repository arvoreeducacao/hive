import { test } from "node:test";
import assert from "node:assert/strict";
import { modelsNeedingUpdate, runnableModels, withModelManifest } from "../engine/model-catalog.mjs";
import { normalizeClaudeModels, parseCodexCatalog, pickModelRow } from "../engine/agents.mjs";

const DAY = 24 * 60 * 60 * 1000;
const MANIFEST = {
  providers: {
    claude: {
      models: [
        { slug: "claude-opus-5-6", name: "Claude Opus 5.6", status: "current", aliases: ["opus"] },
        { slug: "claude-fable-5-2", name: "Claude Fable 5.2", status: "current", releasedAt: "2026-12-18", minVersion: "2.1.321" },
        { slug: "claude-opus-5-5", name: "Claude Opus 5.5", status: "current", minVersion: "2.1.280" },
        { slug: "claude-haiku-4-5", name: "Claude Haiku 4.5", status: "legacy" },
      ],
    },
    codex: {
      models: [
        { slug: "gpt-6.3-astra", name: "GPT-6.3 Astra", status: "current", minVersion: "0.177.3" },
        { slug: "gpt-6-astra", name: "GPT-6 Astra", status: "legacy" },
      ],
    },
  },
};
const NOW = Date.parse("2026-12-21T12:00:00Z");
const row = (value, extra = {}) => ({ value, label: value, description: "", context: "", group: "", isDefault: false, efforts: [], defaultEffort: "", badges: [], ...extra });

test("a model the manifest calls legacy is marked, and one it calls current is not", () => {
  const rows = withModelManifest("codex", [row("gpt-6.3-astra"), row("gpt-6-astra")], { manifest: MANIFEST, now: NOW });
  assert.deepEqual(rows.map((m) => [m.value, m.legacy]), [["gpt-6.3-astra", false], ["gpt-6-astra", true]]);
});

test("a row the CLI only names by its slug takes the manifest's name", () => {
  const [one] = withModelManifest("codex", [row("gpt-6.3-astra")], { manifest: MANIFEST, now: NOW });
  assert.equal(one.label, "GPT-6.3 Astra");
  const [kept] = withModelManifest("codex", [row("gpt-6.3-astra", { label: "Astra" })], { manifest: MANIFEST, now: NOW });
  assert.equal(kept.label, "Astra");
});

test("a model released in the last seven days carries the new badge", () => {
  const fresh = withModelManifest("claude", [row("claude-fable-5-2")], { manifest: MANIFEST, now: NOW })[0];
  assert.deepEqual(fresh.badges, ["new"]);
  const later = withModelManifest("claude", [row("claude-fable-5-2")], { manifest: MANIFEST, now: NOW + 8 * DAY })[0];
  assert.deepEqual(later.badges, []);
});

test("the row an alias resolves to is matched by what it resolves to first", () => {
  const [opus] = withModelManifest("claude", [row("opus", { resolved: "claude-opus-5-5" })], { manifest: MANIFEST, now: NOW });
  assert.equal(opus.legacy, false);
  const rows = withModelManifest("claude", [row("opus", { resolved: "claude-opus-5-5" })], { manifest: MANIFEST, now: NOW, version: "2.1.300" });
  assert.deepEqual(modelsNeedingUpdate(rows).map((m) => m.value), ["claude-fable-5-2"]);
});

test("a current model the CLI is too old to list comes back as needing an update", () => {
  const rows = withModelManifest("codex", [row("gpt-6-astra")], { manifest: MANIFEST, now: NOW, version: "0.170.0" });
  assert.deepEqual(modelsNeedingUpdate(rows).map((m) => [m.value, m.label, m.needsVersion]), [["gpt-6.3-astra", "GPT-6.3 Astra", "0.177.3"]]);
  assert.deepEqual(runnableModels(rows).map((m) => m.value), ["gpt-6-astra"]);
});

test("a CLI new enough, or one whose version is unknown, raises no update", () => {
  assert.deepEqual(modelsNeedingUpdate(withModelManifest("codex", [], { manifest: MANIFEST, now: NOW, version: "0.180.0" })), []);
  assert.deepEqual(modelsNeedingUpdate(withModelManifest("codex", [], { manifest: MANIFEST, now: NOW })), []);
});

test("a provider the manifest does not know keeps its rows untouched", () => {
  const rows = [row("kimi-k3")];
  assert.equal(withModelManifest("kimi", rows, { manifest: MANIFEST }), rows);
});

test("a model that needs an update is never the row a session lands on", () => {
  const rows = withModelManifest("codex", [row("gpt-6-astra", { isDefault: true })], { manifest: MANIFEST, now: NOW, version: "0.170.0" });
  assert.equal(pickModelRow(rows, "gpt-6.3-astra"), null);
  assert.equal(pickModelRow(rows, "")?.value, "gpt-6-astra");
});

test("the bundled manifest reaches claude and codex rows", () => {
  const claude = normalizeClaudeModels([{ value: "haiku", displayName: "Haiku 4.5", resolvedModel: "claude-haiku-4-5-20251001" }]);
  assert.equal(claude[0].legacy, true);
  const codex = withModelManifest("codex", parseCodexCatalog([{ model: "gpt-5.5", displayName: "GPT-5.5" }]));
  assert.equal(codex[0].legacy, true);
});
