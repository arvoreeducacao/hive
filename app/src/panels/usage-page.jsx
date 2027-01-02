import { For, Match, Show, Switch } from "solid-js";
import { Glyph, Lost, Nothing } from "./page-parts.jsx";
import { UsageChats } from "./usage-chats.jsx";
import { Axis, Bars, Stats } from "./usage-parts.jsx";
import { Waiting } from "./waiting.jsx";

function Meter(props) {
  const m = () => props.meter;
  return (
    <div class="ug-meter" classList={{ hot: m().hot }}>
      <span class="ug-name">{m().name}</span>
      <b>{m().pct}</b>
      <span class="ug-track" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={m().fill} aria-label={m().name}>
        <i style={{ width: `${m().fill}%` }} /><Show when={m().tick}><span class="ug-tick" aria-hidden="true" style={{ left: m().tick }} /></Show>
      </span>
      <Show when={m().resets}><small>{m().resets}</small></Show>
      <Show when={m().pace}><small>{m().pace}</small></Show>
    </div>
  );
}

const Key = (props) => <span class={`us-key us-c${props.slot}`} aria-hidden="true" />;

const Cost = (props) => {
  const c = () => props.cost;
  return (
    <>
      <Stats stats={c().stats} />
      <Show when={!c().empty} fallback={<p class="mm-lead">{c().empty}</p>}>
        <div class="ug-split">
          <section class="kp-part"><h2>{c().chart.title}</h2>
            <figure class="ug-chart">
              <div class="ug-bars" classList={{ dense: c().chart.dense }} role="img" aria-label={c().chart.title}>
                <For each={c().chart.cols}>{(col) => (
                  <div class="ug-col" title={col.hint}><Show when={col.top}><b>{col.top}</b></Show>
                    <span class="ug-stack" style={{ height: `${col.height}%` }}><For each={col.segments}>{(part) => <span class={`us-c${part.slot}`} style={{ flex: `${part.grow} 1 0px` }} />}</For></span></div>
                )}</For>
              </div>
              <Axis cols={c().chart.cols} />
            </figure>
          </section>
          <section class="kp-part"><h2>{c().table.title}</h2>
            <div class="ug-scroll"><table class="ug-table">
              <thead><tr><For each={c().table.head}>{(head) => <th scope="col">{head}</th>}</For></tr></thead>
              <tbody><For each={c().table.rows}>{(row) => (
                <tr><th scope="row"><Key slot={row.slot} />{row.name}</th><td>{row.tokens}</td><td>{row.usd}</td><td>{row.share}</td><td>{row.cache}</td></tr>
              )}</For></tbody>
            </table></div>
            <Show when={c().note}><p class="mm-facts">{c().note}</p></Show>
          </section>
        </div>
      </Show>
    </>
  );
};

const Calendar = (props) => (
  <figure class="ug-cal" role="img" aria-label={props.say} style={{ "--weeks": props.calendar.weeks.length }}>
    <div class="ug-days" aria-hidden="true"><For each={props.calendar.weekdays}>{(day) => <span>{day.say}</span>}</For></div>
    <For each={props.calendar.weeks}>{(week) => (
      <div class="ug-week"><For each={week.cells}>{(cell) => <span class="ug-day" classList={{ today: cell.today }} data-n={cell.n} title={cell.hint} />}</For></div>
    )}</For>
  </figure>
);

