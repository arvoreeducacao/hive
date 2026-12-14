import { For, Show, createEffect, createRenderEffect, createRoot, on } from "solid-js";
import { insert } from "solid-js/web";
import { createStore, reconcile } from "solid-js/store";
import { mountView } from "./view.jsx";
import { Raw } from "./raw.jsx";

function Blocks(props) {
  return (
    <>
      <Show when={props.model.open}>
        <div class="ws-open">
          <For each={props.model.open}>{(one) => (
            <button class={one.on ? "ws-one on" : "ws-one"} data-w={one.id} title={one.name}>
              <b>{one.n}</b><i class="swatch" style={{ background: one.tint }}></i><span>{one.name}</span><em>{one.count}</em>
            </button>
          )}</For>
        </div>
      </Show>
      <Show when={props.model.chip}>{(chip) => (
        <Show
          when={props.model.rc}
          fallback={
            <button class="ws-btn" id="btn-space" aria-expanded={chip().expanded} title={chip().title}>
              <i class="swatch" style={{ background: chip().tint }}></i><span>{chip().name}</span><kbd>{chip().hint}</kbd>
            </button>
          }
        >
          <button class="ws-btn" id="btn-space" aria-expanded={chip().expanded} title={chip().title}>
            <span>{chip().name}</span><svg class="chev" aria-hidden="true"><use href="#i-chev" /></svg><kbd class="rc-key">{chip().hint}</kbd>
          </button>
        </Show>
      )}</Show>
      <For each={props.model.tabs}>{(tab) => (
        <Show
          when={props.model.rc}
          fallback={
            <button data-i={tab.i} aria-pressed={tab.pressed} class={tab.calls ? "calls" : ""} title={tab.title}>
              <i>{tab.n}</i><span>{tab.name}</span>
            </button>
          }
        >
          <Show when={tab.pressed !== "true"}>
            <button data-i={tab.i} aria-pressed={tab.pressed} class={tab.calls ? "calls" : ""} title={tab.title} style={{ "--at": tab.at }}>
              <kbd class="rc-key">{tab.hint}</kbd><Show when={tab.calls}><i class="rc-dot needs" aria-hidden="true"></i></Show><span>{tab.name}</span>
            </button>
          </Show>
        </Show>
      )}</For>
      <Show when={props.model.mirror}>{(one) => (
        <button class="mirror-btn" data-dev={one().dev} aria-pressed="true" title={one().title}>
          <Raw html={one().avatar} /><span>{one().dev}</span><em>{one().count}</em>
        </button>
      )}</Show>
    </>
  );
}

export function mountBlocks(host) {
  return mountView(host, Blocks, { key: "blocks", open: null, chip: null, tabs: [], mirror: null });
}

function StripNum(props) {
  return <span class={props.model.mirrorOf ? "num mirror-of" : props.model.rc ? "num rc-key" : "num"}>{props.model.num}</span>;
}

function StripSeats(props) {
  return (
    <span class="seats">
      {props.model.seats}
      <Show when={props.model.bold}><b>{props.model.bold}</b></Show>
    </span>
  );
}

export function mountStrip(host) {
  const [model, setModel] = createStore({ key: "strip", num: "—", mirrorOf: false, seats: "", bold: "" });
  const label = host.querySelector("#f-label");
  const plane = host.querySelector("#btn-plane");
  host.querySelector(".num")?.remove();
  host.querySelector(".seats")?.remove();
  const stop = createRoot((dispose) => {
    insert(host, () => <StripNum model={model} />, label);
    insert(host, () => <StripSeats model={model} />, plane);
    createEffect(() => {
      if (model.at === undefined) host.style.removeProperty("--at");
      else host.style.setProperty("--at", model.at);
    });
    createEffect(() => {
      if (model.title) host.title = model.title;
      else host.removeAttribute("title");
    });
    return dispose;
  });
  host.dataset.view = "solid";
  return {
    show(next) { setModel(reconcile(next, { key: "key" })); },
    dispose() { stop(); delete host.dataset.view; }
  };
}

