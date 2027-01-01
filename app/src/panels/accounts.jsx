import { createSignal, For, Show } from "solid-js";
import { Raw } from "../raw.jsx";

const Ico = (props) => <span class="kp-i"><Raw html={props.html} /></span>;

function AccountsWaiting(props) {
  return (
    <div class="kp-wait" role="status" aria-label={props.say}>
      <For each={[2, 1]}>{(rows) => (
        <div class="ac-group" aria-hidden="true">
          <header><i class="kp-sk round"></i><i class="kp-sk" style={{ width: "88px" }}></i></header>
          <For each={Array.from({ length: rows }, (_, at) => at)}>{(at) => (
            <div class="ac-row"><span></span><i class="kp-sk" style={{ width: `${[132, 96][at]}px` }}></i><i class="kp-sk" style={{ width: "148px" }}></i><span></span><i class="kp-sk low" style={{ width: `${[210, 176][at]}px` }}></i><i class="kp-sk thin"></i></div>
          )}</For>
        </div>
      )}</For>
    </div>
  );
}

export function Waiting(props) {
  return (
    <div class="kp-wait" role="status" aria-label={props.say}>
      <For each={Array.from({ length: props.rows || 3 }, (_, at) => at)}>{(at) => (
        <div class="kp-wait-row" aria-hidden="true"><i class="kp-sk" style={{ width: `${[34, 26, 41, 30][at % 4]}%` }}></i><i class="kp-sk thin"></i></div>
      )}</For>
    </div>
  );
}

function Mark(props) {
  return <span class={`ac-mark ${props.id}`} style={{ "--pv-color": props.color }}><svg viewBox="0 0 16 16" aria-hidden="true"><use href={`#i-${props.id}`} /></svg></span>;
}

function Use(props) {
  return (
    <Show when={props.use}>
      <span class="ac-use" classList={{ full: props.use.tone === "full" }}>{props.use.say}</span>
    </Show>
  );
}

function Rename(props) {
  return (
    <form class="ac-drawer" data-pv-rename-form={props.row.name} data-pv-of={props.row.provider}>
      <label class="kp-field"><span>{props.row.labelSay}</span>
        <input data-pv-rename-input={props.row.name} value={props.row.label || props.row.title} maxlength="32" autocomplete="off" spellcheck="false" /></label>
      <span class="ac-acts"><button type="submit" class="cell-bt main">{props.row.saveSay}</button><button type="button" class="cell-bt txt" onClick={() => props.act.closeDrawer()}>{props.row.cancelSay}</button></span>
    </form>
  );
}

function Limit(props) {
  return (
    <form class="ac-drawer" data-pv-api-form={props.row.name} data-pv-of={props.row.provider}>
      <label class="kp-field"><span>{props.row.budgetSay}</span><input data-pv-budget-input={props.row.name} type="number" min="1" step="1" value={props.row.budgetUsd} /></label>
      <label class="kp-field"><span>{props.row.renewsSay}</span><input data-pv-renews-input={props.row.name} type="number" min="1" max="28" step="1" value={props.row.renewsOn} /></label>
      <span class="ac-acts"><button type="submit" class="cell-bt main">{props.row.saveSay}</button><button type="button" class="cell-bt txt" onClick={() => props.act.closeDrawer()}>{props.row.cancelSay}</button></span>
    </form>
  );
}

function Account(props) {
  const row = () => props.row;
  return (
    <li class="ac-row" classList={{ off: row().use?.tone === "off", out: row().trouble }} data-ac-row={row().name}>
      <Show when={row().canMove} fallback={<span></span>}>
        <button type="button" class="ac-grip" aria-label={row().moveSay} title={row().moveHint}
          onPointerDown={(ev) => props.act.drag(row().provider, row().name, ev)} on:keydown={(ev) => props.act.nudge(row().provider, row().name, ev)}><Ico html={props.icons.grip} /></button>
      </Show>
      <div class="ac-who">
        <b title={row().titleHint || undefined}>{row().title}</b>
        <Show when={row().inUse}><em title={row().inUseHint}>{row().inUse}</em></Show>
        <Show when={row().take}><button type="button" class="ac-take" onClick={() => props.act.use(row().provider, row().name)}>{row().take}</button></Show>
      </div>
      <Show when={row().finish} fallback={<Use use={row().use} />}>
        <button type="button" class="cell-bt" data-pv-signin={row().name} onClick={() => props.act.signIn(row().provider, row().name)}>{row().finish}</button>
      </Show>
      <button type="button" class="cell-ib" aria-haspopup="menu" aria-label={row().moreSay} title={row().moreSay} data-pv-menu={row().name} onClick={(ev) => props.act.accountMenu(row().provider, row().name, ev.currentTarget)}><Raw html={props.icons.more} /></button>
      <Show when={row().said || row().chats}>
        <p class="ac-said"><span>{row().said}</span><Show when={row().chats}><button type="button" class="ac-chats" onClick={() => props.act.chats()}>{row().chats}</button></Show></p>
      </Show>
      <Show when={row().use?.bar}><i class="ac-bar" classList={{ full: row().use.tone === "full" }} role="img" aria-label={row().use.say} style={{ "--p": row().use.pct / 100 }}></i></Show>
      <Show when={row().drawer === "rename"}><Rename row={row()} act={props.act} /></Show>
      <Show when={row().drawer === "edit-api"}><Limit row={row()} act={props.act} /></Show>
    </li>
  );
}