function Page(props) {
  const m = () => props.model;
  const p = () => props.model.page;
  return (
    <Show when={p().kind !== "blank"} fallback={<div class="mm-read"><Waiting shape="read" /></div>}>
      <div class="mm-read" data-usage-page={p().key}>
        <header class="kp-head">
          <div class="kp-set-text"><h1>{p().title}</h1><Show when={p().facts}><p>{p().facts}</p></Show></div>
          <Show when={p().settingsSay}><button type="button" class="cell-bt" onClick={() => props.actions.signIn(p().provider)}>{p().settingsSay}</button></Show>
          <button type="button" class="cell-ib" classList={{ turning: !!p().waiting || m().turning }} data-usage-again aria-label={m().againSay} title={m().againSay} onClick={() => props.actions.recompute()}><Glyph html={m().icons.again} /></button>
        </header>
        <Show when={p().kind === "cost" && p().cost}>
          <div class="kp-seg ug-periods" role="tablist" aria-label={p().cost.periodsSay}>
            <For each={p().cost.periods}>{(one) => <button type="button" role="tab" aria-selected={one.on ? "true" : "false"} onClick={() => props.actions.period(one.key)}>{one.say}</button>}</For>
          </div>
        </Show>
        <Show when={p().lead}><p class="mm-lead">{p().lead}</p></Show>
        <Switch>
          <Match when={p().lost}><Lost lost={p().lost} again={props.actions.recompute} /></Match>
          <Match when={p().waiting}><p class="mm-lead ug-wait">{p().waiting}</p><Waiting shape="report" say={p().waiting} /></Match>
          <Match when={p().empty}><Nothing empty={p().empty} go={() => props.actions.signIn(p().provider)} /></Match>
          <Match when={p().kind === "account"}><div class="ug-meters"><For each={p().meters}>{(meter) => <Meter meter={meter} />}</For></div></Match>
          <Match when={p().kind === "cost" && p().cost}><Cost cost={p().cost} /></Match>
          <Match when={p().kind === "bars"}>
            <Show when={p().stats.length}><Stats stats={p().stats} /></Show>
            <div class="ug-split">
              <Bars bars={p().bars} say={p().title} />
              <Show when={p().traits}><section class="kp-part"><h2>{p().traits.title}<span>{p().traits.when}</span></h2>
                <ul class="kp-items"><For each={p().traits.rows}>{(row) => <li class="kp-item"><div class="kp-set-text">{row.say}</div><span class="ug-pct">{row.percent}</span></li>}</For></ul></section></Show>
            </div>
          </Match>
          <Match when={p().kind === "days"}><div class="ug-split ug-dated"><Calendar calendar={p().calendar} say={p().title} /><Stats stats={p().stats} /></div></Match>
        </Switch>
      </div>
    </Show>
  );
}

export function UsagePage(props) {
  const m = () => props.model;
  return (
    <>
      <aside class="mm-side">
        <h2>{m().title}</h2>
        <div class="mm-list" role="listbox" aria-label={m().title}>
          <For each={m().sections}>{(section) => (
            <Show when={section.rows.length || (section.key === "plan" && (m().waitingAccounts || m().noAccounts))}>
              <h4>{section.say}</h4>
              <Show when={section.key === "plan" && m().waitingAccounts}><Waiting shape="few" /></Show>
              <Show when={section.key === "plan" && m().noAccounts}><div class="mm-none"><p>{m().noAccounts.say}</p><button type="button" class="cell-bt" onClick={() => props.actions.recompute()}>{m().noAccounts.go}</button></div></Show>
              <For each={section.rows}>{(row) => (
                <button type="button" class="mm-row" classList={{ two: !row.icon, hot: row.hot }} role="option" aria-selected={row.here ? "true" : "false"} data-key={row.key} onClick={() => props.actions.pick(row.key)}>
                  <Show when={row.icon} fallback={
                    <>
                      <span class="ug-line"><span class="mm-name">{row.name}</span><Show when={row.pct}><b>{row.pct}</b></Show></span>
                      <Show when={row.share !== null}><span class="ug-track"><i style={{ width: `${row.share}%` }} /></span></Show>
                      <Show when={row.said}><span class="mm-said">{row.said}</span></Show>
                    </>
                  }><Glyph html={row.icon} /><span class="mm-name">{row.name}</span><Show when={row.said}><span class="mm-said">{row.said}</span></Show></Show>
                </button>
              )}</For>
            </Show>
          )}</For>
        </div>
      </aside>
      <Show when={m().page.kind === "chats"} fallback={<div class="mm-sheet"><Page model={m()} actions={props.actions} /></div>}><UsageChats model={m()} actions={props.actions} /></Show>
    </>
  );
}
