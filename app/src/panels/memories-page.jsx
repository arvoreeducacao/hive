import { For, Show } from "solid-js";
import { BesideSheet, BesideTabs, Details } from "./beside.jsx";
import { Glyph, Lost, Nothing } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

function Side(props) {
  const m = () => props.mine;
  return (
    <>
      <input class="kp-search" type="search" data-mem-search spellcheck={false} autocomplete="off" placeholder={m().findSay} aria-label={m().findSay} value={m().search.value} onInput={(ev) => props.actions.search(ev.currentTarget.value)} />
      <Show when={m().folders.length}>
        <div class="mm-picks">
          <select class="mm-pick" aria-label={props.model.folderSay} data-mem-pick="folder" onChange={(ev) => props.actions.project(ev.currentTarget.value)}>
            <For each={m().folders}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For>
          </select>
        </div>
      </Show>
      <div class="mm-list" role="listbox" aria-label={props.model.title}>
        <For each={m().rows}>{(row) => (
          <button type="button" class="mm-row" role="option" data-memory={row.id} aria-selected={row.here ? "true" : "false"} title={row.name} onClick={() => props.actions.pick(row.id)}><span class="mm-name">{row.name}</span></button>
        )}</For>
        <Show when={m().none}><div class="mm-none"><p>{m().none.say}</p><button type="button" class="cell-bt" onClick={() => props.actions.all()}>{m().none.go}</button></div></Show>
      </div>
    </>
  );
}

function Told(props) {
  const p = () => props.page;
  return (
    <>
      <Show when={p().error}>
        <div class="mm-told" role="alert" data-mem-error>
          <div><b class="kp-tone worry">{p().error}</b></div>
          <button type="button" class="cell-ib" aria-label={props.dismissSay} onClick={() => props.actions.dismiss()}><Glyph html={props.icons.x} /></button>
        </div>
      </Show>
      <Show when={p().undo}>
        <div class="mm-told" role="status" data-mem-undo-bar><p>{p().undo.say}</p>
          <button type="button" class="cell-bt" data-mem-undo onClick={() => props.actions.undo()}>{p().undo.undoSay}</button>
          <button type="button" class="cell-ib" aria-label={props.dismissSay} onClick={() => props.actions.keepUndone()}><Glyph html={props.icons.x} /></button></div>
      </Show>
    </>
  );
}

const Text = (props) => (
  <Show when={props.waiting} fallback={<Show when={props.html}><div class="mm-body md" innerHTML={props.html} /></Show>}><div class="mm-body"><Waiting shape="text" /></div></Show>
);

const Split = (props) => (
  <>
    <BesideTabs beside={props.beside} say={props.say} pick={props.actions.side} />
    <Show when={props.beside?.on === "details"} fallback={props.children}><div class="bs-in"><Details beside={props.beside} go={props.actions.go} /></div></Show>
  </>
);

function Page(props) {
  const d = () => props.detail;
  return (
    <>
      <article class="mm-read" data-mem-detail={d().id}>
        {props.told}
        <h1>{d().title}</h1>
        <Show when={d().description}><p class="mm-lead">{d().description}</p></Show>
        <Split beside={d().beside} say={props.besideSay} actions={props.actions}>
          <Show when={!d().lost} fallback={<div class="mm-body"><Lost lost={d().lost} again={() => props.actions.reopen(d().id)} /></div>}><Text html={d().html} waiting={d().loading} /></Show>
        </Split>
      </article>
      <footer class="mm-foot">
        <button type="button" class="cell-bt txt" data-mem-delete disabled={d().busy} onClick={() => props.actions.remove(d().id)}>{d().deleteSay}</button>
      </footer>
    </>
  );
}

function Sheet(props) {
  const m = () => props.model;
  const told = () => <Told page={m().mine} icons={m().icons} dismissSay={m().dismissSay} actions={props.actions} />;
  return (
    <div class="mm-sheet">
      <Show when={!m().loading} fallback={<div class="mm-read"><Waiting shape="read" say={m().loadingSay} /></div>}>
        <Show when={!m().mine.lost && !m().mine.whole && m().mine.detail} fallback={
          <div class="mm-read">{told()}
            <Show when={m().mine.lost}><Lost lost={m().mine.lost} again={props.actions.retry} /></Show>
            <Show when={m().mine.whole}><Nothing empty={m().mine.whole} go={() => props.actions.all()} /></Show></div>
        }><Page detail={m().mine.detail} besideSay={m().besideSay} told={told()} actions={props.actions} /></Show>
      </Show>
    </div>
  );
}

export function MemoriesPage(props) {
  const m = () => props.model;
  const beside = () => {
    if (m().loading) return m().waitingBeside;
    return m().mine.lost || m().mine.whole ? null : m().mine.detail?.beside;
  };
  return (
    <>
      <aside class="mm-side">
        <h2>{m().title}</h2>
        <Show when={m().loading}><Waiting shape="list" /></Show>
        <Show when={!m().loading && !m().mine.lost && !m().mine.whole}><Side model={m()} mine={m().mine} actions={props.actions} /></Show>
      </aside>
      <Sheet model={m()} actions={props.actions} />
      <BesideSheet beside={beside()} go={props.actions.go} />
    </>
  );
}
