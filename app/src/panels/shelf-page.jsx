import { For, Show, createEffect, on } from "solid-js";
import { Glyph, Lost, Nothing } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

function Side(props) {
  const m = () => props.model;
  const a = props.actions;
  return (
    <aside class="mm-side">
      <h2>{m().title}</h2>
      <Show when={m().kind === "pages"}>
        <input id="sh-search" class="kp-search" type="search" spellcheck={false} autocomplete="off" placeholder={m().search.say} aria-label={m().search.say} value={m().search.value} onInput={(ev) => a.search(ev.currentTarget.value)} />
        <div class="mm-picks"><select class="mm-pick" data-shelf-filter aria-label={m().filterSay} onChange={(ev) => a.filters.pick(ev.currentTarget.value)}><For each={m().filters}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For></select></div>
        <div id="sh-gal" class="mm-list" role="listbox" aria-label={m().title}>
          <For each={m().bands}>{(band) => (
            <>
              <h4><button type="button" class="sf-band" data-shelf-band={band.key} aria-expanded={band.open ? "true" : "false"} onClick={() => a.gallery.fold(band.key)}>{band.say}<span>{band.n}</span></button></h4>
              <For each={band.rows}>{(row) => (
                <button type="button" class="mm-row two" role="option" data-slug={row.key} aria-selected={row.on ? "true" : "false"} title={row.title} onClick={() => a.gallery.open(row.key)}><span class="mm-name">{row.title}</span><span class="mm-said">{row.said}</span></button>
              )}</For>
            </>
          )}</For>
          <Show when={m().none}><div class="mm-none"><p>{m().none}</p></div></Show>
        </div>
      </Show>
      <Show when={m().kind === "wait"}><div class="mm-list"><Waiting shape="list" say={m().waitSay} /></div></Show>
    </aside>
  );
}

const Tool = (props) => <button type="button" id={props.id} class="cell-ib" aria-label={props.say} title={props.say} aria-pressed={props.on} onClick={(ev) => props.go(ev.currentTarget)}><Glyph html={props.icon} /></button>;

function Head(props) {
  const p = () => props.page;
  const a = props.actions;
  return (
    <header class="sf-head">
      <div class="kp-set-text"><h1>{p().title}</h1><p>{p().facts}<Show when={p().link}>{" · "}<a class="ta-link" href={p().link.href} target="_blank" rel="noreferrer">{p().link.say}</a></Show></p><Show when={p().lead}><p class="sf-lead">{p().lead}</p></Show></div>
      <button type="button" class="cell-bt" id="sh-talk" aria-pressed={p().talk.open ? "true" : "false"} onClick={() => a.talk()}>{p().talkSay}</button>
      <div class="sf-tools">
        <Tool id="sh-seat" say={p().seatSay} icon={props.icons.seat} go={a.seat} />
        <Tool id="sh-copy" say={p().copySay} icon={props.icons.copy} go={a.copy} />
        <Show when={p().githubSay}><Tool id="sh-gh" say={p().githubSay} icon={props.icons.github} go={a.github} /></Show>
        <Tool id="sh-wide" say={p().wideSay} icon={props.icons.wide} go={a.wide} />
      </div>
      <Show when={p().tabs.length || p().versions.length}>
        <div class="sf-parts">
          <Show when={p().tabs.length}><div class="kp-seg" role="tablist" aria-label={p().tabsSay}><For each={p().tabs}>{(tab) => <button type="button" role="tab" data-shelf-tab={tab.key} aria-selected={tab.on ? "true" : "false"} onClick={() => a.chrome.tab(tab.key)}>{tab.say}</button>}</For></div></Show>
          <Show when={p().versions.length > 1}><select class="mm-pick" data-shelf-version aria-label={p().versionSay} onChange={(ev) => a.chrome.version(Number(ev.currentTarget.value))}><For each={p().versions}>{(one) => <option value={one.n} selected={one.on}>{one.say}</option>}</For></select></Show>
        </div>
      </Show>
    </header>
  );
}