function LimitChip(props) {
  createEffect(() => { props.host.hidden = props.model.hidden; });
  createEffect(() => { if (props.model.title) props.host.title = props.model.title; });
  return (
    <Show when={props.model.rc} fallback={<LimitAccounts model={props.model} />}>
      <For each={props.model.accounts}>{(one, at) => (
        <>
          <Show when={at() > 0}><i class="pipe" aria-hidden="true"></i></Show>
          <span class={one.quiet ? "acc quiet" : "acc"}>
            <svg class="mark" viewBox="0 0 16 16" aria-hidden="true"><use href={`#${one.icon}`} /></svg>
            <Show when={one.who}><span class="who">{one.who}</span></Show>
            <For each={one.parts}>{(part) => (
              <span class={`meter ${part.heat}`}>
                <span class="track"><i style={{ width: part.width }}></i><PaceTick at={part.tick} /></span>
                <b>{part.pct}</b><Show when={part.k}><span class="k">{part.k}</span></Show>
              </span>
            )}</For>
          </span>
        </>
      )}</For>
    </Show>
  );
}

function LimitAccounts(props) {
  return (
    <For each={props.model.accounts}>{(one) => (
      <span class={one.quiet ? "acc quiet" : "acc"}>
        <svg class="mark" viewBox="0 0 16 16" aria-hidden="true" style={{ color: one.color }}><use href={`#${one.icon}`} /></svg>
        <Show when={one.who}><span class="who">{one.who}</span></Show>
        <For each={one.parts}>{(part, at) => (
          <>
            <Show when={at() > 0}><span class="dot">&middot;</span></Show>
            <span class={`track ${part.heat}`}><i style={{ width: part.width }}></i><PaceTick at={part.tick} /></span>
            <b class={part.heat}>{part.pct}<Show when={part.k}><span class="k">{part.k}</span></Show></b>
          </>
        )}</For>
      </span>
    )}</For>
  );
}

export function mountLimitChip(host) {
  return mountView(host, LimitChip, { key: "lim", hidden: true, title: "", accounts: [] }, { host });
}

function LimitResets(props) {
  return (
    <For each={props.model.resets}>{(one) => (
      <><span class="it">{one.text}</span><i class="pipe" aria-hidden="true"></i></>
    )}</For>
  );
}

export function mountLimitResets(host) {
  return mountView(host, LimitResets, { key: "limresets", resets: [] });
}

function PaceTick(props) {
  return <Show when={props.at}><span class="pace-tick" aria-hidden="true" style={{ left: `clamp(0.5px, ${props.at}, calc(100% - 0.5px))` }}></span></Show>;
}

function MiniMeter(props) {
  return (
    <span class={`lp-mini ${props.meter.heat}`}>
      <Show when={props.meter.usd}><span class="usd">{props.meter.usd}</span></Show>
      <Show when={props.meter.k}><span class="k">{props.meter.k}</span></Show>
      <span class="bar" classList={{ wide: props.meter.wide }}>
        <i style={{ width: props.meter.width }}></i>
        <PaceTick at={props.meter.tick} />
      </span>
      <b>{props.meter.pct}</b>
    </span>
  );
}

