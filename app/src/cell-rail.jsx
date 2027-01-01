import { For, Show } from "solid-js";
import { mountView } from "./view.jsx";
import { Raw } from "./raw.jsx";

const byPointer = (ev, act) => { if (ev.pointerType !== "touch") act(); };

function RailButton(props) {
  const card = () => props.cards?.[props.item.card];
  const opensCard = () => !!props.item.card;
  return (
    <button
      type="button"
      class="cell-go"
      classList={{ on: props.item.on, hot: props.item.hot, dim: props.item.dim }}
      data-go={props.item.key}
      title={opensCard() ? undefined : props.item.title}
      aria-label={props.item.label}
      aria-pressed={opensCard() ? undefined : props.item.on ? "true" : "false"}
      aria-haspopup={opensCard() ? "dialog" : undefined}
      aria-expanded={opensCard() ? props.item.on ? "true" : "false" : undefined}
      onPointerEnter={(ev) => { if (opensCard()) byPointer(ev, card().came); }}
      onPointerLeave={(ev) => { if (opensCard()) byPointer(ev, card().left); }}
      onClick={(ev) => {
        ev.stopPropagation();
        if (opensCard()) card().press(ev.detail === 0);
        else props.go(props.item.key, ev.currentTarget);
      }}
    >
      <Show when={props.item.ring === undefined} fallback={<i class="cell-ring" style={{ "--p": `${props.item.ring}%` }} aria-hidden="true"></i>}>
        <Raw html={props.item.icon} />
      </Show>
      <Show when={props.item.hot}><em aria-hidden="true"></em></Show>
    </button>
  );
}

function CellRail(props) {
  return (
    <>
      <svg class="cell-seal" viewBox="8 6 88 88" aria-hidden="true"><path d="M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" /><circle cx="81.6" cy="70.6" r="9.5" /><circle class="cell-seek" cx="0" cy="0" r="9.5" /></svg>
      <For each={props.model.top}>{(item) => <RailButton item={item} go={props.go} cards={props.cards} />}</For>
      <span class="cell-gap"></span>
      <For each={props.model.foot}>{(item) => <RailButton item={item} go={props.go} cards={props.cards} />}</For>
    </>
  );
}

export function mountCellRail(host, extras = {}) {
  return mountView(host, CellRail, { key: "cell-rail", top: [], foot: [] }, extras);
}
