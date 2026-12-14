import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const finds = [];
const realFetch = globalThis.fetch;
const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
globalThis.fetch = (url, init) => {
  if (String(url).includes("/api/seats/find")) {
    finds.push(String(url));
    return Promise.resolve(answered({ q: "webhook", found: [{ name: "c", who: "agent", text: "o webhook da cadência devolve 503" }] }));
  }
  if (String(url).includes("/api/inbox/marks")) return Promise.resolve(answered({ ok: true, taken: [], settled: [], marks: {} }));
  return Promise.resolve(answered({ sessions: [] }));
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

const st = await state();
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
const mirror = await app("mirror");
const marks = await app("seat-marks");
const selection = await app("seat-selection");
const { keepDraft } = await app("kept-drafts");
const { hasDraft } = await app("draft-marks");

bootSolid();
document.body.classList.add("experience-raycast");
document.dispatchEvent(new CustomEvent("hive:experience", { detail: { experience: "raycast", was: "current" } }));

const seat = (name, extra = {}) => ({ name, title: `chat ${name}`, where: "local", state: "idle", kind: "chat", ...extra });

function lay(rules = {}) {
  st.LIMIT = 4;
  st.calmOn = false;
  st.team = { me: "jonas", devs: [] };
  st.data = {
    sessions: [
      seat("a", { trees: [{ repo: "api-acme", branch: "jonas/lote" }] }),
      seat("b", { state: "working", turnSince: new Date().toISOString(), trees: [{ repo: "api-acme" }] }),
      seat("c", { trees: [{ repo: "lead-engine" }] }),
      seat("d", { state: "needs", trees: [{ repo: "lead-engine" }] })
    ],
    spawning: [], archived: [], pod: { up: false, name: "" }, marks: {}, hub: "/hub"
  };
  st.prs = [{ session: "a", repo: "o/r", number: 812, title: "lote consignado", state: "open", url: "https://github.com/o/r/pull/812", key: "o/r#812" }];
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [{ id: "b0", ws: "w0", label: "", manual: true, keys: ["a", "b", "c", "d"] }];
  st.block = 0;
  st.focus = 0;
  st.open = null;
  st.seatsKnown = true;
  st.planeOn = false;
  st.mirrorDev = "";
  st.railQuery = "";
  st.railShows = "all";
  st.threadRules = { ...st.threadRules, workingSection: false, groupByProject: false, listClick: "main", ...rules };
  render();
}

const groups = () => mirror.railViewModel().groups;
const rowOf = (key) => groups().flatMap((g) => g.items).find((one) => one.key === key);
const click = (key, extra = {}) => {
  mirror.paintRail();
  const el = document.querySelector(`#rail-sessions .item[data-name="${key}"]`);
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...extra }));
};

lay();

test("⌘-click picks chats and ⇧-click picks the range, and the bar settles them all at once", () => {
  click("a", { metaKey: true, ctrlKey: true });
  click("c", { shiftKey: true });
  assert.deepEqual(selection.pickedKeys().sort(), ["a", "b", "c"]);
  assert.equal(rowOf("b").picked, true);
  const bar = mirror.railViewModel().selection;
  assert.equal(bar.count, 3);
  assert.deepEqual(bar.actions.map((one) => one.act), ["settle", "snooze", "pin", "archive", "erase"]);
  selection.runPicked("settle");
  assert.deepEqual(["a", "b", "c"].map((key) => marks.seatSection(key)), ["settled", "settled", "settled"]);
  assert.equal(mirror.railViewModel().selection, null, "the bar leaves once the action ran");
  marks.unsettleSeats(["a", "b", "c"]);
  render();
});

test("a plain click clears the picks and opens the chat, and Escape clears them too", () => {
  click(mirror.focusedSeat().name, { metaKey: true, ctrlKey: true });
  assert.equal(selection.pickedKeys().length, 1);
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(selection.pickedKeys().length, 0);
});

test("the chat open on screen counts when a selection starts, by ⌘-click or ⇧-click, and ⌘-click takes it back out", () => {
  mirror.paintRail();
  const [, here, next, last] = mirror.railKeys();
  st.open = here;
  click(next, { metaKey: true, ctrlKey: true });
  click(last, { metaKey: true, ctrlKey: true });
  assert.deepEqual(selection.pickedKeys().sort(), [here, next, last].sort());
  assert.equal(mirror.railViewModel().selection.count, 3, "the bar counts what the rail highlights");
  click(here, { metaKey: true, ctrlKey: true });
  assert.deepEqual(selection.pickedKeys().sort(), [next, last].sort(), "once a selection exists the open chat is a plain toggle");
  selection.clearPicks();
  click(last, { shiftKey: true });
  assert.deepEqual(selection.pickedKeys().sort(), [here, next, last].sort(), "the range starts at the open chat");
  selection.clearPicks();
  st.open = null;
  render();
});

