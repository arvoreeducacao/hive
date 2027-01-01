import { For, Show } from "solid-js";
import { BesideTabs } from "./beside.jsx";
import { Glyph, Lost, Nothing } from "./page-parts.jsx";
import { Bars, Stats } from "./usage-parts.jsx";
import { Waiting } from "./waiting.jsx";

const Why = (props) => (
  <span class="ug-why">
    <button type="button" aria-label={props.why.say} aria-describedby={props.id}><Glyph html={props.icon} /></button>
    <span class="ug-tip" id={props.id} role="tooltip"><b>{props.why.head}</b>{props.why.more}</span>
  </span>
);

const Mark = (props) => <i class={`rc-dot ${props.dot}`} aria-hidden="true" />;

const ChatRow = (props) => (
  <button type="button" class="ug-chat" role="option" data-chat={props.row.key} aria-selected={props.row.here ? "true" : "false"} title={props.row.title} onClick={() => props.pick(props.row.key)}>
    <Mark dot={props.row.dot} />
    <span class="ug-who"><span class="mm-name">{props.row.title}</span><Show when={props.row.closed}><small>{props.row.closed}</small></Show></span>
    <span class="ug-share" aria-hidden="true"><i style={{ width: props.row.bar }} /></span>
    <span class="ug-pct">{props.row.percent}</span>
  </button>
);

const List = (props) => (
  <div class="ug-chats" role="listbox" aria-label={props.list.say}>
    <For each={props.list.rows}>{(row) => <ChatRow row={row} pick={props.actions.chat} />}</For>
    <Show when={props.list.more}>
      <button type="button" class="ug-chat rest" data-more onClick={() => props.actions.whole()}>
        <Glyph html={props.icons.more} /><span class="ug-who"><span class="mm-name">{props.list.more.say}</span></span><span aria-hidden="true" /><span class="ug-pct">{props.list.more.percent}</span>
      </button>
    </Show>
    <For each={props.list.silent}>{(row) => (
      <button type="button" class="ug-chat rest" role="option" data-chat={row.key} aria-selected={row.here ? "true" : "false"} onClick={() => props.actions.chat(row.key)}>
        <Mark dot="gone" /><span class="ug-who"><span class="mm-name">{row.title}</span></span><span class="ug-mute">{row.said}</span>
      </button>
    )}</For>
  </div>
);

const Spent = (props) => (
  <section class="ug-part"><h2>{props.detail.parts.title}</h2>
    <ul class="ug-lines"><For each={props.detail.parts.rows}>{(part) => (
      <li><span>{part.say}</span><Show when={part.why}><Why id="ug-why-reread" why={part.why} icon={props.icons.help} /></Show><b>{part.percent}</b></li>
    )}</For></ul>
  </section>
);

const Silent = (props) => (
  <section class="ug-part"><h2>{props.silent.title}</h2>
    <ul class="ug-lines"><For each={props.silent.rows}>{(row) => <li><Mark dot={row.dot} /><span>{row.title}</span><Show when={row.closed}><small>{row.closed}</small></Show></li>}</For></ul>
  </section>
);

const Told = (props) => (
  <p class="ug-told" classList={{ bad: props.told.bad }} role={props.told.bad ? "alert" : "status"}><Show when={props.told.good}><Glyph html={props.icons.done} /></Show>{props.told.say}</p>
);

function Detail(props) {
  const d = () => props.detail;
  return (
    <>
      <header class="kp-head"><div class="kp-set-text"><h1>{d().title}</h1><p>{d().said}</p></div></header>
      <Show when={d().facts}><Stats stats={d().facts} /></Show>
      <Show when={d().told}><Told told={d().told} icons={props.icons} /></Show>
      <Show when={d().days}><section class="ug-part"><h2>{d().days.title}</h2><Bars bars={d().days} say={d().days.title} /></section></Show>
      <Show when={d().parts}><Spent detail={d()} icons={props.icons} /></Show>
      <Show when={d().silent}><Silent silent={d().silent} /></Show>
    </>
  );
}

const Foot = (props) => (
  <footer class="mm-foot ug-foot">
    <Show when={props.foot.close}><button type="button" class="cell-bt txt" data-chat-close onClick={(ev) => props.actions.close(ev.currentTarget.getBoundingClientRect())}>{props.foot.close}</button></Show>
    <Show when={props.foot.open}><button type="button" class="cell-bt" classList={{ main: props.foot.open.main }} data-chat-open onClick={() => props.actions.open()}>{props.foot.open.say}</button></Show>
    <Show when={props.foot.summarize}><button type="button" class="cell-bt" classList={{ main: props.foot.summarize.main }} data-chat-summarize disabled={props.foot.summarize.busy} onClick={() => props.actions.summarize()}>{props.foot.summarize.say}</button></Show>
    <Show when={props.foot.resume}><button type="button" class="cell-bt main" data-chat-resume disabled={props.foot.resume.busy} onClick={() => props.actions.resume()}>{props.foot.resume.say}</button></Show>
  </footer>
);

const Head = (props) => {
  const p = () => props.model.page;
  return (
    <header class="kp-head">
      <div class="kp-set-text">
        <h1>{p().title}<Why id="ug-why-count" why={p().why} icon={props.model.icons.help} /></h1>
        <Show when={p().waiting || p().facts}><p>{p().waiting || p().facts}</p></Show>
      </div>
      <button type="button" class="cell-ib" classList={{ turning: !!p().waiting || props.model.turning }} data-usage-again aria-label={props.model.againSay} title={props.model.againSay} onClick={() => props.again()}><Glyph html={props.model.icons.again} /></button>
    </header>
  );
};

export function UsageChats(props) {
  const m = () => props.model;
  const p = () => props.model.page;
  const alone = () => !p().beside.wide && p().beside.on === "details" && p().detail;
  return (
    <>
      <div class="mm-sheet">
        <div class="mm-read" classList={{ "ug-listed": !alone() }} data-usage-page={p().key}>
          <Show when={p().detail}><BesideTabs beside={p().beside} say={p().title} pick={props.actions.chats.side} /></Show>
          <Show when={!alone()} fallback={<Detail detail={p().detail} icons={m().icons} />}>
            <Head model={m()} again={props.actions.recompute} />
            <Show when={p().lost}><Lost lost={p().lost} again={props.actions.recompute} /></Show>
            <Show when={p().waiting}><Waiting shape="list" say={p().waiting} /></Show>
            <Show when={p().empty}><Nothing empty={p().empty} /></Show>
            <Show when={p().list}><List list={p().list} icons={m().icons} actions={props.actions.chats} /></Show>
          </Show>
        </div>
        <Show when={alone() && p().detail.foot}><Foot foot={p().detail.foot} actions={props.actions.chats} /></Show>
      </div>
      <Show when={p().beside.wide && (p().detail || p().waiting)}>
        <section class="mm-sheet ug-beside" aria-label={p().beside.say}>
          <div class="mm-read"><Show when={p().detail} fallback={<Waiting shape="read" say={p().waiting} />}><Detail detail={p().detail} icons={m().icons} /></Show></div>
          <Show when={p().detail?.foot}><Foot foot={p().detail.foot} actions={props.actions.chats} /></Show>
        </section>
      </Show>
    </>
  );
}
