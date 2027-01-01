import { For, Show, createEffect, on, onCleanup, onMount } from "solid-js";
import { mountView } from "./view.jsx";

function Chip(props) {
  const chip = () => props.chip;
  return (
    <button
      type="button"
      class="a-chip"
      classList={{ lifting: chip().lifting, swap: chip().swap, at: chip().at }}
      draggable="true"
      data-key={chip().seat}
      data-i={chip().i}
      data-j={chip().j}
      data-state={chip().state}
      title={chip().title}
      on:click={(ev) => props.actions.chipClick(ev, chip().seat, chip().i, chip().j)}
      on:dragstart={(ev) => props.actions.chipDragStart(ev, chip().seat)}
      on:dragend={() => props.actions.chipDragEnd()}
    >
      <span class="st"><i style={{ background: chip().color }}></i>{chip().label}</span>
      <span class="nm">{chip().name}</span>
      <Show when={chip().errand}><span class="er">{chip().errand}</span></Show>
    </button>
  );
}

function Slot(props) {
  const slot = () => props.slot;
  return (
    <button
      type="button"
      class="a-slot"
      classList={{ hot: slot().hot, at: slot().at }}
      data-i={slot().i}
      data-j={slot().j}
      on:click={(ev) => props.actions.slotClick(ev, slot().i)}
    >{slot().text}</button>
  );
}

function Card(props) {
  const card = () => props.card;
  return (
    <div
      class="a-card"
      classList={{ here: card().here, full: card().full, taking: card().taking }}
      data-i={card().i}
      on:dragover={(ev) => props.actions.laneDragOver(ev, card().i)}
      on:dragleave={(ev) => props.actions.laneDragLeave(ev, card().i)}
      on:drop={(ev) => props.actions.laneDrop(ev, card().i)}
    >
      <div class="a-top"><i>{card().n}</i><span class="name">{card().name}</span><em>{card().count}</em></div>
      <div class="a-grid">
        <For each={card().cells}>{(cell) => (
          <Show when={cell.seat} fallback={<Slot slot={cell} actions={props.actions} />}>
            <Chip chip={cell} actions={props.actions} />
          </Show>
        )}</For>
      </div>
      <div class="a-note">{card().note}</div>
    </div>
  );
}

function Floor(props) {
  const inner = () => props.inner;
  return (
    <section class="floor here" on:click={(ev) => props.actions.floorClick(ev)}>
      <div class="surface"><div class="grid"></div>
        <div class="fl-blocks">
          <For each={inner().cards}>{(card) => <Card card={card} actions={props.actions} />}</For>
          <Show when={inner().room}>{(room) => (
            <button
              type="button"
              class="a-new"
              classList={{ hot: room().hot, at: room().at }}
              on:click={(ev) => props.actions.newClick(ev)}
              on:dragover={(ev) => props.actions.newDragOver(ev)}
              on:drop={(ev) => props.actions.newDrop(ev)}
            ><span class="plus">+</span><span class="t">{room().say}</span></button>
          )}</Show>
        </div>
      </div>
    </section>
  );
}

function ArrangeDeck(props) {
  const deck = () => props.model;
  const host = props.host;
  const scrim = (ev) => { if (ev.target === host) props.actions.close(); };
  onMount(() => host.addEventListener("mousedown", scrim));
  onCleanup(() => host.removeEventListener("mousedown", scrim));
  createEffect(on(() => [deck().on, deck().rise], ([shown]) => {
    host.classList.remove("up");
    host.hidden = !shown;
    if (!shown) return;
    void host.offsetWidth;
    host.classList.add("up");
  }));
  return (
    <Show when={deck().inner}>{(inner) => (
      <>
        <div class="glow"></div>
        <Show when={deck().head}><header class="fl-head"><h2>{deck().head}</h2></header></Show>
        <div class="scene">
          <div class="deck">
            <Floor inner={inner()} actions={props.actions} />
          </div>
        </div>
        <div class="fl-foot">
          <span class="say">{deck().say.lead}<em>{deck().say.em}</em>{deck().say.rest}</span>
          <span class="keys">
            <span><kbd>←</kbd><kbd>→</kbd>{` ${deck().keys.seat}`}</span>
            <span><kbd>space</kbd>{` ${deck().keys.pickUp}`}</span>
            <span><kbd>esc</kbd>{` ${deck().keys.close}`}</span>
          </span>
        </div>
      </>
    )}</Show>
  );
}

const DECK_SHUT = { key: "arrange", on: false, rise: 0, head: "", inner: null, say: { lead: "", em: "", rest: "" }, keys: { seat: "", pickUp: "", close: "" } };

export function mountArrangeDeck(host, actions) {
  return mountView(host, ArrangeDeck, DECK_SHUT, { actions, host });
}
