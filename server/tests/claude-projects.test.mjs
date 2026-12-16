import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { claudeProjectSlug } from "../engine/claude-projects.mjs";
import { encodeProjectSlug } from "../engine/antigravity-memory.mjs";
import { projectLabel } from "../../app/lib/local-memories.mjs";

test("a folder gets the name claude gives it: every character but a letter or a digit becomes a dash", () => {
  assert.equal(claudeProjectSlug("/Users/ana/Developer/hub"), "-Users-ana-Developer-hub");
  assert.equal(claudeProjectSlug("/Users/ana/dev/crm_funil"), "-Users-ana-dev-crm-funil");
  assert.equal(claudeProjectSlug("/Users/ana/My Projects/site.v2"), "-Users-ana-My-Projects-site-v2");
  assert.equal(claudeProjectSlug("C:\\Users\\guilh\\dev"), "C--Users-guilh-dev");
  assert.equal(claudeProjectSlug("/home/zé/código"), "-home-z--c-digo");
  assert.equal(claudeProjectSlug("/tmp/hive-anon-q1w2e3"), "-tmp-hive-anon-q1w2e3");
  assert.equal(claudeProjectSlug(""), "");
});

test("the Antigravity memory and the local memories read claude's folders by the same rule", () => {
  for (const dir of ["/Users/ana/dev/crm_funil", "/Users/ana/My Projects/site.v2/"]) {
    assert.equal(encodeProjectSlug(dir), claudeProjectSlug(resolve(dir).replace(/[\\/]+$/, "")));
  }
  assert.equal(projectLabel("-home-ana-b-My-Projects-hub", "", "/home/ana_b"), "~/My-Projects-hub");
});