function Add(props) {
  const a = () => props.add;
  const [key, setKey] = createSignal("");
  return (
    <div class="ac-add">
      <Show when={!a().byKey} fallback={
        <>
          <label class="kp-field"><span>{a().nameSay}</span><input id="pv-api-name" autocomplete="off" spellcheck="false" maxlength="31" value={a().suggested} aria-describedby="pv-api-name-err" /></label>
          <p class="kp-err" id="pv-api-name-err" role="alert" hidden></p>
          <label class="kp-field wide ac-key"><span>{a().keySay}</span><input id="pv-key" type="password" autocomplete="off" spellcheck="false" placeholder={a().keyHint} aria-describedby="pv-key-read pv-key-err" onInput={(ev) => setKey(ev.currentTarget.value)} /><em id="pv-key-read" role="status">{a().readKey(key())}</em></label>
          <p class="kp-err" id="pv-key-err" role="alert" hidden></p>
          <label class="kp-field"><span>{a().budgetSay}</span><input id="pv-budget" type="number" min="1" step="1" value="180" /></label>
          <label class="kp-field"><span>{a().renewsSay}</span><input id="pv-renews" type="number" min="1" max="28" step="1" value="1" /></label>
        </>
      }>
        <label class="kp-field"><span>{a().nameSay}</span><input id="pv-name" autocomplete="off" spellcheck="false" maxlength="31" value={a().suggested} aria-describedby="pv-name-err" /></label>
        <p class="kp-err" id="pv-name-err" role="alert" hidden></p>
      </Show>
      <span class="ac-acts">
        <Show when={a().byKey} fallback={<button type="button" class="cell-bt main" id="pv-signin">{a().goSay}</button>}>
          <button type="button" class="cell-bt main" id="pv-apikey">{a().saveSay}</button>
        </Show>
        <button type="button" class="cell-bt txt" data-pv-add-cancel="1">{a().cancelSay}</button>
        <Show when={a().canKey}><button type="button" class="ac-other" data-pv-add-mode={a().byKey ? "oauth" : "api"}>{a().otherWay}</button></Show>
      </span>
    </div>
  );
}

function Group(props) {
  const g = () => props.group;
  return (
    <section class="ac-group" classList={{ off: !g().on }} data-ac-group={g().id} aria-label={g().name}>
      <header>
        <Mark id={g().id} color={g().color} />
        <h2>{g().name}</h2>
        <Show when={!g().on}><span class="ac-state">{g().offSay}</span><button type="button" class="cell-bt" onClick={() => props.act.toggle(g().id, true)}>{g().turnOn}</button></Show>
        <Show when={g().canAdd}><button type="button" class="cell-bt" data-pv-add-toggle={g().id} onClick={() => props.act.add(g().id)}>{g().addSay}</button></Show>
        <button type="button" class="cell-ib" aria-haspopup="menu" aria-label={g().moreSay} title={g().moreSay} data-ac-more={g().id} onClick={(ev) => props.act.groupMenu(g().id, ev.currentTarget)}><Raw html={props.icons.more} /></button>
      </header>
      <Show when={g().news}>{(news) => (
        <p class="ac-news" classList={{ worry: news().worry, busy: news().busy }} role={news().busy ? "status" : undefined}><span title={news().hint || undefined}>{news().say}</span>
          <Show when={news().go}><button type="button" class="cell-bt" onClick={() => props.act.update(g().id)}>{news().go}</button></Show></p>
      )}</Show>
      <Show when={g().rows.length}><ul class="ac-rows"><For each={g().rows}>{(row) => <Account row={row} icons={props.icons} act={props.act} />}</For></ul></Show>
      <Show when={g().empty && !g().adding}>
        <div class="ac-none"><span>{g().empty}</span><button type="button" class="cell-bt main" onClick={() => props.act.signIn(g().id, "default")}>{g().enter}</button></div>
      </Show>
      <Show when={g().adding}><Add add={g().adding} act={props.act} /></Show>
      <Show when={g().signingIn}><div id="pv-login" data-no-t></div></Show>
      <Show when={g().toast}><p class="ac-toast" role="status">{g().toast}</p></Show>
    </section>
  );
}

function Others(props) {
  const o = () => props.others;
  return (
    <section class="ac-others" classList={{ alone: o().alone }}>
      <Show when={!o().alone}>
        <button type="button" class="ac-fold" aria-expanded={String(o().open)} onClick={() => props.act.others()}>
          <b>{o().say}</b><span>{o().open ? "" : o().names}</span><Ico html={props.icons.down} />
        </button>
      </Show>
      <Show when={o().open}>
        <ul class="ac-installs"><For each={o().rows}>{(row) => (
          <li><Mark id={row.id} color={row.color} /><b>{row.name}</b>
            <Show when={row.said}><span>{row.said}</span></Show>
            <Show when={!row.busy} fallback={<span class="kp-busy" role="status">{row.busySay}</span>}>
              <Show when={row.go}><button type="button" class="cell-bt" onClick={() => props.act.install(row.id)}>{row.go}</button></Show>
            </Show></li>
        )}</For></ul>
      </Show>
    </section>
  );
}

