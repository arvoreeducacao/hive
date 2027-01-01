import { phrase, st } from "./core.js";
import { extensionOf } from "./extensions.js";
import { lucide } from "./lucide.js";
import { sentence } from "./sentence.js";

const GROUP_SAYS = { "built-in": "Came with the Hive", hub: "From your team", personal: "Only yours" };

const WHO_SAYS = { "built-in": "It came with the Hive", hub: "From your team", personal: "It is only yours" };

const VIEW_SAYS = { installed: "On this computer", explore: "Explore" };

const said = (one, keys) => ({ ...one, ...Object.fromEntries(keys.filter((key) => one[key]).map((key) => [key, sentence(one[key])])) });

const properName = (line) => line.replace(/\bhive\b/g, "Hive");

const worries = (tone) => tone === "warn";

const initial = (title) => sentence(title.slice(0, 1));

function stateOf(one, status) {
  if (one?.missing?.length && !one.reserved && !one.changed && one.loaded) return phrase("Needs {keys} before it runs", { keys: one.missing.map((key) => one.settings?.[key]?.label || key).join(", ") });
  return sentence(status.replace(" — ", ": "));
}

function mine(row) {
  const one = extensionOf(row.key);
  return { ...row, mark: initial(row.title), worry: worries(row.tone), said: worries(row.tone) ? stateOf(one, row.status) : sentence(one?.description || phrase("this extension says nothing about itself")) };
}

function uninstallSays(one) {
  if (!one) return null;
  const confirm = one.confirm ? { ...said(one.confirm, ["title", "body", "forgetSay", "cancel", "go"]) } : null;
  return { ...one, title: phrase("Take it off this computer"), say: phrase("What it already did stays where it is."), go: phrase("Uninstall"), busySay: sentence(one.busySay), confirm };
}

function insideModel(detail) {
  if (!detail || !st.extensionInside) return null;
  const one = extensionOf(st.extensionOpen);
  return {
    ...detail, mark: initial(detail.title), worry: worries(detail.tone),
    who: worries(detail.tone) ? stateOf(one, detail.who) : phrase(WHO_SAYS[one?.origin] || WHO_SAYS.personal),
    problems: detail.problems.rows.map((text) => ({ key: text, text: sentence(text) })),
    overview: { description: sentence(detail.overview.description), rows: detail.overview.rows.map((row) => ({ ...said(row, ["label"]), key: row.label })) },
    fields: detail.settings.fields.map((field) => said(field, ["label", "description", "requiredSay"])),
    uninstall: uninstallSays(detail.settings.uninstall)
  };
}

const cardSays = (card) => said({ ...card, mark: initial(card.title), action: card.state === "newer" ? phrase("Needs a newer Hive") : card.action }, ["description", "action", "chip", "newerSay"]);

function storeSays(store) {
  if (!store) return null;
  const detail = store.detail ? { ...said(cardSays(store.detail), ["where"]), canCap: phrase("What it can do in your Hive"), can: store.detail.can.map((line) => sentence(properName(line))), trust: phrase("It runs inside the Hive, with the same reach the Hive has on your computer. If its code changes, the Hive asks you again.") } : null;
  const lost = store.trouble ? { title: phrase("The catalog did not load"), said: sentence(store.trouble), again: sentence(store.retry) } : null;
  return { ...said(store, ["searchSay", "loadingSay", "warning", "none"]), any: store.cards.length > 0 || !!store.query, cards: store.cards.map(cardSays), detail, lost };
}

function extensionsPageModel(model) {
  const groups = model.groups.filter((group) => group.rows.length).map((group) => ({ ...group, label: phrase(GROUP_SAYS[group.key]), rows: group.rows.map(mine) }));
  return {
    ...model, cell: true, groups, store: storeSays(model.store),
    icons: { back: lucide("arrowLeft") },
    detail: model.view === "explore" ? null : insideModel(model.detail),
    tabs: model.tabs.map((tab) => ({ ...tab, label: phrase(VIEW_SAYS[tab.key]) })),
    waiting: !st.extensionsRead && !model.trouble ? phrase("reading…") : "",
    lost: model.trouble ? { title: phrase("Could not read your extensions"), said: sentence(phrase(model.trouble)), again: phrase("Try again") } : null,
    empty: groups.length ? null : { title: phrase("No extension yet"), said: phrase("An extension adds something to your Hive. The ones the team made are in Explore."), go: phrase("Explore") },
    backSay: phrase("Extensions"), exploreSay: phrase("Explore"), aboutSay: phrase("About this extension"),
    againSay: phrase("Check again"), setupSay: phrase("Settings")
  };
}

export { extensionsPageModel };