function LimPop(props) {
  return (
    <Show when={!props.model.empty} fallback={<p class="lp-empty">{props.model.empty}</p>}>
      <For each={props.model.groups}>{(group) => (
        <div class="lp-group" classList={{ open: group.open }} style={{ "--pv-c": group.color || undefined }}>
          <button
            type="button"
            class="lp-ghead"
            aria-expanded={group.open ? "true" : "false"}
            onClick={() => props.actions?.toggle?.(group.provider)}
          >
            <svg class="ic" viewBox="0 0 16 16" aria-hidden="true" style={{ color: group.color || undefined }}>
              <use href={`#${group.icon}`} />
            </svg>
            <span class="gn">{group.label}</span>
            <Show when={group.count}><span class="gc">{group.count}</span></Show>
            <span class={`gs ${group.summaryHeat}`}>
              <Show when={group.summaryBar}>{(bar) => <MiniMeter meter={bar()} />}</Show>
              <Show when={group.summary}>{group.summary}</Show>
            </span>
            <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><use href="#i-chev" /></svg>
          </button>
          <Show when={group.open}>
            <div class="lp-gbody">
              <For each={group.rows}>{(row) => (
                <Show
                  when={row.limits.length}
                  fallback={(
                    <div class="lp-status">
                      <span><Show when={row.compact}><b>{row.account}</b> · </Show>{row.note}</span>
                      <button type="button" class="lp-retry" onClick={() => props.actions?.retry?.()}>{props.model.retrySay}</button>
                    </div>
                  )}
                >
                  <Show
                    when={row.compact}
                    fallback={(
                      <>
                        <Show when={row.note}><p class="lp-note">{row.note}</p></Show>
                        <For each={row.limits}>{(one) => (
                          <button type="button" class={`limit ${one.heat}`} classList={{ sub: one.sub }} data-account={row.key} title={props.model.opensSay} onClick={() => props.actions?.open?.(row.key)}>
                            <span class="top"><span class="name">{one.label}</span><span class="pct">{one.pct}</span></span>
                            <span class="track"><i class="fill" style={{ width: one.width }}></i><PaceTick at={one.tick} /></span>
                            <Show when={one.pace}><span class="pace">{one.pace}</span></Show>
                            <Show when={one.resets}><span class="resets">{one.resets}</span></Show>
                          </button>
                        )}</For>
                      </>
                    )}
                  >
                    <button type="button" class="limit lp-brow" data-account={row.key} title={props.model.opensSay} onClick={() => props.actions?.open?.(row.key)}>
                      <span class="lp-brow-top">
                        <span class="lp-brow-name">
                          <span class="nm">{row.account}</span>
                          <Show when={row.apiKey}><span class="lp-tag">API</span></Show>
                        </span>
                        <span class="lp-minis">
                          <For each={row.inlineMeters}>{(m) => <MiniMeter meter={m} />}</For>
                        </span>
                      </span>
                      <Show when={row.subLine}><span class="lp-brow-sub">{row.subLine}</span></Show>
                    </button>
                  </Show>
                </Show>
              )}</For>
            </div>
          </Show>
        </div>
      )}</For>
      <Show when={props.model.others?.length}>
        <div class="lp-others">
          <div class="lp-odiv">
            <span>{props.model.othersHead}</span>
            <span>{props.model.othersMeta}</span>
          </div>
          <div class="lp-opills">
            <For each={props.model.others}>{(one) => (
              <button type="button" class="lp-opill" title={one.title} onClick={() => props.actions?.openProvider?.(one.provider)}>
                <svg viewBox="0 0 16 16" aria-hidden="true" style={{ color: one.color || undefined }}>
                  <use href={`#${one.icon}`} />
                </svg>
                <span>{one.label}</span>
                <i class={`lp-odot ${one.state}`} aria-hidden="true"></i>
              </button>
            )}</For>
          </div>
        </div>
      </Show>
    </Show>
  );
}

export function mountLimPop(host, extras = {}) {
  return mountView(
    host.querySelector(".lp-body"),
    LimPop,
    {
      key: "limpop",
      empty: "",
      opensSay: "",
      openProviderSay: "",
      retrySay: "",
      othersHead: "",
      othersMeta: "",
      accounts: [],
      groups: [],
      others: []
    },
    extras
  );
}

function ResPop(props) {
  return (
    <>
      <div class={`limit ${props.model.heat}`}>
        <span class="top"><span class="name">{props.model.title}</span><span class="pct">{props.model.said}</span></span>
        <span class="track"><i class="fill" style={{ width: props.model.width }}></i></span>
      </div>
      <Show when={props.model.notes.length}>
        <ul class="rs-notes"><For each={props.model.notes}>{(note) => <li>{note}</li>}</For></ul>
      </Show>
      <For each={props.model.groups}>{(group) => (
        <>
          <h4>{group.label}</h4>
          <ul class="rs-rows">
            <For each={group.rows}>{(row) => (
              <li classList={{ plain: !row.pick }}>
                <Show when={row.pick}>
                  <input type="checkbox" id={`rs-${row.key}`} checked={row.pick.checked} disabled={props.model.busy} onChange={(ev) => props.actions?.pick(row.key, ev.currentTarget.checked)} />
                </Show>
                <label for={row.pick ? `rs-${row.key}` : undefined}><span class="rs-name">{row.name}</span><Show when={row.sub}><span class="rs-sub">{row.sub}</span></Show></label>
                <span class="rs-size">{row.size}</span>
              </li>
            )}</For>
          </ul>
        </>
      )}</For>
      <Show when={props.model.act}>{(act) => (
        <button type="button" class="rs-act" disabled={act().disabled} onClick={() => props.actions?.free()}>{act().label}</button>
      )}</Show>
      <Show when={props.model.link}>{(link) => (
        <button type="button" class="rs-link" onClick={() => props.actions?.open(link().goes)}>{link().label}</button>
      )}</Show>
    </>
  );
}

export function mountResPop(host, extras = {}) {
  return mountView(host.querySelector(".rs-body"), ResPop, { key: "respop", kind: "memory", title: "", said: "", width: "0%", heat: "", notes: [], groups: [], act: null, link: null, busy: false }, extras);
}

