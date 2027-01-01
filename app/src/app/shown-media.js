import { phrase } from "./core.js";
import { soundOf } from "./inline-sound.js";
import { learnFacts } from "./media-facts.js";
import { PLAY_MARK, mediaItem, mediaSrc, posterSrc } from "./media-face.js";
import { openMedia } from "./media-open.js";
import { whenNear } from "./when-near.js";

const SHAPES_KEPT = 200;
const AWAY_FROM_MARKS = /[\s()]/;

const shapes = new Map();

const shapeKey = (item) => `${item.where}|${item.path.startsWith("/") ? "" : item.seat}|${item.path}`;

const make = (tag, className, given = {}) => Object.assign(document.createElement(tag), { className }, given);

function takeShape(frame, shape) {
  frame.style.setProperty("--r", String(shape.width / shape.height));
  frame.style.setProperty("--w", `${shape.width}px`);
}

function learnShape(frame, item, width, height) {
  if (!width || !height) return;
  const key = shapeKey(item);
  shapes.delete(key);
  shapes.set(key, { width, height });
  if (shapes.size > SHAPES_KEPT) shapes.delete(shapes.keys().next().value);
  takeShape(frame, shapes.get(key));
}

function mark(el, item) {
  Object.assign(el.dataset, { kind: item.kind, path: item.path, name: item.name, where: item.where, seat: item.seat });
  return el;
}

const sourceOf = (says, path) => `![${says}](${AWAY_FROM_MARKS.test(path) ? `<${path}>` : path})`;

function pictureOf(src, says, { landed, lost, known }) {
  const picture = make("img", "ms-img", { alt: says, loading: known ? "eager" : "lazy", decoding: known ? "sync" : "async" });
  picture.addEventListener("load", () => landed(picture.naturalWidth, picture.naturalHeight), { once: true });
  picture.addEventListener("error", lost, { once: true });
  picture.src = src;
  return picture;
}

function openerOf(item, says) {
  const button = mark(make("button", "ms-open", { type: "button", title: item.name }), item);
  button.setAttribute("aria-label", `${says}, ${phrase("opens beside the chat")}`);
  button.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.detail) button.blur();
    openMedia(button, item);
  });
  return button;
}

const viewOf = (...inside) => {
  const view = make("span", "ms-view");
  view.append(...inside);
  return view;
};

const nameOf = (says) => make("span", "ms-name", { textContent: says });

function onlyThisPlays(played) {
  played.addEventListener("play", () => {
    for (const other of document.querySelectorAll(".ms :is(video, audio)")) if (other !== played && !other.paused) other.pause();
  });
}

function restWhenHidden(played, seen) {
  onlyThisPlays(played);
  if (typeof IntersectionObserver !== "function") return;
  new IntersectionObserver((rows) => {
    if (!rows.at(-1).isIntersecting && !seen.offsetParent) played.pause();
  }).observe(seen);
}

function filmOf(says, lost) {
  const film = make("video", "ms-view", { controls: true, preload: "metadata", playsInline: true });
  film.setAttribute("aria-label", says);
  film.addEventListener("error", lost, { once: true });
  restWhenHidden(film, film);
  return film;
}

function opensBeside(frame, item, says, { landed, lost }) {
  const button = openerOf(item, says);
  const view = viewOf();
  view.innerHTML = PLAY_MARK;
  button.append(view);
  if (item.kind === "audio") button.append(nameOf(says));
  frame.append(button);
  whenNear(frame, () => learnFacts(item).then((facts) => {
    if (facts.gone) return lost();
    landed(facts.width, facts.height);
    if (facts.poster && item.kind === "video") view.prepend(make("img", "ms-img", { alt: "", src: facts.poster }));
  }));
}

const FACES = {
  image(frame, item, says, given) {
    const button = openerOf(item, says);
    button.append(viewOf(pictureOf(mediaSrc(item), says, given)));
    frame.append(button);
  },
  pdf(frame, item, says, given) {
    const button = openerOf(item, says);
    button.append(viewOf(pictureOf(posterSrc(item), says, given)), nameOf(says));
    frame.append(button);
  },
  video(frame, item, says, { landed, lost }) {
    if (item.where === "cloud") return opensBeside(frame, item, says, { landed, lost });
    const player = filmOf(says, lost);
    frame.append(player);
    whenNear(frame, () => learnFacts(item).then((facts) => {
      if (facts.gone) return lost();
      landed(facts.width, facts.height);
      if (facts.poster) player.poster = facts.poster;
      player.src = mediaSrc(item);
    }));
  },
  audio(frame, item, says, { landed, lost }) {
    if (item.where === "cloud") return opensBeside(frame, item, says, { landed, lost });
    const { pill, audio } = soundOf(says);
    audio.addEventListener("error", lost, { once: true });
    restWhenHidden(audio, pill);
    frame.append(pill);
    whenNear(frame, () => { audio.src = mediaSrc(item); });
  }
};

function frameFor(link, e) {
  const item = mediaItem(link.dataset.path, { seat: e.name, where: e.where });
  const face = FACES[item.kind];
  if (!face) return null;
  const says = link.textContent.trim() || item.name;
  const frame = mark(make("span", "ms"), item);
  frame.dataset.mdCopy = sourceOf(says, item.path);
  const known = shapes.get(shapeKey(item));
  if (known) takeShape(frame, known);
  const lost = () => {
    Object.assign(link.dataset, { seat: item.seat, where: item.where });
    frame.replaceWith(link);
  };
  face(frame, item, says, { landed: (width, height) => learnShape(frame, item, width, height), lost, known: !!known });
  return frame;
}

function showInMessage(e, root) {
  for (const link of root.querySelectorAll("a.md-show[data-path]")) {
    if (link.closest("pre, table")) continue;
    const frame = frameFor(link, e);
    if (frame) link.replaceWith(frame);
  }
}

export { showInMessage };
