import { For, Show, onMount } from "solid-js";
import { Glyph, Lost, Nothing, Switch } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

function Mark(props) {
  return (
    <span class="xp-mark" classList={{ big: !!props.big }} aria-hidden="true">
      <Show when={props.one.logo} fallback={<Show when={props.one.icon} fallback={props.one.mark}><svg viewBox="0 0 16 16"><use href={`#${props.one.icon}`} /></svg></Show>}><img src={props.one.logo} alt="" /></Show>
    </span>
  );
}

function Mine(props) {
  const r = () => props.row;
  return (
    <li class="kp-item">
      <button type="button" class="kp-open" data-ex-item={r().key} onClick={() => props.actions.enter(r().key)}>
        <Mark one={r()} />
        <span class="kp-set-text"><b>{r().title}</b><span class={r().worry ? "kp-tone worry" : undefined}>{r().said}</span></span>
      </button>
      <Switch on={r().toggleOn} off={!r().canToggle} label={r().toggleSay} title={r().toggleTitle} flip={() => props.actions.toggle(r().name, !r().toggleOn)} />
    </li>
  );
}

function Field(props) {
  const f = () => props.field;
  const id = () => `xp-${f().key}`;
  const keep = (value) => props.actions.setting(props.name, f().key, value);
  const change = (ev) => {
    const raw = ev.currentTarget.value;
    if (f().type === "number" && (raw.trim() === "" || Number.isNaN(Number(raw)))) { ev.currentTarget.value = String(f().value); return; }
    if (f().type === "password" && raw === "") return;
    keep(f().type === "number" ? Number(raw) : raw);
    if (f().type === "password") ev.currentTarget.value = "";
  };
  const kind = () => (["number", "password"].includes(f().type) ? f().type : "text");
  return (
    <div class="kp-set">
      <div class="kp-set-text"><label for={id()}><b>{f().label}</b></label><Show when={f().description || f().missing}><p class={f().missing ? "kp-tone worry" : undefined} id={`${id()}-say`}>{f().description || f().requiredSay}</p></Show></div>
      <Show when={f().type === "boolean"}><Switch on={f().value} label={f().label} flip={() => keep(!f().value)} /></Show>
      <Show when={f().type === "dropdown"}>
        <select class="kp-select" id={id()} onChange={change}><For each={f().data}>{(row) => <option value={row.value} selected={row.value === f().value}>{row.title}</option>}</For></select>
      </Show>
      <Show when={f().type !== "boolean" && f().type !== "dropdown"}>
        <input class="kp-input" id={id()} type={kind()} value={String(f().value)} placeholder={f().placeholder} autocomplete={kind() === "password" ? "new-password" : "off"} spellcheck={false}
          aria-required={f().required ? "true" : undefined} aria-invalid={f().missing ? "true" : undefined} aria-describedby={f().description || f().missing ? `${id()}-say` : undefined} data-ex-setting={f().key} onChange={change} />
      </Show>
    </div>
  );
}

function Uninstall(props) {
  const u = () => props.uninstall;
  return (
    <section class="kp-part">
      <Show when={u().confirm} fallback={
        <div class="kp-set"><div class="kp-set-text"><b>{u().title}</b><p>{u().say}</p></div>
          <button type="button" class="cell-bt" disabled={u().busy} onClick={() => props.actions.uninstall(u().name)}>{u().busy ? u().busySay : u().go}</button></div>
      }>
        <div class="kp-set tall" role="alertdialog" aria-label={u().confirm.title}>
          <div class="kp-set-text"><b>{u().confirm.title}</b><p>{u().confirm.body}</p>
            <label class="kp-tick"><input type="checkbox" checked={u().confirm.forget} onChange={(ev) => props.actions.forget(ev.currentTarget.checked)} /> {u().confirm.forgetSay}</label></div>
          <button type="button" class="cell-bt" onClick={() => props.actions.cancel()}>{u().confirm.cancel}</button>
          <button type="button" class="cell-bt main" onClick={() => props.actions.confirm()}>{u().confirm.go}</button>
        </div>
      </Show>
    </section>
  );
}

function Back(props) {
  let button;
  onMount(() => { button.closest("section").scrollTop = 0; button.focus({ preventScroll: true }); });
  return <button type="button" class="kp-back" ref={button} onClick={() => props.go()}><Glyph html={props.icon} />{props.say}</button>;
}