function Comment(props) {
  const c = () => props.comment;
  return (
    <li class="sf-c" data-id={c().id} data-hot={c().hot ? "yes" : undefined} classList={{ reply: c().reply, done: c().done }}>
      <p class="sf-who"><Show when={c().n}><button type="button" class="sf-n" aria-label={c().goSay} title={c().goSay} onClick={() => props.actions.goto(c().id)}>{c().n}</button></Show><b>{c().who}</b><small>{c().when}</small></p>
      <p>{c().text}</p>
      <Show when={!c().reply}>
        <div class="sf-acts"><button type="button" onClick={() => props.actions.reply(c().id)}>{c().replySay}</button><button type="button" onClick={() => props.actions.settle(c().id, !c().done)}>{c().settleSay}</button><Show when={c().by}><small>{c().by}</small></Show></div>
      </Show>
    </li>
  );
}

function Talk(props) {
  const t = () => props.talk;
  const a = props.actions;
  let box = null;
  createEffect(on(() => t().cleared, () => { if (box) box.value = ""; }, { defer: true }));
  const sendKeys = (ev) => {
    if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); a.send(); }
  };
  return (
    <>
      <header><h2>{t().title}</h2><Tool say={t().pinSay} icon={props.icons.pin} on={t().pinning ? "true" : "false"} go={() => a.pinning(!t().pinning)} /><Tool say={t().againSay} icon={props.icons.again} go={a.again} /><Tool say={t().closeSay} icon={props.icons.x} go={props.close} /></header>
      <Show when={t().pinning}><p class="sf-hint" role="status">{t().hint}</p></Show>
      <Show when={t().items.length} fallback={<Show when={!t().pinning}><p class="sf-hint">{t().blank}</p></Show>}><ul><For each={t().items}>{(comment) => <Comment comment={comment} actions={a} />}</For></ul></Show>
      <form onSubmit={(ev) => { ev.preventDefault(); a.send(); }}>
        <Show when={t().ctx}><p class="sf-ctx"><span>{t().ctx}</span><button type="button" class="cell-bt txt" onClick={() => a.drop()}>{t().dropSay}</button></p></Show>
        <textarea rows="2" placeholder={t().placeholder} aria-label={t().placeholder} ref={(el) => { box = el; }} on:keydown={sendKeys} />
        <Show when={t().note}><p class="kp-tone worry" role="alert">{t().note}</p></Show>
        <button type="submit" class="cell-bt main" disabled={t().busy}>{t().sendSay}</button>
      </form>
    </>
  );
}

function Page(props) {
  const p = () => props.page;
  return (
    <>
      <Head page={p()} icons={props.icons} actions={props.actions} />
      <div class="sf-main">
        <div class="sf-stage">
          <iframe id="sh-frame" sandbox="allow-scripts allow-popups" title={p().frameSay} src={p().frame.src} data-here={p().frame.here} style={{ display: p().frame.away ? "none" : "" }} onLoad={() => props.actions.loaded()} />
          <Show when={p().web.made}><webview partition="persist:seat-browser" title={p().web.title} data-here={p().web.url} src={p().web.url} style={{ display: p().web.on ? "" : "none" }} /></Show>
          <Show when={props.wide}><button type="button" class="cell-bt sf-exit" id="sh-narrow" onClick={() => props.actions.narrow()}>{p().narrowSay}</button></Show>
        </div>
        <Show when={p().talk.open}><aside class="sf-side" id="sh-side" aria-label={p().talk.title}><Talk talk={p().talk} icons={props.icons} actions={props.actions.comments} close={props.actions.talk} /></aside></Show>
      </div>
    </>
  );
}

export function ShelfPage(props) {
  const m = () => props.model;
  return (
    <>
      <Side model={m()} actions={props.actions} />
      <div class="mm-sheet" classList={{ "sf-sheet": !!m().open }} data-shelf-view={m().open ? "page" : m().kind}>
        <Show when={m().open} fallback={
          <div class="mm-read">
            <Show when={m().kind === "wait"}><Waiting shape="read" /></Show>
            <Show when={m().lost}><Lost lost={m().lost} again={props.actions.again} /></Show>
            <Show when={m().empty}><Nothing empty={m().empty} /></Show>
            <Show when={m().kind === "pages"}><p class="mm-lead">{m().pickSay}</p></Show>
          </div>
        }><Page page={m().open} wide={props.wide} icons={m().icons} actions={props.actions.view} /></Show>
      </div>
    </>
  );
}
