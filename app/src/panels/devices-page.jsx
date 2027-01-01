import { For, Show } from "solid-js";
import { Glyph, Lost } from "./page-parts.jsx";
import { PairQr } from "./pair-qr.jsx";
import { Waiting } from "./waiting.jsx";

function Row(props) {
  return (
    <li class="kp-item">
      <Show when={props.row.icon} fallback={<span class="kp-face" aria-hidden="true">{props.row.title.slice(0, 1)}</span>}><Glyph html={props.row.icon} /></Show>
      <div class="kp-set-text"><b>{props.row.title}</b><p>{props.row.said}</p></div>
      <Show when={props.row.state}><span class="kp-state">{props.row.state}</span></Show>
      <For each={props.row.acts}>{(act) => (
        <button type="button" class="cell-bt" classList={{ main: act.op === "allow" }} data-pt={act.op} data-key={act.dataKey} data-link={act.dataLink} data-check={act.dataCheck} aria-label={act.label}>{act.say}</button>
      )}</For>
    </li>
  );
}

function Group(props) {
  return (
    <section class="kp-part"><h2>{props.say}</h2>
      <Show when={props.rows.length} fallback={<p class="kp-none">{props.none}</p>}>
        <ul class="kp-items"><For each={props.rows}>{(row) => <Row row={row} />}</For></ul>
      </Show>
      {props.children}
    </section>
  );
}

function Code(props) {
  return (
    <div class="kp-code">
      <Show when={props.code.link}><PairQr link={props.code.link} label={props.code.qrSay} /></Show>
      <div><output data-no-t>{props.code.num}</output><p>{props.code.say}</p><p>{props.code.left}</p>
        <Show when={props.code.copies}><button type="button" class="cell-bt main" data-pt="copy" data-link={props.code.copies} data-said={props.code.copiedSay}>{props.code.copySay}</button></Show>
        <button type="button" class="cell-bt" data-pt="unpair">{props.code.closeSay}</button></div>
    </div>
  );
}

function MacForm(props) {
  const f = () => props.form;
  return (
    <form class="kp-mac" onSubmit={(ev) => { ev.preventDefault(); props.actions.macSend(); }}>
      <p>{f().help}</p>
      <label class="kp-field"><span>{f().linkSay}</span>
        <input id="mac-link" spellcheck={false} autocomplete="off" value={f().link} classList={{ wrong: !!f().why }} aria-describedby="mac-why" onInput={(ev) => props.actions.macTyped({ link: ev.currentTarget.value })} /></label>
      <Show when={f().asksCode}>
        <label class="kp-field"><span>{f().codeSay}</span>
          <input id="mac-code" spellcheck={false} autocomplete="off" value={f().code} aria-describedby="mac-why" onInput={(ev) => props.actions.macTyped({ code: ev.currentTarget.value })} /></label>
      </Show>
      <p class="kp-wrong" id="mac-why" role="alert">{f().why}</p>
      <div class="kp-mac-acts">
        <button type="submit" class="cell-bt main" disabled={f().busy}>{f().goSay}</button>
        <button type="button" class="cell-bt" data-pt="mac-close">{f().closeSay}</button>
      </div>
    </form>
  );
}

function Macs(props) {
  const m = () => props.macs;
  return (
    <Group say={m().say} rows={m().rows} none={m().none}>
      <Show when={m().form} fallback={<div class="kp-acts"><button type="button" class="cell-bt" data-pt={m().homeSay ? "mac-home" : "mac-new"}>{m().homeSay || m().connectSay}</button></div>}>
        {(form) => <MacForm form={form()} actions={props.actions} />}
      </Show>
    </Group>
  );
}

export function DevicesPage(props) {
  const m = () => props.model;
  return (
    <div class="kp-col">
      <h1>{m().title}</h1>
      <Show when={m().waiting}><Waiting shape="rows" say={m().waiting} /></Show>
      <Show when={m().lost}><Lost lost={m().lost} again={props.actions.again} /></Show>
      <Show when={m().devicesSay}>
        <Show when={m().said}><p class="kp-said" role="status">{m().said}</p></Show>
        <Show when={m().code}>{(code) => <Code code={code()} />}</Show>
        <Group say={m().devicesSay} rows={m().devices} none={m().devicesNone}>
          <Show when={m().behind}><p class="kp-none">{m().behind}</p></Show>
        </Group>
        <Group say={m().peopleSay} rows={m().people} none={m().peopleNone} />
        <div class="kp-acts">
          <button type="button" class="cell-bt main" data-pt="pair">{m().pairSay}</button>
          <button type="button" class="cell-bt" data-pt="invite">{m().inviteSay}</button>
          <button type="button" class="cell-bt" data-pt="pair-screen">{m().screenSay}</button>
          <button type="button" class="cell-bt txt" data-pt="pair-service">{m().serviceSay}</button>
        </div>
      </Show>
      <Show when={m().macs}><Macs macs={m().macs} actions={props.actions} /></Show>
    </div>
  );
}
