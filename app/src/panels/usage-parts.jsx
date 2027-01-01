import { For, Show } from "solid-js";

export const Stats = (props) => (
  <dl class="ug-stats"><For each={props.stats}>{(one) => (
    <div><dt>{one.label}</dt><dd>{one.value}<Show when={one.small}><small>{` ${one.small}`}</small></Show></dd></div>
  )}</For></dl>
);

export const Axis = (props) => <div class="ug-axis" aria-hidden="true"><For each={props.cols}>{(col) => <span>{col.axis}</span>}</For></div>;

export const Bars = (props) => (
  <figure class="ug-chart">
    <div class="ug-bars" role="img" aria-label={props.say}>
      <For each={props.bars.cols}>{(col) => (
        <div class="ug-col" classList={{ peak: !!col.top }} title={col.hint}><Show when={col.top}><b>{col.top}</b></Show><i style={{ height: `${col.height}%` }} /></div>
      )}</For>
    </div>
    <Axis cols={props.bars.cols} />
  </figure>
);
