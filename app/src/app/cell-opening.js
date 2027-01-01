import { cellOn } from "./cell-on.js";
import { paintHooks, phrase, st } from "./core.js";
import { faceOfLink, linksIn } from "./link-face.js";
import { mediaName, splitMedia } from "./media-face.js";

const KEPT_MS = 90_000;

const LEAVE_MS = 120;

const SLOW_MS = 10_000;

const kept = new Map();

const firstWords = new Map();

function withoutLinks(line) {
  const links = linksIn(line);
  if (!links.length) return line.trim();
  const words = links.reduceRight((said, one) => `${said.slice(0, one.start)} ${said.slice(one.end)}`, line).replace(/\s+/g, " ").trim();
  return words || faceOfLink(links[0].url)?.label || line.trim();
}

function titleOf(said) {
  const { paths, text } = splitMedia(said);
  return text.replace(/\[Image #\d+\] ?/g, "").split("\n").map(withoutLinks).find(Boolean) || mediaName(paths[0] || "");
}

const fieldOf = (held) => held.host.querySelector(".sv-composer textarea");

export const openingSays = (at, now = Date.now()) => (now - at < SLOW_MS ? phrase("Opening the chat") : phrase("Still opening, this is taking longer than usual"));

function paintSays(held) {
  const line = held.host.querySelector(".cell-opening-say");
  const says = openingSays(held.at);
  if (line && line.textContent !== says) line.textContent = says;
}

function followKeyboard(held) {
  held.typing = held.host.contains(document.activeElement);
  held.host.addEventListener("focusin", () => { held.typing = true; });
  held.host.addEventListener("focusout", (ev) => { if (ev.relatedTarget && !held.host.contains(ev.relatedTarget)) held.typing = false; });
}

export function keepOpening(keys, host, said, hands = {}) {
  if (!cellOn()) return;
  const held = { host, hands, quiet: !!hands.quiet, key: keys[0], title: titleOf(said), at: hands.at || Date.now(), aliveAt: 0, seen: false, watch: null, slow: null };
  followKeyboard(held);
  held.slow = setTimeout(() => paintSays(held), Math.max(0, held.at + SLOW_MS - Date.now()));
  held.slow?.unref?.();
  for (const key of keys.filter(Boolean)) kept.set(key, held);
  for (const key of keys.filter(Boolean)) if (held.title && !held.quiet) firstWords.set(key.replace(/^job:/, ""), held.title);
}

const spelled = (name) => {
  const words = String(name || "").replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function firstWordsOf(s) {
  if (!cellOn() || !s?.name || (s.title && s.title !== s.name)) return "";
  return firstWords.get(s.name) || (s.naming ? "" : spelled(s.name));
}

const undress = (held, stays) => {
  const tile = held.host.closest?.(".tile");
  if (tile && tile !== stays) tile.classList.remove("opening");
};

const namesOf = (held) => [...kept].filter(([, one]) => one === held).map(([key]) => key);

function forget(held) {
  for (const key of namesOf(held)) kept.delete(key);
  clearTimeout(held.slow);
  held.watch?.disconnect();
  undress(held);
}

function letGo(held, still, name) {
  forget(held);
  held.hands.landed?.(name);
  if (still || !held.host.isConnected) return void held.host.remove();
  held.host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE_MS, easing: "ease-out" }).finished.finally(() => held.host.remove());
}

function giveBack(held, why) {
  forget(held);
  held.host.classList.remove("cell-opening");
  if (held.hands.failed) return held.hands.failed(why);
  held.host.remove();
}

export function dropOpening(name) {
  const held = kept.get(name);
  if (!held) return;
  forget(held);
  held.host.remove();
}

function sweepOpenings() {
  if (!kept.size || !st.seatsKnown) return;
  const alive = new Set(st.data.sessions.map((one) => one.name));
  const jobs = new Map((st.data.spawning || []).map((job) => [`job:${job.id}`, job]));
  for (const held of new Set(kept.values())) {
    const job = jobs.get(held.key);
    if (job?.error) {
      giveBack(held, job.error);
      continue;
    }
    if (job) {
      held.seen = true;
      if (job.name && !kept.has(job.name)) kept.set(job.name, held);
      continue;
    }
    const born = namesOf(held).find((name) => alive.has(name));
    if (born && held.quiet) letGo(held, true, born);
    if (held.aliveAt || born) continue;
    if (held.seen || !held.hands.waiting?.()) giveBack(held, "");
  }
}

paintHooks.push(sweepOpenings);

const answered = (el, host) => [...el.querySelectorAll(".sv-user")].some((one) => !host.contains(one));

function moveInto(held, el, well) {
  const field = fieldOf(held);
  const caret = field ? [field.selectionStart, field.selectionEnd] : null;
  const typing = held.typing;
  well.append(held.host);
  if (typing && field) {
    field.focus({ preventScroll: true });
    field.setSelectionRange(...caret);
  }
  held.watch?.disconnect();
  held.watch = new MutationObserver(() => { if (answered(el, held.host)) letGo(held, false, held.name); });
  held.watch.observe(well, { childList: true, subtree: true });
}

export function dressOpening(el, it) {
  if (!kept.size) return;
  const held = kept.get(it.key) || kept.get(it.name);
  if (!held || held.quiet) return;
  held.name = it.name;
  if (it.kind !== "job") held.aliveAt ||= Date.now();
  const well = el.querySelector(".well");
  if (!well || (held.aliveAt && Date.now() - held.aliveAt > KEPT_MS)) return letGo(held, true, it.name);
  if (answered(el, held.host)) return letGo(held, false, it.name);
  held.host.classList.add("cell-opening");
  undress(held, el);
  el.classList.add("opening");
  if (held.host.parentElement !== well) moveInto(held, el, well);
  paintSays(held);
  const name = el.querySelector(".t-name");
  if (it.kind === "job" && name && held.title) name.textContent = held.title;
}

export const openingField = (key) => {
  const held = kept.get(key);
  return held && !held.quiet ? fieldOf(held) : null;
};

export const isOpening = (el) => !!el.querySelector(".cell-opening");
