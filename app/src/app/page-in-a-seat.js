import { driveAddressOfShelf, driveLearned, openArtifactTab, openBrowser, openWebPage, webOfSeat } from "./chat-and-panes.js";
import { openDraft } from "./draft-seat.js";
import { shelfHidden, st } from "./core.js";
import { closeShelf, pullShelf, shelfLinkTab, shelfOnScreen, shelfPickedProposal } from "./shelf.js";
import { shelfPageOf, shelfPaneIndex } from "./subagents-dock.js";

const SEAT_NAME_MAX = 40;

function nameForPage(slug, taken) {
  const base = slug.slice(0, SEAT_NAME_MAX).replace(/^-+|-+$/g, "") || "page";
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const tail = `-${n}`;
    const tried = `${base.slice(0, SEAT_NAME_MAX - tail.length)}${tail}`;
    if (!taken.has(tried)) return tried;
  }
  return `${base.slice(0, SEAT_NAME_MAX - 6)}-${Date.now().toString().slice(-4)}`;
}

function seatThatPublished(slug) {
  const onTheShelf = (st.shelf?.pages || []).find((one) => one.slug === slug)?.seat || "";
  const keptHere = (st.published || []).find((one) => one.slug === slug)?.session || "";
  const seat = onTheShelf || keptHere;
  if (!seat) return "";
  return (st.data?.sessions || []).some((s) => s.name === seat) ? seat : "";
}

function seatYouClickedFrom(asked) {
  const here = String(asked?.from || "");
  if (!here) return "";
  return (st.data?.sessions || []).some((s) => s.name === here) ? here : "";
}

function seatOfPage(slug) {
  const base = nameForPage(slug, new Set());
  const mine = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(-\\d+)?$`);
  for (const [name, web] of webOfSeat) {
    if (!mine.test(name)) continue;
    if ((web.tabs || []).some((t) => t.kind === "artifact" && t.slug === slug)) return name;
  }
  return "";
}

async function pageOnTheShelf(slug) {
  if (!st.shelf) await pullShelf(false);
  const here = shelfPageOf(slug);
  if (here) return here;
  await pullShelf(true);
  return shelfPageOf(slug);
}

function openPageOnTheDrive(asked) {
  const slug = String(asked?.slug || "");
  const tab = String(asked?.tab || "");
  const url = driveAddressOfShelf(slug, tab);
  if (!url) return null;
  const name = seatYouClickedFrom(asked) || seatThatPublished(slug) || openDraft().key;
  const landed = name ? openArtifactTab(name, { slug, tab }, 0) : null;
  if (landed) return landed;
  window.open(url, "_blank");
  return null;
}

async function openPageInASeat(asked) {
  const slug = String(asked?.slug || "");
  if (!slug) return;
  await driveLearned;
  if (shelfHidden()) return openPageOnTheDrive(asked);
  const page = await pageOnTheShelf(slug);
  if (!page) return window.hiveOpenShelf(asked);
  const wanted = String(asked?.tab || "");
  const version = Number(asked?.version) || 0;
  const proposal = shelfLinkTab(page, wanted) ? shelfPickedProposal(page, version) : null;
  if (proposal) return openProposalInASeat(page, proposal, asked);
  const index = shelfPaneIndex(page, wanted, version);
  if (!index) return window.hiveOpenShelf(asked);
  const already = seatThatPublished(slug) || seatOfPage(slug) || seatYouClickedFrom(asked);
  const name = already || openDraft().key;
  if (!name) return window.hiveOpenShelf(asked);
  const landed = openArtifactTab(name, { ...index, at: String(asked?.at || "") }, version);
  if (!landed) return window.hiveOpenShelf(asked);
  if (shelfOnScreen()) closeShelf();
  if (already && st.webChat !== name) openBrowser(name);
}

function openProposalInASeat(page, proposal, asked) {
  const name = seatThatPublished(page.slug) || seatOfPage(page.slug) || seatYouClickedFrom(asked) || openDraft().key;
  if (!name) return window.open(proposal.url, "_blank");
  if (shelfOnScreen()) closeShelf();
  openWebPage(name, proposal.url);
}

window.hiveOpenPage = openPageInASeat;

export { nameForPage, openPageInASeat, openPageOnTheDrive, pageOnTheShelf, seatOfPage, seatThatPublished, seatYouClickedFrom };