test("with the Working section on, the chat at work keeps its place in its block and also shows in Working, at the foot", () => {
  lay({ workingSection: true });
  const all = groups();
  const working = all.find((g) => g.shelf === "working");
  assert.equal(working.fold.count, 1);
  assert.ok(all.find((g) => g.key === "b0").items.some((one) => one.key === "b"));
  lay();
});

test("grouped by project, the list is one folder per project, with a dot when a chat in it needs you", () => {
  lay({ groupByProject: true });
  const folders = groups().filter((g) => g.folder);
  assert.deepEqual(folders.map((g) => [g.label, g.fold.count, !!g.fold.needs]), [["api-acme", 2, false], ["lead-engine", 2, true]]);
  lay();
});

test("a busy project folder lists six chats with Show more and Show less, and the open chat always stays listed", () => {
  lay({ groupByProject: true });
  const many = ["e", "f", "g", "h", "i", "j", "k", "l", "m"].map((name) => seat(name, { trees: [{ repo: "lead-engine" }] }));
  st.data.sessions.push(...many);
  st.blocks[0].keys.push(...many.map((one) => one.name));
  render();
  const folder = () => groups().find((g) => g.folder === "lead-engine");
  assert.equal(folder().fold.count, 11);
  assert.equal(folder().items.length, 6);
  assert.equal(folder().more, "Show 5 more");
  mirror.paintRail();
  const more = () => document.querySelector('#rail-sessions [data-folder-more="lead-engine"]');
  assert.ok(more(), "the reveal row is drawn");
  more().click();
  assert.equal(folder().items.length, 11);
  assert.equal(folder().more, "Show less");
  mirror.paintRail();
  more().focus();
  more().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  assert.equal(folder().items.length, 6, "Enter on the reveal row folds it back");
  st.open = "m";
  const kept = folder();
  assert.deepEqual(kept.items.map((one) => one.key).slice(-1), ["m"], "the open chat past the six stays listed");
  assert.equal(kept.items.find((one) => one.key === "m").sel, true);
  assert.equal(kept.more, "Show 4 more");
  st.open = null;
  st.railQuery = "chat";
  assert.equal(folder().items.length, 11, "a search lists the whole folder");
  assert.equal(folder().more, "");
  st.railQuery = "";
  assert.equal(groups().find((g) => g.folder === "api-acme").more, "", "a short folder has no reveal row");
  lay();
});

test("a search in double quotes finds the chat whose title holds the phrase", () => {
  st.railQuery = "\"chat a\"";
  assert.ok(rowOf("a"), "the quotes are not part of what is searched");
  assert.equal(rowOf("a").parts.hit, "chat a");
  assert.equal(rowOf("b"), undefined);
  st.railQuery = "";
});

test("opening a found chat keeps the search, so the next match is one click away, and Escape still clears it", () => {
  mirror.openRailSearch();
  mirror.searchRail("chat");
  click("c");
  assert.equal(mirror.focusedSeat()?.name, "c");
  assert.equal(st.railQuery, "chat", "the query stays after a click");
  assert.equal(st.railSearching, true);
  st.railCursor = 0;
  mirror.openRailCursor();
  assert.equal(st.railQuery, "chat", "and after Enter");
  const input = document.getElementById("rail-q");
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(st.railQuery, "");
  assert.equal(st.railSearching, false);
  st.open = null;
  render();
});

test("the row shows its PR, which opens on a click, and a pen while a draft waits in the composer", () => {
  assert.deepEqual(rowOf("a").pr && { say: rowOf("a").pr.say, state: rowOf("a").pr.state }, { say: "#812", state: "open" });
  assert.match(rowOf("a").pr.list, /#812 lote consignado/);
  keepDraft("c", "falta revisar");
  assert.equal(hasDraft("c"), true);
  assert.equal(rowOf("c").draft, true);
  keepDraft("c", "");
});

test("the search finds a chat by its branch and by the words of its messages, and says why", async () => {
  st.railQuery = "jonas/lote";
  assert.equal(rowOf("a").why, "branch jonas/lote");
  st.railQuery = "webhook";
  mirror.railViewModel();
  for (const deadline = Date.now() + 5000; !finds.length && Date.now() < deadline;) {
    await new Promise((go) => setTimeout(go, 50));
  }
  await new Promise((go) => setTimeout(go, 0));
  assert.equal(finds.length, 1);
  assert.equal(rowOf("c").why, "Agent: o webhook da cadência devolve 503");
  assert.equal(rowOf("c").whyParts.hit, "webhook");
  st.railQuery = "";
});
