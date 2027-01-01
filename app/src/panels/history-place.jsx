import { For, Index, Show, createEffect } from "solid-js";
import { PLACE_ICONS as ICONS } from "../app/history-place.js";
import { Raw } from "../raw.jsx";
import { BesideSheet, BesideTabs, Details } from "./beside.jsx";
import { Waiting } from "./waiting.jsx";

export const Ico = (props) => <span class="kp-i"><Raw html={props.html} /></span>;

export const Lit = (props) => <Index each={props.parts}>{(part) => <Show when={part().lit} fallback={part().text}><mark>{part().text}</mark></Show>}</Index>;

function Row(props) {
  let mine;
  createEffect(() => { if (props.row.on) mine?.scrollIntoView?.({ block: "nearest" }); });
  return (
    <button type="button" class="hs-row" ref={mine} data-chat={props.row.key} aria-current={props.row.on ? "true" : undefined} onClick={() => props.actions.pick(props.row.key)} onDblClick={() => props.actions.resume(true)}>
      <span class="rc-dot" aria-hidden="true"></span>
      <span class="hs-name"><Lit parts={props.row.title} /></span>
      <span class="hs-when">{props.row.when}</span>
      <Show when={props.row.hit}><span class="hs-hit"><Lit parts={props.row.hit} /></span></Show>
    </button>
  );
}

function Copy(props) {
  return (
    <Show when={props.model.mode !== "off"}>
      <div class="hs-copy" classList={{ open: props.model.open }}>
        <button type="button" class="hs-copy-line" classList={{ worry: props.model.worry }} aria-expanded={props.model.open} onClick={() => props.actions.syncOpen()}><span>{props.model.line}</span><Ico html={ICONS.down} /></button>
        <Show when={props.model.open}>
          <Show when={props.model.mode === "set"} fallback={
            <form class="hs-copy-more" onSubmit={(ev) => { ev.preventDefault(); props.actions.syncGo(); }}>
              <p>{props.words.copyWhy}</p>
              <input class="kp-search" id="sync-repo" spellcheck={false} autocomplete="off" aria-label={props.words.repo} placeholder={props.model.placeholder} value={props.model.typed} onInput={(ev) => props.actions.syncTyped(ev.currentTarget.value)} />
              <Show when={props.model.trouble}><p class="kp-err" role="alert">{props.model.trouble}</p></Show>
              <span class="hs-acts">
                <button class="cell-bt" disabled={props.model.busy}>{props.model.busy ? props.words.saving : props.words.keepCopy}</button>
                <Show when={props.model.canCancel}><button type="button" class="cell-bt txt" onClick={() => props.actions.syncEdit(false)}>{props.words.cancel}</button></Show>
              </span>
            </form>
          }>
            <div class="hs-copy-more">
              <p>{props.model.repo}</p>
              <Show when={props.model.trouble}><p class="kp-err" role="alert">{props.model.trouble}</p></Show>
              <span class="hs-acts">
                <button type="button" class="cell-bt" disabled={props.model.busy} onClick={() => props.actions.syncNow()}>{props.model.busy ? props.words.copying : props.words.copyNow}</button>
                <button type="button" class="cell-bt txt" onClick={() => props.actions.syncEdit(true)}>{props.words.change}</button>
              </span>
            </div>
          </Show>
        </Show>
      </div>
    </Show>
  );
}

function Said(props) {
  return (
    <Show when={props.one.mine} fallback={<div class="hs-said" data-said={props.one.key}><div class="md" innerHTML={props.one.html}></div><Show when={props.one.at}><small>{props.one.at}</small></Show></div>}>
      <div class="hs-mine" data-said={props.one.key}><Show when={props.one.from}><small>{props.one.from}</small></Show><p>{props.one.text}</p></div>
    </Show>
  );
}

