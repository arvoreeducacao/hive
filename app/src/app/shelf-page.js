import { personLabel } from "./bond-words.js";
import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { sentence } from "./sentence.js";
import { SHELF_BANDS, openedPage, pageChromeModel, shelfBandOf, shelfBandShut, shelfFiltersWindowModel, shelfRows, shelfVersionsOf, shelfViewModel } from "./shelf.js";
import { clock } from "./tasks.js";

const stateSay = (state, say) => (state === "in-review" ? phrase("In review") : sentence(say));

const said = (page) => [page.owner && personLabel(page.owner), page.at && sentence(clock(page.at))].filter(Boolean).join(" · ");

function bandsOf(rows) {
  return SHELF_BANDS.map((band) => ({ band, own: rows.filter((page) => shelfBandOf(page) === band) })).filter(({ own }) => own.length).map(({ band, own }) => {
    const shut = shelfBandShut(band);
    return {
      key: band.key, open: !shut, say: sentence(phrase(band.say)), n: own.length,
      rows: shut ? [] : own.map((page) => ({ key: page.slug, title: page.title || page.slug, said: said(page), on: page.slug === st.shelfOpen }))
    };
  });
}

function answered(error) {
  return error === phrase("could not reach the server") ? phrase("The Hive did not answer. Try again in a moment.") : sentence(error);
}

function talkOf(talk) {
  const all = st.shelfTalk.comments;
  const to = all.find((one) => one.id === st.shelfTalk.draftRe);
  return {
    ...talk, title: sentence(talk.title), pinSay: sentence(talk.pinSay), againSay: sentence(talk.againSay), hint: sentence(talk.hint), ctx: to ? phrase("Answering {who}", { who: to.who ? personLabel(to.who) : phrase("someone") }) : sentence(talk.ctx),
    dropSay: sentence(talk.dropSay), placeholder: phrase("Write a comment"), note: answered(talk.note), sendSay: phrase("Comment"), blank: phrase("No comments yet"), closeSay: phrase("Close the comments"),
    items: talk.items.map((one) => {
      const raw = all.find((other) => other.id === one.id);
      return {
        ...one, who: raw?.who ? personLabel(raw.who) : sentence(one.who), when: raw ? [sentence(clock(raw.at)), raw.v ? `v${raw.v}` : "", raw.pin?.name].filter(Boolean).join(" · ") : one.when, replySay: sentence(one.replySay), settleSay: raw?.done ? phrase("Open it again") : phrase("Mark as solved"),
        by: raw?.done ? phrase("Solved by {who}", { who: raw.doneBy ? personLabel(raw.doneBy) : one.who }) : ""
      };
    })
  };
}

function openModel(page) {
  if (!page) return null;
  const view = shelfViewModel();
  const { model } = pageChromeModel(page, st.shelfTab, st.shelfVersion);
  const kept = shelfVersionsOf(page, model.tabs.find((one) => one.on)?.key);
  const versions = model.versions.length > 1 ? model.versions.map((one) => ({ n: one.n, on: one.on, say: [phrase("Version {n}", { n: one.n }), sentence(clock(kept.find((version) => version.n === one.n)?.at))].filter(Boolean).join(" · ") })) : model.proposals;
  const count = view.talk.count;
  return {
    key: page.slug, title: view.title, facts: [said(page), stateSay(view.lab.state, view.lab.say)].filter(Boolean).join(" · "), lead: page.description || "", link: /^https?:/.test(page.url || "") ? { href: page.url, say: page.url.replace(/^https?:\/\//, "") } : null,
    tabs: model.tabs.length > 1 ? model.tabs.map((one) => ({ key: one.name, say: sentence(one.name), on: one.on })) : [],
    tabsSay: phrase("Parts of the page"), versions, versionSay: phrase("Version"),
    frame: view.frame, web: view.web, frameSay: page.title || page.slug,
    talk: talkOf(view.talk), talkSay: count ? phrase("Comments ({n})", { n: count }) : phrase("Comments"),
    seatSay: phrase("Open in a chat"), copySay: phrase("Copy link"), githubSay: view.github ? phrase("See on GitHub") : "", wideSay: phrase("Full screen"), narrowSay: phrase("Leave full screen")
  };
}

const NO_REPO = /^no shelf repo yet/i;

function wholeModel() {
  if (!st.shelf) return { kind: "wait" };
  if (st.shelf.error && !NO_REPO.test(st.shelf.error)) return { kind: "lost", lost: { title: phrase("The shelf did not load"), said: answered(st.shelf.error), again: phrase("Try again") } };
  if (st.shelf.error || !st.shelf.repo) return { kind: "none", empty: { title: phrase("The shelf has no place to keep the pages yet"), said: phrase("Put the address of a private repository under “shelf” in the Hive's config file. Each page a chat publishes stays there.") } };
  if (!(st.shelf.pages || []).length) return { kind: "none", empty: { title: phrase("Nothing on the shelf yet"), said: phrase("Ask a chat to publish a page and it shows up here for the team.") } };
  return { kind: "pages" };
}

function shelfPageModel() {
  const whole = wholeModel();
  const pages = st.shelf?.pages || [];
  const rows = shelfRows();
  const open = whole.kind === "pages" ? openModel(openedPage()) : null;
  return {
    ...whole, title: phrase("Shelf"), waitSay: phrase("Loading the shelf"),
    icons: { talk: lucide("message"), seat: lucide("messagePlus"), copy: lucide("copy"), github: lucide("external"), wide: lucide("maximize"), narrow: lucide("minimize"), x: lucide("x"), pin: lucide("pin"), again: lucide("refresh") },
    search: { say: phrase("Search the shelf"), value: st.shelfQuery },
    filterSay: phrase("Which pages"), filters: shelfFiltersWindowModel(pages).chips.filter((one) => one.n || one.on || one.key.startsWith("who:")).map((one) => ({ key: one.key, on: one.on, say: `${stateSay(one.key.replace("state:", ""), one.say)} (${one.n})` })),
    bands: whole.kind === "pages" ? bandsOf(rows) : [], none: whole.kind === "pages" && !rows.length ? phrase("Nothing matches.") : "",
    open, pickSay: phrase("Pick a page at the side")
  };
}

export { shelfPageModel };
