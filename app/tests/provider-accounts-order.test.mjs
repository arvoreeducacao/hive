import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const source = readFileSync(join(HERE, "src", "app", "providers.js"), "utf8");

const start = source.indexOf("function providerAccounts");
const end = source.indexOf("\n}\n", start) + 3;
assert.ok(start >= 0 && end > start, "could not cut providerAccounts out of providers.js");

const providerAccountsOf = (providers) =>
  new Function("providerOf", `${source.slice(start, end)} return providerAccounts;`)(
    (id) => providers.find((p) => p.id === id)
  );

const names = (accounts) => accounts.map((a) => a.name);

const roomStart = source.indexOf("function loginHasRoom");
const roomEnd = source.indexOf("\n}\n", source.indexOf("function loginForNewChat")) + 3;
assert.ok(roomStart >= 0 && roomEnd > roomStart, "could not cut loginHasRoom … loginForNewChat out of providers.js");

const loginForNewChatOf = (providers) =>
  new Function("providerOf", `${source.slice(start, end)}${source.slice(roomStart, roomEnd)} return loginForNewChat;`)(
    (id) => providers.find((p) => p.id === id)
  );

test("logins come back in the order the person saved, not default first", () => {
  const providerAccounts = providerAccountsOf([
    { id: "claude", order: ["tec", "default"], accounts: [{ name: "default" }, { name: "tec" }] },
  ]);
  assert.deepEqual(names(providerAccounts("claude")), ["tec", "default"]);
});

test("a login missing from the saved order goes last, in the order it arrived", () => {
  const providerAccounts = providerAccountsOf([
    { id: "claude", order: ["tec"], accounts: [{ name: "default" }, { name: "spare" }, { name: "tec" }] },
  ]);
  assert.deepEqual(names(providerAccounts("claude")), ["tec", "default", "spare"]);
});

test("with no saved order the logins stay as the server sent them", () => {
  const providerAccounts = providerAccountsOf([
    { id: "claude", order: [], accounts: [{ name: "default" }, { name: "tec" }] },
  ]);
  assert.deepEqual(names(providerAccounts("claude")), ["default", "tec"]);
});

test("an unknown provider has no logins", () => {
  assert.deepEqual(providerAccountsOf([])("claude"), []);
});

const NOW = Date.parse("2026-12-01T12:00:00Z");

test("the draft shows the first login of the saved order as the one a new chat opens on", () => {
  const loginForNewChat = loginForNewChatOf([
    { id: "claude", order: ["work-api", "default"], accounts: [{ name: "default", loggedIn: true }, { name: "work-api", loggedIn: true, apiKey: true, spentUsd: 0, budgetUsd: 100 }] },
  ]);
  assert.equal(loginForNewChat("claude", NOW), "work-api");
});

test("an API key at its monthly limit is passed over for the next login of the order", () => {
  const loginForNewChat = loginForNewChatOf([
    { id: "claude", order: ["work-api", "default"], accounts: [{ name: "default", loggedIn: true }, { name: "work-api", loggedIn: true, apiKey: true, spentUsd: 100, budgetUsd: 100 }] },
  ]);
  assert.equal(loginForNewChat("claude", NOW), "");
});

test("a login written down as spent is passed over until its hour comes back", () => {
  const accounts = [{ name: "default", loggedIn: true }, { name: "tec", loggedIn: true, spent: { until: NOW + 60000, why: "spent" } }];
  const loginForNewChat = loginForNewChatOf([{ id: "claude", order: ["tec", "default"], accounts }]);
  assert.equal(loginForNewChat("claude", NOW), "");
  assert.equal(loginForNewChat("claude", NOW + 60001), "tec");
});

test("a signed-out login is never where a new chat opens", () => {
  const loginForNewChat = loginForNewChatOf([
    { id: "claude", order: ["tec", "default"], accounts: [{ name: "default", loggedIn: true }, { name: "tec", loggedIn: false }] },
  ]);
  assert.equal(loginForNewChat("claude", NOW), "");
});
