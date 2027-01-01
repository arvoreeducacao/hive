import { Show } from "solid-js";
import { Raw } from "../raw.jsx";

export const Glyph = (props) => <span class="kp-i"><Raw html={props.html} /></span>;

export function Lost(props) {
  return (
    <div class="kp-set" role="alert">
      <div class="kp-set-text"><b class="kp-tone worry">{props.lost.title}</b><Show when={props.lost.said}><p>{props.lost.said}</p></Show></div>
      <button type="button" class="cell-bt" data-page-again="1" onClick={() => props.again()}>{props.lost.again}</button>
    </div>
  );
}

export function Nothing(props) {
  return (
    <div class="kp-empty"><b>{props.empty.title}</b><p>{props.empty.said}</p>
      <Show when={props.empty.go}><button type="button" class="cell-bt main" onClick={() => props.go()}>{props.empty.go}</button></Show></div>
  );
}

export function Switch(props) {
  return (
    <button type="button" class="kp-switch" role="switch" aria-checked={String(!!props.on)} aria-label={props.label} title={props.title} disabled={props.off}
      onClick={(ev) => { ev.stopPropagation(); props.flip(); }}></button>
  );
}
