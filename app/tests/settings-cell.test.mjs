import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => "{}", json: async () => ({}) });
const { $, ACTION_GROUPS, ACTION_NAMES } = await app("core");
const themes = await app("themes");
const { searchSettings } = await app("settings-cards");
const { SETTINGS_PLACES, paneHome, reachSetting } = await app("settings-cell");
await app("cell");

const paneOf = (name) => $("pref-body").querySelector(`.pref-pane[data-pane="${name}"]`);
const shown = () => [...$("pref-body").querySelectorAll(".pref-pane:not([hidden])")].map((pane) => pane.dataset.pane).sort();
const current = () => $("pref-nav").querySelector('[aria-current="true"]')?.dataset.pane;
const homeOf = (id) => $(id).closest(".pref-pane").dataset.pane;

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

const raycast = (on) => {
  document.body.classList.toggle("experience-raycast", on);
  document.dispatchEvent(new dom.CustomEvent("hive:experience", { detail: { experience: on ? "raycast" : "current", was: on ? "current" : "raycast" } }));
};

function inTheNewLook(check) {
  raycast(true);
  wear("cell");
  themes.openHelp("look");
  try { return check(); } finally {
    themes.closeHelp();
    wear("classic");
    raycast(false);
  }
}

test("the menu has one entry for each subject, and the devices show up once", () => {
  inTheNewLook(() => {
    const said = [...$("pref-nav").querySelectorAll("button")].map((one) => one.textContent);
    assert.deepEqual(said, ["Appearance", "Conversation", "Chats and list", "Notices", "Keyboard", "Voice", "Accounts", "Slack", "This computer", "Devices and people", "Extensions", "Worktrees", "Experimental"]);
    assert.deepEqual([...$("pref-nav").querySelectorAll("[data-cell-place]")].map((one) => one.dataset.cellPlace), SETTINGS_PLACES);
  });
  assert.ok($("pref-nav").querySelector('button[data-pane="performance"]'), "the classic look keeps its own menu");
  assert.equal($("pref-nav").querySelector("[data-cell-place]"), null);
});

test("every section the classic menu opens has a home in the new one", () => {
  const classic = [...$("pref-nav").querySelectorAll("button[data-pane]")].map((one) => one.dataset.pane);
  inTheNewLook(() => {
    const kept = [...$("pref-nav").querySelectorAll("button[data-pane]")].map((one) => one.dataset.pane);
    assert.deepEqual(classic.filter((pane) => !kept.includes(paneHome(pane))), ["character"], "only the character, which this look already had no use for");
  });
});

test("a section that lives inside another opens with it, and the menu points at the one that holds it", () => {
  inTheNewLook(() => {
    themes.showPrefPane("performance");
    assert.deepEqual(shown(), ["look", "performance"]);
    assert.equal(current(), "look");
    assert.ok(paneOf("performance").classList.contains("held"));
    themes.showPrefPane("screen");
    assert.deepEqual(shown(), ["screen", "threads"]);
  });
  themes.showPrefPane("performance");
  assert.deepEqual(shown(), ["performance"]);
  assert.equal(paneOf("performance").classList.contains("held"), false);
});

test("what is about the computer sits in This computer, and goes back where it was in the classic look", () => {
  const ids = ["t-agent-updates", "t-keep-awake", "f-quiet-days", "storage-list"];
  const order = () => [...$("pref-body").querySelectorAll(".set-group")].map((group) => group.querySelector(".set-head").textContent);
  const before = order();
  assert.deepEqual(ids.map(homeOf), ids.map(() => "conversation"));
  inTheNewLook(() => {
    assert.deepEqual(ids.map(homeOf), ids.map(() => "machines"));
    assert.equal($("f-text-writer").closest(".set-group").nextElementSibling, $("f-title-scope").closest(".set-group"), "the two title settings sit together");
  });
  assert.deepEqual(order(), before);
});

test("the models of the router stay folded until someone opens them or looks for one", () => {
  inTheNewLook(() => {
    const fold = $("router-fold");
    assert.equal(fold.getAttribute("aria-expanded"), "false");
    fold.click();
    assert.equal(fold.getAttribute("aria-expanded"), "true");
    assert.ok($("pref-body").classList.contains("routing-open"));
    fold.click();
    assert.equal($("pref-body").classList.contains("routing-open"), false);
    reachSetting($("f-router-model-routine"));
    assert.equal(fold.getAttribute("aria-expanded"), "true");
    fold.click();
  });
});

