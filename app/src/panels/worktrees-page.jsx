import { For, Show } from "solid-js";
import { Glyph, Lost, Nothing } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

function Offer(props) {
  return (
    <div class="kp-set">
      <div class="kp-set-text"><b>{props.offer.title}</b><Show when={props.offer.said}><p>{props.offer.said}</p></Show></div>
      <Show when={props.offer.hours}>
        <select class="kp-select" aria-label={props.offer.hoursSay} data-wt-hours="1" onChange={(ev) => props.actions.drop(ev.currentTarget.value)}>
          <For each={props.offer.hours}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For>
        </select>
      </Show>
      <Show when={props.offer.go}><button type="button" class="cell-bt" data-wt-offer={props.offer.key} onClick={(ev) => props.actions.offer(props.offer.key, ev.currentTarget)}>{props.offer.go}</button></Show>
    </div>
  );
}

function Tree(props) {
  const r = () => props.row;
  return (
    <li class="kp-item" data-path={r().path}>
      <div class="kp-set-text"><b class={r().live ? "kp-tone" : undefined}>{r().head}</b><p title={r().path}>{r().said}</p></div>
      <span class="kp-state">{r().size}</span>
      <span class="kp-icons">
        <button type="button" class="cell-ib" aria-label={r().copySay} title={r().copySay} onClick={(ev) => props.actions.copy(ev.currentTarget, r().path)}><Glyph html={props.icons.copy} /></button>
        <button type="button" class="cell-ib" aria-label={r().dropSay} title={r().dropSay} disabled={r().busy} onClick={(ev) => props.actions.remove(r().path, ev.currentTarget)}><Glyph html={props.icons.drop} /></button>
      </span>
    </li>
  );
}

export function WorktreesPage(props) {
  const m = () => props.model;
  return (
    <div class="kp-col">
      <header class="kp-head"><h1>{m().title}</h1>
        <Show when={m().summary}><p>{m().summary}</p></Show>
        <Show when={!m().waiting && !m().lost}>
          <button type="button" class="cell-ib" classList={{ turning: m().measuring }} aria-label={m().againSay} title={m().againSay} onClick={() => props.actions.again()}><Glyph html={m().icons.again} /></button>
        </Show>
      </header>
      <Show when={m().waiting}><Waiting shape="rows" say={m().waiting} /></Show>
      <Show when={m().lost}><Lost lost={m().lost} again={() => props.actions.again()} /></Show>
      <Show when={m().empty}><Nothing empty={m().empty} /></Show>
      <Show when={m().offers.length}>
        <div class="kp-sets"><For each={m().offers}>{(offer) => <Offer offer={offer} actions={props.actions} />}</For></div>
        <input class="kp-search" type="search" spellcheck={false} autocomplete="off" placeholder={m().findSay} aria-label={m().findSay} value={m().query} onInput={(ev) => props.actions.search(ev.currentTarget.value)} />
        <For each={m().groups}>{(group) => (
          <section class="kp-part"><h2>{group.repo}<span>{group.said}</span></h2>
            <ul class="kp-items"><For each={group.rows}>{(row) => <Tree row={row} icons={m().icons} actions={props.actions} />}</For></ul>
          </section>
        )}</For>
        <Show when={m().none}><p class="kp-none">{m().none}</p></Show>
      </Show>
    </div>
  );
}