function Back(props) {
  return <button type="button" class="ac-back" data-ac-back onClick={() => props.act.home()}><Ico html={props.icons.back} />{props.say}</button>;
}

function ChatLogin(props) {
  const row = () => props.row;
  return (
    <li class="ac-chat" style={{ "--depth": Math.min(4, row().depth) }}>
      <i class={`rc-dot ${row().dot}`} aria-hidden="true"></i>
      <b title={row().title}>{row().title}</b>
      <Show when={!row().locked} fallback={<span class="ac-locked" title={row().lockedSay}>{row().providerName}</span>}>
        <span class="kp-pick"><select aria-label={row().pickSay} data-cl-pick={row().name} onChange={(ev) => props.act.chatsMove(row().name, ev.currentTarget.value)}>
          <For each={row().options}>{(one) => <option value={one.value} selected={one.value === row().current}>{one.label}</option>}</For>
        </select><Ico html={props.icons.down} /></span>
      </Show>
      <Show when={row().kidsCount > 0 && !row().locked}>
        <label class="ac-along"><input type="checkbox" checked={row().along} onChange={(ev) => props.act.chatsAlong(row().name, ev.currentTarget.checked)} /><span>{row().alongSay}</span></label>
      </Show>
      <Show when={row().pending}><p class="ac-note">{row().pendingSay} <button type="button" onClick={() => props.act.chatsUndo(row().name)}>{row().undoSay}</button></p></Show>
      <Show when={row().said}><p class="ac-note" classList={{ worry: row().saidTone === "warn" }} role="status">{row().said}</p></Show>
    </li>
  );
}

function Chats(props) {
  const c = () => props.chats;
  return (
    <>
      <h1>{c().title}</h1>
      <input class="kp-search" type="search" placeholder={c().queryHint} aria-label={c().queryHint} value={c().query} onInput={(ev) => props.act.chatsQuery(ev.currentTarget.value)} />
      <Show when={c().rows.length} fallback={<p class="kp-none">{c().none}</p>}>
        <ul class="ac-chat-rows"><For each={c().rows}>{(row) => <ChatLogin row={row} icons={props.icons} act={props.act} />}</For></ul>
      </Show>
    </>
  );
}

function Models(props) {
  const m = () => props.models;
  return (
    <>
      <h1>{m().title}</h1>
      <Show when={!m().waiting} fallback={<Waiting rows={4} say={m().title} />}>
        <Show when={!m().hint} fallback={<p class="kp-none">{m().hint}</p>}>
          <For each={m().groups}>{(group) => (
            <section class="ac-models">
              <Show when={group.name}><h2>{group.name}</h2></Show>
              <ul><For each={group.rows}>{(row) => (
                <li><b>{row.label}</b><Show when={row.isDefault}><em>{row.defaultSay}</em></Show><Show when={row.isNew}><em>{row.newSay}</em></Show><Show when={row.context}><span class="ctx">{row.context}</span></Show><p>{row.description || row.value}</p></li>
              )}</For></ul>
            </section>
          )}</For>
        </Show>
        <Show when={m().update}><p class="kp-none">{m().update}</p></Show>
      </Show>
    </>
  );
}

function List(props) {
  const m = () => props.model;
  return (
    <>
      <h1>{m().title}</h1>
      <Show when={!m().trouble} fallback={<div class="ac-none"><span role="alert">{m().trouble}</span><button type="button" class="cell-bt" onClick={() => props.act.again()}>{m().againSay}</button></div>}>
        <Show when={!m().waiting} fallback={<AccountsWaiting say={m().title} />}>
          <Show when={m().none}><p class="kp-none">{m().none}</p></Show>
          <For each={m().groups}>{(group) => <Group group={group} icons={m().icons} act={props.act} />}</For>
          <Show when={m().chatsLink}><button type="button" class="ac-link" data-ac-chats onClick={() => props.act.chats()}>{m().chatsLink}<Ico html={m().icons.next} /></button></Show>
          <Show when={m().others}><Others others={m().others} icons={m().icons} act={props.act} /></Show>
        </Show>
      </Show>
    </>
  );
}

export function AccountsPlace(props) {
  const m = () => props.model;
  return (
    <div class="kp-col">
      <Show when={m().view !== "list"}><Back icons={m().icons} say={m().backSay} act={props.act} /></Show>
      <Show when={m().view === "list"}><List model={m()} act={props.act} /></Show>
      <Show when={m().view === "chats"}><Chats chats={m().chats} icons={m().icons} act={props.act} /></Show>
      <Show when={m().view === "models"}><Models models={m().models} /></Show>
      <Show when={m().view === "setup"}><h1>{m().setup.title}</h1><div id="pv-form" data-no-t></div><Show when={m().setup.version}><p class="kp-none">{m().setup.version}</p></Show></Show>
    </div>
  );
}
