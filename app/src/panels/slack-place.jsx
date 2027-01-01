import { For, Show } from "solid-js";
import { mountView } from "../view.jsx";
import { Raw } from "../raw.jsx";

function Slack(props) {
  const m = () => props.model;
  return (
    <Show when={!m().waiting} fallback={<div class="kp-wait" role="status"><div class="kp-set" aria-hidden="true"><div class="kp-set-text"><i class="kp-sk" style={{ width: "150px" }}></i><i class="kp-sk low" style={{ width: "320px" }}></i></div><i class="kp-sk pill"></i></div></div>}>
      <div class="kp-set" role="status">
        <div class="kp-set-text"><b class={m().tone ? `kp-tone ${m().tone}` : undefined}>{m().title}</b><Show when={m().said}><p>{m().said}</p></Show></div>
        <Show when={m().connect}><button type="button" class="cell-bt main" id="slack-place-connect" disabled={m().busy} onClick={() => props.act.connect()}>{m().connect}</button></Show>
        <Show when={m().forget}><button type="button" class="cell-bt" id="slack-place-forget" onClick={() => props.act.forget()}>{m().forget}</button></Show>
        <Show when={m().again}><button type="button" class="cell-bt" onClick={() => props.act.again()}>{m().again}</button></Show>
      </div>
      <Show when={m().code}>
        <div class="sk-code"><output data-no-t>{m().code}</output><button type="button" class="cell-bt main" onClick={() => props.act.copy(m().code)}>{m().copySay}</button><button type="button" class="cell-bt txt" onClick={() => props.act.cancel()}>{m().cancelSay}</button></div>
      </Show>
      <Show when={m().chatsSay}>
        <section class="sk-chats"><h3>{m().chatsSay}</h3>
          <Show when={m().chats.length} fallback={<p class="kp-none">{m().chatsNone}</p>}>
            <ul><For each={m().chats}>{(one) => <li><button type="button" class="kp-go" onClick={() => props.act.open(one.name)}><i class={`rc-dot ${one.dot}`} aria-hidden="true"></i><span>{one.title}</span><span class="kp-i"><Raw html={props.icons.next} /></span></button></li>}</For></ul>
          </Show>
        </section>
      </Show>
    </Show>
  );
}

export function mountSlack(host, extras) {
  return mountView(host, Slack, { waiting: true, title: "", tone: "", said: "", connect: "", busy: false, forget: "", again: "", code: "", copySay: "", cancelSay: "", chatsSay: "", chatsNone: "", chats: [] }, extras);
}
