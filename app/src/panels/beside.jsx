import { For, Show, createSignal } from "solid-js";
import { Glyph } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

const Said = (props) => (
  <>
    <Show when={props.row.icon}><span class="bs-mark" classList={{ [props.row.tone || ""]: !!props.row.tone }}><Glyph html={props.row.icon} /></span></Show>
    <b>{props.row.title}</b>
    <Show when={props.row.side}><small>{props.row.side}</small></Show>
    <Show when={props.row.said}><p>{props.row.said}</p></Show>
  </>
);

const Line = (props) => (
  <li class="bs-line">
    <Show when={props.row.go} fallback={<div class="bs-row" classList={{ marked: !!props.row.icon }} title={props.row.hint}><Said row={props.row} /></div>}>
      <button type="button" class="bs-row" classList={{ marked: !!props.row.icon }} data-go={props.row.go.kind} title={props.row.hint} onClick={() => props.go(props.row.go)}><Said row={props.row} /></button>
    </Show>
  </li>
);

function Part(props) {
  const [whole, setWhole] = createSignal(false);
  const rows = () => (whole() ? props.part.rows : props.part.rows.slice(0, props.part.most));
  return (
    <section class="bs-part" data-part={props.part.key.split(":")[0]}>
      <h2>{props.part.title}<Show when={props.part.count}><small>{props.part.count}</small></Show></h2>
      <ul><For each={rows()}>{(row) => <Line row={row} go={props.go} />}</For></ul>
      <Show when={props.part.more && !whole()}><button type="button" class="cell-bt txt" data-more onClick={() => setWhole(true)}>{props.part.more}</button></Show>
    </section>
  );
}

export const Details = (props) => (
  <Show when={!props.beside.waiting} fallback={<Waiting shape="rows" say={props.beside.say} />}>
    <For each={props.beside.sections} fallback={<Show when={props.beside.none}><p class="bs-none">{props.beside.none}</p></Show>}>{(part) => <Part part={part} go={props.go} />}</For>
  </Show>
);

export const BesideSheet = (props) => (
  <Show when={props.beside?.wide}>
    <section class="bs-sheet" aria-label={props.beside.say}><Details beside={props.beside} go={props.go} /></section>
  </Show>
);

export const BesideTabs = (props) => (
  <Show when={props.beside?.tabs}>
    <div class="bs-tabs" role="tablist" aria-label={props.say}>
      <For each={props.beside.tabs}>{(tab) => <button type="button" role="tab" data-side={tab.key} aria-selected={props.beside.on === tab.key ? "true" : "false"} onClick={() => props.pick(tab.key)}>{tab.say}</button>}</For>
    </div>
  </Show>
);