function PrButton(props) {
  const host = props.host;
  createRenderEffect(() => { host.hidden = !props.model.shown; });
  createRenderEffect(on(() => [props.model.title, props.model.painted], ([title]) => { if (title) host.title = title; }));
  createRenderEffect(() => { if (props.model.hot !== undefined) host.classList.toggle("hot", props.model.hot); });
  createRenderEffect(() => host.setAttribute("aria-expanded", props.model.expanded ? "true" : "false"));
  return (
    <Show
      when={props.model.rc}
      fallback={
        <Show when={props.model.lead} fallback={<span class="soft">{props.model.count}</span>}>
          <b>{props.model.lead}</b>{props.model.word}<span class="soft">{props.model.count}</span>
        </Show>
      }
    >
      <Show when={props.model.tone}><i class={`rc-dot ${props.model.tone}`} aria-hidden="true"></i></Show>
      <b>{props.model.lead}</b><span>{props.model.word}</span>
    </Show>
  );
}

export function mountPrButton(host) {
  return mountView(host, PrButton, { key: "prbtn", shown: !host.hidden, expanded: false, lead: "", word: "", count: "" }, { host });
}

function PrRow(props) {
  return (
    <li
      class={props.row.gone ? "gone" : ""}
      data-ci={props.row.ci}
      data-key={props.row.prKey}
      onClick={() => props.actions.open(props.row.prKey)}
    >
      <span class="mk"><Raw html={props.row.mark} /></span>
      <div class="body">
        <div class="top">
          <span>{props.row.where}</span>
          <Show when={props.row.flag}><span class="chip" data-state={props.row.flag}>{props.row.flag}</span></Show>
          <span class="seat">
            <Show when={props.row.seatNone} fallback={props.row.seat}><span class="none">{props.row.seat}</span></Show>
          </span>
          <span class="when">{props.row.when}</span>
        </div>
        <p class="subject">{props.row.subject}</p>
        <div class="acts">
          <Show when={props.row.why}><span class="why">{props.row.why}</span></Show>
          <div class="btns">
            <For each={props.row.acts}>{(one) => (
              <button
                class={`t-act ${one.tone}${one.busy ? " busy" : ""}`}
                disabled={one.busy}
                aria-busy={one.busy ? "true" : undefined}
                data-act={one.act}
                data-key={props.row.prKey}
                data-check={one.check}
                onClick={(ev) => { ev.stopPropagation(); props.actions.act(props.row.prKey, one.act, one.check, ev.currentTarget); }}
              >
                <Show when={one.busy}><i class="spinner" aria-hidden="true"></i></Show>{one.label}
              </button>
            )}</For>
          </div>
        </div>
      </div>
    </li>
  );
}

function PrRows(props) {
  return (
    <For each={props.model.rows}>{(row) => (
      <Show when={row.kind === "pr"} fallback={<li class={row.kind === "sec" ? "pp-sec" : "pp-empty"}>{row.text}</li>}>
        <PrRow row={row} actions={props.actions} />
      </Show>
    )}</For>
  );
}

export function mountPrPop(host, extras = {}) {
  const [model, setModel] = createStore({ key: "prpop", open: false, placed: 0, rows: [], empty: true, count: "", bad: false });
  const list = host.querySelector(".pp-list");
  const tally = host.querySelector(".pp-count");
  list.textContent = "";
  host.dataset.view = "solid";
  const stop = createRoot((dispose) => {
    insert(list, () => <PrRows model={model} actions={extras.actions} />);
    createEffect(() => { tally.textContent = model.count; });
    createEffect(() => { if (!model.empty) tally.classList.toggle("bad", model.bad); });
    createRenderEffect(() => {
      host.hidden = !model.open;
      if (!model.open) host.style.right = "";
    });
    createEffect(on(() => [model.open, model.placed], ([open]) => {
      const frame = host.offsetParent;
      if (!open || !frame) return;
      const seat = extras.button.getBoundingClientRect();
      const edge = Math.min(innerWidth - 6, Math.max(seat.right, host.offsetWidth + 6));
      host.style.right = `${Math.round(frame.getBoundingClientRect().right - edge)}px`;
    }));
    return dispose;
  });
  return {
    show(next) { setModel(reconcile(next, { key: "key" })); },
    dispose() { stop(); delete host.dataset.view; }
  };
}

function Mode(props) {
  let said;
  createEffect(() => { props.host.hidden = !props.model.holding; });
  createEffect(() => { props.host.classList.toggle("holding", !!props.model.holding); });
  createEffect(() => { said.textContent = props.model.txt; });
  return (
    <>
      <span class="dot"></span>
      <span id="mode-txt" ref={said}></span>
    </>
  );
}

export function mountHold(host) {
  return mountView(host, Mode, { key: "mode", holding: false, txt: "" }, { host });
}
