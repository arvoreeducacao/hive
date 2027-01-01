import { For, Show } from "solid-js";
import { mountView } from "../view.jsx";

function KeyCell(props) {
  return (
    <b
      data-action={props.row.action}
      data-slot="direct"
      role="button"
      tabindex="0"
      aria-label={props.row.said}
      classList={{ muted: props.row.muted, unset: props.row.unset, capturing: props.row.capturing === "direct" }}
      title={props.row.title}
    >{props.row.label}</b>
  );
}

function KeyMenu(props) {
  return (
    <button
      type="button"
      class="keys-more"
      data-w="key-menu"
      data-action={props.row.action}
      aria-haspopup="menu"
      aria-label={props.row.menuSay}
      title={props.row.menuSay}
    >⋯</button>
  );
}

function ChordCell(props) {
  return (
    <i
      data-action={props.row.action}
      data-slot="chord"
      classList={{ unset: props.chord.unset, capturing: props.row.capturing === "chord" }}
      title={props.chord.title}
    >{props.chord.label}</i>
  );
}

function KeysGrid(props) {
  return (
    <>
      <div class="keys-bar">
        <Show when={props.model.cell} fallback={<span class="say">{props.model.summary}</span>}>
          <div class="set-text"><span class="set-title">{props.model.name}</span><p class="set-says">{props.model.summary}</p></div>
        </Show>
        <button class="ghost" type="button" data-w="keys-toggle" aria-expanded={String(props.model.open)}>{props.model.toggle}</button>
      </div>
      <Show when={props.model.open}>
        <p class="hint" innerHTML={props.model.edit}></p>
        <input class="keys-find" data-w="keys-find" type="search" spellcheck="false" autocomplete="off" placeholder={props.model.find} aria-label={props.model.find} value={props.model.filter} />
        <div class="keys-list" classList={{ "no-chord": !props.model.head.chord }}>
          <div class="keys-head">
            <span>{props.model.head.action}</span>
            <span>{props.model.head.direct}</span>
            <Show when={props.model.head.chord}><span>{props.model.head.chord}</span></Show>
          </div>
          <For each={props.model.groups}>{(group) => (
            <div class="keys-group" classList={{ fixed: !!group.fixed }}>
              <h3>{group.title}</h3>
              <For each={group.rows}>{(row) => (
                <div class="keys-row" classList={{ named: !!row.name }} data-action={row.fixed ? undefined : row.action}>
                  <Show when={row.name} fallback={<span class="desc">{row.desc}</span>}>
                    <span class="desc" title={props.model.cell ? row.desc : undefined}><span class="keys-name">{row.name}</span><span class="keys-says">{row.desc}</span><Show when={row.note}><span class="keys-note" role="status">{row.note}</span></Show></span>
                  </Show>
                  <Show when={!row.fixed} fallback={<b class="combo">{row.combo}</b>}>
                    <span class="keys-cell">
                      <KeyCell row={row} />
                      <KeyMenu row={row} />
                    </span>
                    <Show when={row.chord}>{(chord) => <ChordCell row={row} chord={chord()} />}</Show>
                  </Show>
                </div>
              )}</For>
            </div>
          )}</For>
          <Show when={props.model.empty}><div class="keys-empty">{props.model.empty}</div></Show>
        </div>
        <div class="keys-foot"><button class="ghost" type="button" data-w="keys-toggle" aria-expanded="true">{props.model.toggle}</button></div>
      </Show>
    </>
  );
}

function LeaderSwitch(props) {
  return (
    <div class="set-row">
      <div class="set-text"><label class="set-title" for={props.id}>{props.name}</label><p class="set-says">{props.says}</p></div>
      <div class="set-ctl">
        {props.children}
        <button type="button" class="flip" classList={{ on: props.on }} role="switch" aria-checked={String(!!props.on)} id={props.id}></button>
      </div>
    </div>
  );
}

function LeaderSwitches(props) {
  return (
    <>
      <LeaderSwitch id="t-leader" name={props.model.name} says={props.model.says} on={props.model.on}>
        <Show when={props.model.label}><b data-slot="leader" title={props.model.change}>{props.model.label}</b></Show>
      </LeaderSwitch>
      <Show when={props.model.on}>
        <LeaderSwitch id="t-direct" name={props.model.directName} says={props.model.directSays} on={props.model.directOn} />
      </Show>
    </>
  );
}

function KeysLeader(props) {
  return (
    <Show when={!props.model.cell} fallback={<LeaderSwitches model={props.model} />}>
    <Show when={props.model.on} fallback={
      <div>
        <span class="say">{props.model.off}</span>
        <button class="ghost" id="t-leader">{props.model.turn}</button>
      </div>
    }>
      <div>
        <span>{props.model.press}{" "}<b data-slot="leader" title={props.model.change}>{props.model.label}</b>{" "}{props.model.tail}</span>
        <button class="ghost" id="t-leader">{props.model.turn}</button>
      </div>
      <div>
        <span class="say">{props.model.direct}</span>
        <button class="ghost" id="t-direct">{props.model.flip}</button>
      </div>
    </Show>
    </Show>
  );
}

export function mountKeysGrid(host) {
  return mountView(host, KeysGrid, { open: false, summary: "", toggle: "", edit: "", find: "", filter: "", head: { action: "", direct: "", chord: null }, groups: [], empty: "" });
}

export function mountKeysLeader(host) {
  return mountView(host, KeysLeader, { on: false, press: "", label: "", change: "", tail: "", turn: "", direct: "", flip: "", off: "" });
}