export function Read(props) {
  let talk;
  createEffect(() => { if (props.read.key && !props.read.waiting && props.read.messages.length) queueMicrotask(() => { if (talk) talk.scrollTop = talk.scrollHeight; }); });
  return (
    <>
      <header class="hs-head"><h3>{props.read.title}</h3><p>{props.read.meta}</p><BesideTabs beside={props.read.beside} say={props.words.beside} pick={props.actions.side} /></header>
      <Show when={props.read.beside?.on === "details"}><div class="hs-scroll"><Details beside={props.read.beside} go={props.actions.go} /></div></Show>
      <div class="hs-scroll" ref={talk} hidden={props.read.beside?.on === "details"}>
        <Show when={!props.read.waiting} fallback={<div class="hs-talk"><Waiting shape="talk" say={props.words.loadingChat} /></div>}>
          <Show when={!props.read.note} fallback={<p class="kp-none">{props.read.note}</p>}>
            <div class="hs-talk"><For each={props.read.messages}>{(one) => <Said one={one} />}</For></div>
          </Show>
        </Show>
      </div>
      <footer class="hs-foot">
        <button type="button" class="cell-bt main" data-resume disabled={props.read.busy} onClick={() => props.actions.resume(true)}>{props.read.busy ? props.words.opening : props.words.resume}</button>
        {props.children}
        <Show when={props.read.trouble}><p class="kp-err" role="alert">{props.read.trouble}</p></Show>
      </footer>
    </>
  );
}

export function searchKeys(ev, actions) {
  if (ev.isComposing) return;
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    actions.step(ev.key === "ArrowDown" ? 1 : -1);
  } else if (ev.key === "Enter") {
    ev.preventDefault();
    actions.enter();
  }
}

export function HistoryPlace(props) {
  return (
    <div class="hs">
      <h2>{props.words.title}</h2>
      <div class="hs-find"><Ico html={ICONS.search} /><input id="hist-search" type="text" autocomplete="off" spellcheck={false} aria-label={props.words.searchSay} placeholder={props.words.search} value={props.model.query} onInput={(ev) => props.actions.search(ev.currentTarget.value)} onKeyDown={(ev) => searchKeys(ev, props.actions)} />
        <Show when={props.model.why}><button type="button" class="hs-why" aria-label={props.words.whySay} aria-describedby="hs-why"><Ico html={ICONS.help} /></button><span class="hs-tip" id="hs-why" role="tooltip">{props.words.why}</span></Show>
      </div>
      <nav class="hs-list" id="hist-list" aria-label={props.words.list} onScroll={(ev) => props.actions.scrolled(ev.currentTarget)}>
        <Show when={!props.model.waiting && !(props.model.looking && !props.model.groups.length)} fallback={<Waiting shape="list" say={props.words.loadingList} />}>
          <For each={props.model.groups}>{(group) => (
            <section>
              <Show when={group.say}><h4>{group.say}</h4></Show>
              <For each={group.rows}>{(row) => <Row row={row} actions={props.actions} />}</For>
            </section>
          )}</For>
          <Show when={props.model.looking}><section class="hs-close"><h4>{props.words.close}</h4><Waiting shape="few" say={props.words.close} /></section></Show>
        </Show>
      </nav>
      <Copy model={props.model.sync} words={props.words} actions={props.actions} />
      <main class="hs-sheet">
        <Show when={props.model.read} fallback={
          <Show when={props.model.trouble} fallback={
            <Show when={props.model.none} fallback={<><header class="hs-head"><Waiting shape="head" say={props.words.loadingChat} /></header><div class="hs-scroll"><div class="hs-talk"><Waiting shape="talk" say={props.words.loadingChat} /></div></div></>}><p class="hs-blank">{props.model.none}</p></Show>
          }>
            <div class="hs-blank"><p>{props.words.unread}</p><button type="button" class="cell-bt" onClick={() => props.actions.again()}>{props.words.again}</button></div>
          </Show>
        }>
          <Read read={props.model.read} words={props.words} actions={props.actions}>
            <Show when={props.model.read.bring}><button type="button" class="cell-bt" disabled={props.model.read.bring.busy} onClick={() => props.actions.bring()}>{props.model.read.bring.say}</button></Show>
            <button type="button" class="cell-bt txt" disabled={props.model.read.busy} onClick={() => props.actions.resume(false)}>{props.words.terminal}</button>
          </Read>
        </Show>
      </main>
      <BesideSheet beside={props.model.read?.beside || props.model.waitingBeside} go={props.actions.go} />
    </div>
  );
}
