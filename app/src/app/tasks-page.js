import { personFaceHtml, personLabel } from "./bond-words.js";
import { LABEL, phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { sentence } from "./sentence.js";
import { NO_ANSWER, addsTo, clock, composerModel, groupOf, plainTasksModel, tasksArePersonal, tasksUi as ui } from "./tasks.js";

const LIST_ICONS = { mine: "listChecks", withMe: "inbox", team: "users", done: "check" };

const LIST_FACTS = { team: "Everyone who uses the Hive sees these.", done: "The last 14 days." };

const taskOf = (id) => st.tasks.list.find((one) => one.id === id);

const isMine = (task) => task.owner === st.tasks.me;

const liveChat = (name) => (st.data?.sessions || []).find((one) => one.name === name);

const chatTitle = (name) => liveChat(name)?.title || name;

function seatSaid(task) {
  if (!task.seat) return null;
  const live = liveChat(task.seat);
  const state = live ? live.state || "idle" : "";
  return { name: task.seat, title: chatTitle(task.seat), live: !!live, state: state || "idle", say: live ? sentence(phrase(LABEL[state] || state)) : phrase("Closed") };
}

function sharedWith(task) {
  if (task.who === "team") return phrase("Team");
  if (task.who === "group") return groupOf(task.group)?.name || "";
  if (task.who === "people" && isMine(task)) return phrase("With {who}", { who: (task.people || []).map(personLabel).join(", ") });
  return "";
}

function origin(task) {
  if (!isMine(task)) return personLabel(task.owner);
  return task.from ? phrase("From the chat {chat}", { chat: chatTitle(task.from) }) : "";
}

function rowModel(row) {
  const task = taskOf(row.key);
  return {
    key: row.key, text: row.text, done: row.done, canCheck: row.canCheck, checkSay: sentence(row.checkSay),
    said: [origin(task), ui.section === task.who || ui.section === `group:${task.group}` ? "" : sharedWith(task), sentence(clock(task.doneAt || task.at))].filter(Boolean).join(" · "),
    talk: row.talk, hot: row.talkHot, links: row.links, seat: seatSaid(task),
    goSay: row.act?.kind === "openChat" ? phrase("See the chat") : "", startSay: row.act?.kind === "start" ? phrase("Start a chat") : ""
  };
}

const faceOf = (one) => (one.agent ? "" : personFaceHtml(one.who));

function detailModel(detail) {
  const task = taskOf(detail.key);
  const seat = seatSaid(task);
  const several = detail.mine && detail.whoOptions.length > 1;
  return {
    key: detail.key, title: detail.text, done: !!task.done, canCheck: detail.mine, checkSay: task.done ? phrase("Open it again") : phrase("Mark done"),
    back: sentence(detail.back),
    facts: [origin(task), task.done ? phrase("Done {when}", { when: clock(task.doneAt || task.at) }) : sentence(clock(task.at))].filter(Boolean).join(" · "),
    who: several || !detail.mine ? {
      say: phrase("Who sees it"), hint: sentence(detail.whoHint), value: detail.mine ? "" : sharedWith(task) || phrase("Shared with you"),
      options: several ? detail.whoOptions.map((one) => ({ ...one, say: sentence(one.say) })) : null,
      people: several && detail.who === "people" ? detail.people.map((one) => ({ key: one.key, say: personLabel(one.key), on: one.on, face: personFaceHtml(one.key) })) : null,
      nobody: sentence(detail.nobody),
      groups: several && detail.who === "group" ? detail.groups : null
    } : null,
    chat: seat || detail.startSay ? { say: phrase("The chat on it"), seat, none: phrase("No chat on it yet"), openSay: seat?.live ? phrase("See the chat") : "", startSay: detail.startSay ? phrase("Start a chat") : "" } : null,
    hand: detail.handTo ? { say: phrase("Hand it to a chat"), pick: phrase("Pick an open chat"), go: phrase("Hand over"), ready: detail.handTo.ready, seats: detail.handTo.seats.map((one) => ({ ...one, say: chatTitle(one.key) })) } : null,
    links: detail.links.length ? { say: phrase("Came back"), rows: detail.links } : null,
    talkSay: phrase("Comments"), quiet: phrase("No comments yet"),
    comments: detail.comments.map((one, at) => ({ key: one.key, who: one.agent ? chatTitle(one.who) : one.who === phrase("you") ? phrase("You") : personLabel(one.who), agent: one.agent, when: one.when, parts: one.parts, face: faceOf(task.comments[at]) })),
    removeSay: detail.removeSay ? phrase("Remove") : ""
  };
}

function formModel(form) {
  const raw = ui.form;
  const mode = form.modes.find((one) => one.on)?.key;
  return {
    title: form.title, nameSay: phrase("Name"), name: form.name, mode,
    pictureSay: phrase("Picture"),
    modes: [["icon", "Icon"], ["image", "Photo"], ["letter", "First letter"]].map(([key, say]) => ({ key, say: phrase(say), on: key === mode })),
    imageSrc: form.imageSrc, pickSay: form.imageSrc ? phrase("Pick another") : phrase("Pick a photo"), pickHint: phrase("PNG, JPG or WebP, up to 200 KB"),
    icons: form.icons, colours: form.colours, letter: form.letter, letterColour: form.letterColour,
    membersSay: phrase("Who is in it"), members: form.members.map((one) => ({ key: one.key, say: one.key === st.tasks.me ? phrase("You") : personLabel(one.key), on: one.on, face: personFaceHtml(one.key) })),
    warn: phrase("The whole team sees that the group exists. Only the people in it see its tasks."),
    cancelSay: phrase("Cancel"), saveSay: raw.id ? phrase("Save") : phrase("Create group")
  };
}

function emptyModel(base) {
  if (ui.query.trim()) return { title: phrase("Nothing matches."), said: "" };
  return { title: base.empty.head.replace(/\.$/, ""), said: base.empty.say };
}

const writesIn = (section) => section === "mine" || section === "team" || section.startsWith("group:");

function tasksPageModel() {
  const base = plainTasksModel();
  const personal = tasksArePersonal();
  const waiting = !st.tasks.at && !ui.lost;
  const nameless = /HIVE_DEV/.test(ui.lost);
  const lists = base.nav.filter((one) => !personal || one.key === "mine" || one.key === "done" || one.n).map((one) => ({ key: one.key, say: one.say, n: one.n || "", hot: one.hot, on: one.on, icon: lucide(LIST_ICONS[one.key]) }));
  const view = waiting ? "wait" : ui.lost ? "lost" : base.view;
  const group = base.groupHead;
  return {
    key: "tasks", cell: true, title: phrase("Tasks"), view, ready: !waiting && !ui.lost,
    icons: { x: lucide("x"), back: lucide("arrowLeft"), plus: lucide("plus"), check: lucide("check"), chat: lucide("message"), begin: lucide("messagePlus") }, closeSay: phrase("Close"),
    search: { say: phrase("Search the tasks"), value: ui.query },
    lists, groupsSay: phrase("Groups"), groups: base.groups.map((one) => ({ ...one, n: one.n || "" })),
    newGroup: personal ? null : { say: phrase("New group"), on: base.newGroupOn },
    peopleSay: phrase("People"), people: base.people.map((one) => ({ key: one.key, say: personLabel(one.key), n: one.n || "", on: one.on, face: personFaceHtml(one.key) })),
    waitSay: phrase("Loading the tasks"),
    lost: ui.lost ? nameless
      ? { title: phrase("This Hive does not know your name yet"), said: phrase("Set HIVE_DEV with your name and open the Hive again."), again: phrase("Try again") }
      : { title: phrase("The tasks did not load"), said: ui.lost === NO_ANSWER ? phrase("The Hive did not answer. Try again in a moment.") : sentence(ui.lost), again: phrase("Try again") } : null,
    told: ui.note && !ui.lost ? { say: ui.note === NO_ANSWER ? phrase("The Hive did not answer. Try again in a moment.") : sentence(ui.note), bad: ui.noteBad } : null,
    head: {
      title: group ? group.name : ui.section.startsWith("dev:") ? personLabel(ui.section.slice(4)) : base.title,
      facts: group ? sentence(group.meta) : phrase(LIST_FACTS[ui.section] || ""),
      group: group ? { key: group.key, icon: group.icon, editSay: phrase("Edit") } : null
    },
    rows: view === "list" ? base.rows.map(rowModel) : [],
    empty: view === "list" && !base.rows.length ? emptyModel(base) : null,
    detail: view === "detail" ? detailModel(base.detail) : null,
    form: view === "form" ? formModel(base.form) : null,
    composer: view === "detail" ? { kind: "comment", placeholder: phrase("Write a comment, @ calls someone"), send: phrase("Comment"), who: null }
      : view === "list" && writesIn(ui.section) ? { kind: "add", placeholder: phrase("Write a task"), send: phrase("Add"), who: whoPicks(base) } : null,
    busy: ui.busy, mention: mentionOf(base.foot.mention), confirm: confirmOf(ui.confirm)
  };
}

function whoPicks(base) {
  const options = composerModel(base).options;
  return options.length > 1 ? { say: phrase("Who sees it"), options: options.map((one) => ({ ...one, say: one.key.startsWith("group:") ? one.say : sentence(one.say), on: one.key === addsTo() })) } : null;
}

function mentionOf(mention) {
  if (!mention) return null;
  return {
    say: phrase("Who to call"),
    items: [...mention.people, ...mention.chats].map((one) => ({ key: one.key, kind: one.kind, on: one.on, face: one.kind === "person" ? personFaceHtml(one.name) : "", name: one.kind === "person" ? personLabel(one.name) : chatTitle(one.name), sub: one.kind === "chat" ? sentence(phrase("chat")) : sentence(one.sub) }))
  };
}

function confirmOf(confirm) {
  if (!confirm) return null;
  const who = confirm.outsiders.map(personLabel).join(", ");
  return { say: phrase("{who} does not see this task.", { who }), shareSay: confirm.canShare ? phrase("Share and comment") : "", justSay: phrase("Just comment"), cancelSay: phrase("Cancel") };
}

export { tasksPageModel };
