import { test } from "node:test";
import assert from "node:assert/strict";

import { cacheSavingsOf, costOf, priceOf } from "../pricing.mjs";

const MILLION = { input: 1_000_000, output: 1_000_000, cache_read: 1_000_000, cache_write: 1_000_000 };

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test("a model is priced by its family and generation, whatever date or platform rides on its id", () => {
  assert.equal(priceOf("claude-opus-5-5").name, "Opus 5.5");
  assert.equal(priceOf("claude-opus-4-5-20251101").name, "Opus 4.5");
  assert.equal(priceOf("claude-sonnet-4-20250514").name, "Sonnet 4");
  assert.equal(priceOf("claude-3-5-haiku-20241022").name, "Haiku 3.5");
  assert.equal(priceOf("claude-haiku-4-5-20251001").name, "Haiku 4.5");
  assert.equal(priceOf("us.anthropic.claude-opus-4-6-v1:0").name, "Opus 4.6");
  assert.equal(priceOf("claude-sonnet-4-6[1m]").name, "Sonnet 4.6");
  assert.equal(priceOf("claude-opus-4-5@20251101").name, "Opus 4.5");
  for (const model of ["claude-opus-5-5", "claude-sonnet-4-6", "claude-haiku-4-5", "claude-fable-5-2", "gpt-5.1-codex", "gpt-5-codex-mini"]) {
    assert.equal(priceOf(model).exact, true, `${model} has a list price`);
  }
});

test("the cost of a bucket is every kind of token at its own rate", () => {
  close(costOf(MILLION, priceOf("claude-opus-5-5")), 4 + 20 + 5 + 0.2);
  close(costOf(MILLION, priceOf("claude-opus-4-7")), 5 + 25 + 6.25 + 0.5);
  close(costOf(MILLION, priceOf("claude-opus-4-1-20250805")), 15 + 75 + 18.75 + 1.5);
  close(costOf(MILLION, priceOf("claude-sonnet-4-6")), 3 + 15 + 3.75 + 0.3);
  close(costOf(MILLION, priceOf("claude-sonnet-5-5")), 2 + 10 + 2.5 + 0.1);
  close(costOf(MILLION, priceOf("claude-haiku-4-5")), 1 + 5 + 1.25 + 0.1);
  close(costOf(MILLION, priceOf("gpt-5.1-codex")), 1.25 + 10 + 1.25 + 0.125);
  close(costOf({ input: 2000, output: 1000, cache_read: 0, cache_write: 0 }, priceOf("claude-opus-5-5")), (2000 * 4 + 1000 * 20) / 1_000_000);
});

test("the cache saves what its tokens would have cost at the full input price, less what reading them cost", () => {
  const tokens = { input: 0, output: 0, cache_read: 10_000_000, cache_write: 0 };
  close(cacheSavingsOf(tokens, priceOf("claude-opus-5-5")), 10 * (4 - 0.2));
  close(cacheSavingsOf(tokens, priceOf("claude-sonnet-4-6")), 10 * (3 - 0.3));
  close(cacheSavingsOf({ ...tokens, cache_read: 0, input: 5 }, priceOf("claude-opus-5-5")), 0);
});

test("a model nobody priced is priced as a Sonnet and flagged, and a new generation of a known family takes its newest price", () => {
  const kimi = priceOf("kimi-code/k3");
  assert.equal(kimi.exact, false);
  assert.equal(kimi.as, "Sonnet 5.5");
  assert.equal(kimi.name, "kimi-code/k3");
  close(costOf(MILLION, kimi), costOf(MILLION, priceOf("claude-sonnet-5-5")));
  const future = priceOf("claude-opus-7");
  assert.equal(future.exact, false);
  assert.equal(future.name, "Opus 7");
  assert.equal(future.as, "Opus 5.5");
  assert.equal(priceOf("").name, "unknown");
  assert.equal(priceOf("gpt-9").exact, false);
});