function Inside(props) {
  const d = () => props.model.detail;
  return (
    <>
      <Back icon={props.model.icons.back} say={props.model.backSay} go={props.actions.leave} />
      <header class="xp-head"><Mark one={d()} big /><div class="kp-set-text"><h1>{d().title}</h1><p class={d().worry ? "kp-tone worry" : undefined}>{d().who}</p></div>
        <Switch on={d().toggleOn} off={!d().canToggle} label={d().toggleSay} title={d().toggleTitle} flip={() => props.actions.toggle(d().name, !d().toggleOn)} /></header>
      <p class="xp-say">{d().overview.description}</p>
      <Show when={d().problems.length}>
        <div class="kp-set" role="alert"><div class="kp-set-text"><For each={d().problems}>{(one) => <p class="kp-tone worry">{one.text}</p>}</For></div>
          <button type="button" class="cell-bt" onClick={() => props.actions.check()}>{props.model.againSay}</button></div>
      </Show>
      <Show when={d().fields.length}>
        <section class="kp-part"><h2>{props.model.setupSay}</h2><div class="kp-sets"><For each={d().fields}>{(field) => <Field field={field} name={d().name} actions={props.actions} />}</For></div></section>
      </Show>
      <Show when={d().uninstall}><Uninstall uninstall={d().uninstall} actions={props.actions} /></Show>
      <details class="xp-about"><summary>{props.model.aboutSay}</summary>
        <dl><For each={d().overview.rows}>{(row) => <><dt>{row.label}</dt><dd>{row.value}</dd></>}</For></dl></details>
    </>
  );
}

function Offered(props) {
  const c = () => props.card;
  return (
    <li class="kp-item">
      <button type="button" class="kp-open" data-ex-card={c().name} onClick={() => props.actions.card(c().name)}>
        <Mark one={c()} />
        <span class="kp-set-text"><b>{c().title}</b><span>{c().description}</span></span>
      </button>
      <Show when={c().primary || c().disabled} fallback={<span class="kp-state">{c().chip}</span>}>
        <button type="button" class="cell-bt" disabled={c().disabled} title={c().newerSay || undefined} data-ex-install={c().name} onClick={() => props.actions.install(c().name)}>{c().action}</button>
      </Show>
    </li>
  );
}

function OfferedInside(props) {
  const d = () => props.detail;
  return (
    <>
      <Back icon={props.model.icons.back} say={props.model.exploreSay} go={props.actions.back} />
      <header class="xp-head"><Mark one={d()} big /><div class="kp-set-text"><h1>{d().title}</h1><p>{d().where}</p></div>
        <button type="button" class="cell-bt" classList={{ main: d().primary }} disabled={d().disabled} data-ex-install={d().name}
          onClick={() => (d().primary ? props.actions.install(d().name) : props.actions.card(d().name))}>{d().action}</button></header>
      <p class="xp-say">{d().description}</p>
      <Show when={d().newerSay}><p class="kp-tone worry">{d().newerSay}</p></Show>
      <Show when={d().can.length}><section class="kp-part"><h2>{d().canCap}</h2><ul class="xp-can"><For each={d().can}>{(line) => <li>{line}</li>}</For></ul></section></Show>
      <p class="kp-none">{d().trust}</p>
    </>
  );
}

function Explore(props) {
  const s = () => props.model.store;
  return (
    <>
      <Show when={s().lost}><Lost lost={s().lost} again={props.actions.retry} /></Show>
      <Show when={s().warning}><p class="kp-none">{s().warning}</p></Show>
      <Show when={!s().loading} fallback={<Waiting shape="rows" say={s().loadingSay} />}>
        <Show when={s().any}>
          <input class="kp-search" type="search" spellcheck={false} value={s().query} placeholder={s().searchSay} aria-label={s().searchSay} data-ex-search="1" onInput={(ev) => props.actions.search(ev.currentTarget.value)} />
        </Show>
        <Show when={s().cards.length} fallback={<Show when={!s().lost}><p class="kp-none">{s().none}</p></Show>}>
          <ul class="kp-items"><For each={s().cards}>{(card) => <Offered card={card} actions={props.actions} />}</For></ul>
        </Show>
      </Show>
    </>
  );
}

function Installed(props) {
  return (
    <Show when={!props.model.empty} fallback={<Nothing empty={props.model.empty} go={() => props.actions.view("explore")} />}>
      <For each={props.model.groups}>{(group) => (
        <section class="kp-part"><h2>{group.label}</h2><ul class="kp-items"><For each={group.rows}>{(row) => <Mine row={row} actions={props.actions} />}</For></ul></section>
      )}</For>
    </Show>
  );
}

export function ExtensionsPage(props) {
  const m = () => props.model;
  const offered = () => m().view === "explore" && m().store?.detail;
  return (
    <div class="kp-col">
      <Show when={!m().detail} fallback={<Inside model={m()} actions={props.actions} />}>
        <Show when={!offered()} fallback={<OfferedInside model={m()} detail={offered()} actions={props.actions} />}>
          <header class="kp-head"><h1>{m().title}</h1>
            <div class="kp-seg" role="tablist" aria-label={m().title}>
              <For each={m().tabs}>{(tab) => <button type="button" role="tab" aria-selected={String(tab.on)} data-ex-view={tab.key} onClick={() => props.actions.view(tab.key)}>{tab.label}</button>}</For>
            </div>
          </header>
          <Show when={m().view !== "explore"} fallback={<Explore model={m()} actions={props.actions} />}>
            <Show when={m().waiting}><Waiting shape="rows" say={m().waiting} /></Show>
            <Show when={m().lost}><Lost lost={m().lost} again={props.actions.check} /></Show>
            <Show when={!m().waiting && !m().lost}><Installed model={m()} actions={props.actions} /></Show>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
