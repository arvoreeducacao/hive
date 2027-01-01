import { For, Show } from "solid-js";
import { mountView } from "../view.jsx";
import { MemoriesPage } from "./memories-page.jsx";

function SearchIcon() {
  return <svg class="mem-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>;
}

function Top(props) {
  const h = () => props.head;
  return (
    <header class="mem-top">
      <h2 class="mem-title">{h().title}</h2>
      <span class="mem-grow" />
      <Show when={h().key}><kbd class="mem-key">{h().key}</kbd></Show>
      <button class="ghost" id="mem-close" onClick={() => props.actions.close()}>{h().closeSay} <kbd>esc</kbd></button>
    </header>
  );
}

function Search(props) {
  return (
    <label class="mem-search">
      <SearchIcon />
      <input data-mem-search spellcheck="false" autocomplete="off" placeholder={props.search.placeholder} aria-label={props.search.placeholder}
        value={props.search.value} onInput={(ev) => props.onInput(ev.currentTarget.value)} />
    </label>
  );
}

function Blocked(props) {
  return (
    <div class="mem-states">
      <div class="mem-card" data-mem-state="blocked" role="status">
        <div class="mem-ct">{props.blocked.head}</div>
        <Show when={props.blocked.say}><p class="mem-p">{props.blocked.say}</p></Show>
        <button type="button" class="mem-btn" onClick={() => props.actions.retry()}>{props.blocked.retry}</button>
      </div>
    </div>
  );
}

function Empty(props) {
  return (
    <div class="mem-card mem-empty" data-mem-state="empty">
      <div class="mem-ct">{props.empty.head}</div>
      <p class="mem-p">{props.empty.say}</p>
      <Show when={props.empty.button}><button type="button" class="mem-btn" data-mem-all onClick={() => props.actions.all()}>{props.empty.button}</button></Show>
    </div>
  );
}

function Notices(props) {
  return (
    <>
      <Show when={props.error}>
        <div class="mem-err" role="alert" data-mem-error>
          <b>{props.error}</b>
          <button type="button" class="mem-link" onClick={() => props.actions.dismiss()}>×</button>
        </div>
      </Show>
      <Show when={props.undo}>
        <div class="mem-notice-bar" role="status" data-mem-undo-bar>
          <span>{props.undo.say}</span>
          <button type="button" class="mem-link" data-mem-undo onClick={() => props.actions.undo()}>{props.undo.undoSay}</button>
        </div>
      </Show>
    </>
  );
}

function MineRow(props) {
  const r = () => props.row;
  return (
    <button type="button" class="mem-row" role="option" data-memory={r().id} aria-selected={r().here ? "true" : "false"} onClick={() => props.actions.pick(r().id)}>
      <span class="mem-t">{r().name}</span>
      <span class="mem-sn">{r().description}</span>
      <Show when={r().project}><span class="mem-meta"><span>{r().project}</span></span></Show>
    </button>
  );
}

function MineDetail(props) {
  const d = () => props.detail;
  return (
    <article class="mem-detail" data-mem-detail={d().id}>
      <div class="mem-crumb">{d().crumb}</div>
      <h3 class="mem-dt">{d().title}</h3>
      <Show when={d().description}><p class="mem-desc">{d().description}</p></Show>
      <Show when={d().html} fallback={<div class="mem-body"><div class="mem-sk" /></div>}>
        <div class="mem-body md" innerHTML={d().html} />
      </Show>
      <div class="mem-act">
        <button type="button" class="mem-btn warn" data-mem-delete disabled={d().busy} onClick={() => props.actions.remove(d().id)}>{d().deleteSay}</button>
      </div>
    </article>
  );
}

function Mine(props) {
  const m = () => props.mine;
  return (
    <div class="mem-wrap">
      <aside class="mem-side" aria-label={m().projectsSay}>
        <div class="mem-h">{m().projectsSay}</div>
        <For each={m().projects}>{(one) => (
          <button type="button" class="mem-f" data-mem-project={one.key} title={one.title || one.say} aria-pressed={one.on ? "true" : "false"} onClick={() => props.actions.project(one.key)}>
            <span class="mem-fn">{one.say}</span><span class="n">{one.n}</span>
          </button>
        )}</For>
      </aside>
      <section class="mem-list">
        <div class="mem-bar"><Search search={m().search} onInput={(text) => props.actions.search(text)} /></div>
        <Notices error={m().error} undo={m().undo} actions={props.actions} />
        <div class="mem-rows" role="listbox">
          <For each={m().rows}>{(row) => <MineRow row={row} actions={props.actions} />}</For>
          <Show when={m().empty}><Empty empty={m().empty} actions={props.actions} /></Show>
        </div>
      </section>
      <Show when={m().detail} fallback={<article class="mem-detail" />}><MineDetail detail={m().detail} actions={props.actions} /></Show>
    </div>
  );
}

function Loading(props) {
  return (
    <div class="mem-loading" role="status">
      <p class="mem-p">{props.say}</p>
      <For each={[70, 92, 55]}>{(width) => <div class="mem-sk" style={{ width: `${width}%` }} />}</For>
    </div>
  );
}

function Body(props) {
  const m = () => props.model;
  return (
    <Show when={!m().loading && m().mine} fallback={<Loading say={m().loadingSay} />}>
      <Show when={!m().mine.blocked} fallback={<Blocked blocked={m().mine.blocked} actions={props.actions} />}><Mine mine={m().mine} actions={props.actions} /></Show>
    </Show>
  );
}

function MemoriesPanel(props) {
  return (
    <Show when={!props.model.cell} fallback={<MemoriesPage model={props.model} actions={props.actions} />}>
      <Top head={props.model.head} actions={props.actions} />
      <div class="mem-main"><Body model={props.model} actions={props.actions} /></div>
    </Show>
  );
}

export function mountMemories(host, extras) {
  return mountView(host, MemoriesPanel, { head: { title: "", key: "", closeSay: "" }, loading: true, loadingSay: "", mine: null }, extras, { lazy: true });
}
