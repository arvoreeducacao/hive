import { For, Show, createEffect } from "solid-js";
import { ARCHIVED_ICONS as ICONS } from "../app/archived-page.js";
import { mountView } from "../view.jsx";
import { Ico, Lit, Read, searchKeys } from "./history-place.jsx";
import { Waiting } from "./waiting.jsx";

function Row(props) {
  let mine;
  createEffect(() => { if (props.row.on) mine?.scrollIntoView?.({ block: "nearest" }); });
  return (
    <div class="ar-row">
      <button type="button" class="hs-row" ref={mine} data-chat={props.row.key} aria-current={props.row.on ? "true" : undefined} onClick={() => props.actions.pick(props.row.key)} onDblClick={() => props.actions.resume()}>
        <span class="rc-dot" aria-hidden="true"></span>
        <span class="hs-name"><Lit parts={props.row.title} /></span>
        <span class="hs-when">{props.row.when}</span>
      </button>
      <input type="checkbox" class="kp-check" aria-label={props.row.pickSay} checked={props.row.picked} onChange={(ev) => props.actions.check(props.row.key, ev.currentTarget.checked)} />
    </div>
  );
}

function List(props) {
  return (
    <nav class="hs-list" classList={{ choosing: !!props.model.bar }} aria-label={props.words.list}>
      <Show when={!props.model.waiting} fallback={<Waiting shape="list" say={props.words.loadingList} />}>
        <For each={props.model.groups}>{(group) => (
          <section>
            <Show when={group.say}><h4>{group.say}</h4></Show>
            <For each={group.rows}>{(row) => <Row row={row} actions={props.actions} />}</For>
          </section>
        )}</For>
      </Show>
    </nav>
  );
}

const Blank = (props) => (
  <Show when={props.model.none} fallback={<><header class="hs-head"><Waiting shape="head" say={props.words.loadingChat} /></header><div class="hs-scroll"><div class="hs-talk"><Waiting shape="talk" say={props.words.loadingChat} /></div></div></>}>
    <p class="hs-blank">{props.model.none}</p>
  </Show>
);

function ArchivedPage(props) {
  const m = () => props.model;
  const erase = (ev, keys) => props.actions.erase(keys, ev.currentTarget.getBoundingClientRect());
  return (
    <Show when={m().words}>{(words) => (
      <div class="hs">
        <h2>{words().title}</h2>
        <div class="hs-find"><Ico html={ICONS.search} /><input id="ar-search" type="text" autocomplete="off" spellcheck={false} aria-label={words().searchSay} placeholder={words().search} value={m().query} onInput={(ev) => props.actions.search(ev.currentTarget.value)} onKeyDown={(ev) => searchKeys(ev, props.actions)} /></div>
        <List model={m()} words={words()} actions={props.actions} />
        <Show when={m().bar}>
          <div class="ar-bar" role="toolbar" aria-label={m().bar.say}><span>{m().bar.say}</span>
            <button type="button" class="cell-bt" data-erase-picked onClick={(ev) => erase(ev, m().bar.keys)}>{words().erase}</button>
            <button type="button" class="cell-bt txt" onClick={() => props.actions.clear()}>{words().clear}</button></div>
        </Show>
        <main class="hs-sheet">
          <Show when={m().read} fallback={<Blank model={m()} words={words()} />}>
            <Read read={m().read} words={words()} actions={props.actions}>
              <button type="button" class="cell-bt txt" data-erase-one disabled={m().read.busy} onClick={(ev) => erase(ev, [m().read.key])}>{words().erase}</button>
            </Read>
          </Show>
        </main>
      </div>
    )}</Show>
  );
}

export const mountArchivedPage = (host, extras) => mountView(host, ArchivedPage, { words: null }, extras);
