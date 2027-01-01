import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";
import { lucide } from "./app/lucide.js";
import { drawScene } from "./app/news-scene.js";
import { Raw } from "./raw.jsx";
import { mountView } from "./view.jsx";

const FADE_MS = 340;
const SEAL = '<svg viewBox="8 6 88 88" aria-hidden="true"><path d="M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="81.6" cy="70.6" r="9.5"/></svg>';

function Scene(props) {
  const [alive, setAlive] = createSignal(false);
  let ends = 0;
  createEffect(() => {
    clearTimeout(ends);
    if (props.on) setAlive(true);
    else ends = setTimeout(() => setAlive(false), FADE_MS);
  });
  onCleanup(() => clearTimeout(ends));
  return (
    <div class="nc-scene" classList={{ on: props.on }} aria-hidden="true">
      <Show when={props.slide.scene} fallback={<Raw html={SEAL} />}>
        <Show when={alive()}><div ref={(host) => drawScene(host, props.slide.scene, props.still)}></div></Show>
      </Show>
    </div>
  );
}

function NewsCard(props) {
  const [at, setAt] = createSignal(0);
  const [kept, setKept] = createSignal(false);
  const [wide, setWide] = createSignal(false);
  const many = () => props.model.slides.length;
  const show = (next) => setAt((next + many()) % many());
  const pick = (next) => { setKept(true); show(next); };
  createEffect(() => {
    if (!props.model.open) return;
    setAt(0);
    setKept(false);
    setWide(false);
  });
  createEffect(() => { if (at() >= many()) setAt(0); });
  createEffect(() => { if (props.model.open) props.shown(props.model.slides[at()]?.key); });
  const arrows = (ev) => {
    if (many() < 2 || (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft")) return;
    ev.preventDefault();
    ev.stopPropagation();
    pick(at() + (ev.key === "ArrowRight" ? 1 : -1));
  };
  return (
    <div class="nc-skin" classList={{ plain: props.model.plain }} onKeyDown={arrows}>
      <div class="nc-pic">
        <div class="nc-dusk"></div>
        <For each={props.model.slides}>{(slide, i) => <Scene slide={slide} still={props.model.still} on={props.model.open && at() === i()} />}</For>
      </div>
      <Show when={many() > 1}>
        <div class="nc-bars nc-rise" style={{ "--i": 0 }} role="tablist" aria-label={props.model.news}>
          <For each={props.model.slides}>{(slide, i) => (
            <button
              type="button"
              role="tab"
              aria-label={slide.title}
              aria-selected={at() === i() ? "true" : "false"}
              classList={{ past: i() < at(), now: at() === i(), kept: kept() || props.model.still }}
              onClick={() => pick(i())}
              onAnimationEnd={() => { if (props.model.open && !kept()) show(at() + 1); }}
            ><span></span></button>
          )}</For>
        </div>
      </Show>
      <div class="nc-words nc-rise" style={{ "--i": 1 }}>
        <For each={props.model.slides}>{(slide, i) => (
          <div classList={{ on: at() === i() }} aria-hidden={at() === i() ? undefined : "true"}><h3>{slide.title}</h3><p>{slide.text}</p></div>
        )}</For>
      </div>
      <Show when={props.model.more}>
        <button type="button" class="nc-more nc-rise" style={{ "--i": 2 }} aria-expanded={wide() ? "true" : "false"} onClick={() => setWide(!wide())}>
          {props.model.more}<Raw html={lucide("chevronDown")} />
        </button>
      </Show>
      <div class="nc-rest" classList={{ open: wide() || props.model.plain }} inert={!(wide() || props.model.plain)}>
        <ul><For each={props.model.rest}>{(note) => <li>{note.text}</li>}</For></ul>
      </div>
      <Show when={props.model.why}>{(why) => <p class="nc-why" role="alert"><b>{why().lead}</b><span>{why().said}</span></p>}</Show>
      <div class="nc-foot nc-rise" style={{ "--i": 3 }}>
        <button type="button" class="nc-go" classList={{ run: props.model.busy }} disabled={props.model.busy} style={{ "--p": props.model.share }} onClick={() => props.act()}><i aria-hidden="true"></i><span>{props.model.go}</span></button>
        <p>{props.model.how}<small>{props.model.about}</small></p>
      </div>
    </div>
  );
}

export function mountNewsCard(host, extras = {}) {
  return mountView(host, NewsCard, { key: "news-card", open: false, still: false, slides: [], plain: false, rest: [], more: "", news: "", why: null, go: "", busy: false, share: 0, how: "", about: "" }, extras);
}