test("a theme is a picture, and a click on it wears it", () => {
  inTheNewLook(() => {
    const tiles = [...$("thm-grid").querySelectorAll(".thm-tile")];
    assert.ok(tiles.length > 5);
    assert.equal(tiles.filter((tile) => tile.getAttribute("aria-pressed") === "true").length, 1);
    const nord = tiles.find((tile) => tile.dataset.name === "Nord");
    nord.click();
    assert.equal(st.themeName, "Nord");
    assert.equal($("thm-grid").querySelector('.thm-tile[aria-pressed="true"]').dataset.name, "Nord");
  });
  themes.setTheme("Hive");
});

test("the search skips what only the classic look says and names the section as the menu does", () => {
  inTheNewLook(() => {
    searchSettings("cluster");
    assert.equal(paneOf("screen").classList.contains("miss"), true, "the good to know texts are not in this look");
    searchSettings("snooze");
    assert.equal($("pref-nav").querySelector('[data-pane="screen"]').classList.contains("miss"), false, "a hit in a held section lights the one that holds it");
    searchSettings("");
  });
});

test("the options of a list start with a capital, and the classic look gets its own words back", () => {
  const option = $("f-appearance").querySelector('option[value="fixed"]');
  inTheNewLook(() => {
    themes.showPrefPane("look");
    assert.equal(option.label, "One theme, always");
    assert.equal(option.textContent, "one theme, always");
  });
  assert.equal(option.hasAttribute("label"), false);
});

test("the storage says when it could not be measured, and measures again on a click", async () => {
  const { pullStorage } = await app("storage");
  const real = globalThis.fetch;
  const answer = (status, said) => { globalThis.fetch = async () => ({ ok: status < 400, status, text: async () => "", json: async () => said }); };
  answer(500, { error: "no" });
  await pullStorage();
  const again = $("storage-list").querySelector("[data-storage-again]");
  assert.match($("storage-list").textContent, /Could not measure the storage/);
  answer(200, { days: 7, total: 10, rows: [{ key: "events", bytes: 10, cleaned: true }], shelf: { bytes: 0 } });
  again.click();
  await new Promise((done) => setTimeout(done, 20));
  assert.equal($("storage-list").querySelectorAll(".storage-row").length, 1);
  answer(500, { error: "no" });
  await pullStorage();
  assert.equal($("storage-list").querySelectorAll(".storage-row").length, 1, "a failed reading keeps the last sizes");
  globalThis.fetch = real;
});

test("the old copy of the team pages has a row only while there is a copy nothing reads", async () => {
  const { pullStorage } = await app("storage");
  const real = globalThis.fetch;
  const measured = async (shelf) => {
    globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => "", json: async () => ({ days: 7, total: 10, rows: [{ key: "events", bytes: 10, cleaned: true }, { key: "shelf", bytes: shelf.bytes, cleaned: false }], shelf }) });
    await pullStorage();
    return [...$("storage-list").querySelectorAll(".storage-row")].map((row) => row.dataset.storage);
  };
  try {
    assert.deepEqual(await measured({ bytes: 0, unused: true }), ["events"]);
    assert.deepEqual(await measured({ bytes: 4, unused: false }), ["events"], "a shelf in use is not something to clear");
    assert.deepEqual(await measured({ bytes: 4, unused: true }), ["events", "shelf"]);
    assert.ok($("storage-list").querySelector("[data-storage-shelf]"));
    assert.equal($("storage-list").querySelector("code"), null, "the folder's own name is not for a person");
  } finally { globalThis.fetch = real; }
});

test("this look leaves out the face of the title bar, which it does not have", () => {
  const face = $("f-brand").closest(".set-row");
  assert.ok(face.hasAttribute("data-classic"));
  inTheNewLook(() => {
    searchSettings("title bar");
    assert.equal(face.classList.contains("miss"), true, "a row that is not on the screen is not an answer");
    searchSettings("");
  });
});

test("the messages of the agent have the two choices that change something here, and the classic look keeps its four", async () => {
  const { paintChoices } = await app("preferences");
  const offered = () => [...$("f-tools").options].map((one) => one.value);
  const title = () => $("f-tools").closest(".set-row").querySelector(".set-title").textContent;
  inTheNewLook(() => {
    paintChoices();
    assert.deepEqual(offered(), ["all", "zen"]);
    assert.equal(title(), "messages of the agent");
  });
  paintChoices();
  assert.deepEqual(offered(), ["all", "failed", "none", "zen"]);
  assert.equal(title(), "tool calls in the chat");
});

test("the way the screen is drawn starts full here, so an untouched setting offers no way back", async () => {
  const { SETTING_DEFAULTS } = await app("settings-cards");
  assert.equal(SETTING_DEFAULTS["f-visual"](), "lean");
  inTheNewLook(() => assert.equal(SETTING_DEFAULTS["f-visual"](), "full"));
});

test("every shortcut in the list has a name a person reads", () => {
  for (const [, , actions] of ACTION_GROUPS) for (const action of actions) assert.ok(ACTION_NAMES[action], `${action} has no name`);
});
