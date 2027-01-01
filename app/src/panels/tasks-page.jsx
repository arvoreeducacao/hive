import { For, Show } from "solid-js";
import { Raw } from "../raw.jsx";
import { Glyph, Lost } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

const Face = (props) => <Show when={props.html} fallback={<span class="ta-bot"><Raw html={props.icon} /></span>}><Raw html={props.html} /></Show>;

const GroupMark = (props) => (
  <span class="ta-mark" classList={{ big: props.big, photo: props.icon.kind === "image" }} style={{ "--c": props.icon.colour }} aria-hidden="true">
    <Show when={props.icon.kind === "image"}><img src={props.icon.src} alt="" /></Show>
    <Show when={props.icon.kind === "icon"}><svg><use href={props.icon.sprite} /></svg></Show>
    <Show when={props.icon.kind === "letter"}>{props.icon.letter}</Show>
  </span>
);

const Tick = (props) => <input type="checkbox" class="kp-check" checked={props.on} disabled={props.off} aria-label={props.say} title={props.say} onChange={() => props.flip()} />;

const Links = (props) => <For each={props.links}>{(link) => <a class="ta-link" href={link.href} target="_blank" rel="noreferrer">{link.say}</a>}</For>;

const SeatSaid = (props) => <><span class={`rc-dot ${props.seat.state}`} aria-hidden="true" />{props.seat.say}</>;

const Seat = (props) => (
  <Show when={props.go} fallback={<span class="ta-seat"><SeatSaid seat={props.seat} /></span>}>
    <button type="button" class="ta-seat" data-task-seat title={props.say} onClick={() => props.go()}><SeatSaid seat={props.seat} /></button>
  </Show>
);

function SideRow(props) {
  return (
    <button type="button" class="mm-row" data-list={props.go} aria-selected={props.row.on ? "true" : "false"} role="option" onClick={() => props.actions.section(props.go)}>
      {props.children}<span class="mm-name">{props.row.say}</span><Show when={props.row.n}><span class="mm-said" classList={{ hot: props.row.hot }}>{props.row.n}</span></Show>
    </button>
  );
}

function Side(props) {
  const m = () => props.model;
  return (
    <aside class="mm-side">
      <h2>{m().title}</h2>
      <Show when={m().ready}>
        <input class="kp-search" type="search" data-tasks-search aria-label={m().search.say} placeholder={m().search.say} autocomplete="off" spellcheck={false} value={m().search.value} onInput={(ev) => props.actions.search(ev.currentTarget.value)} />
        <div class="mm-list" role="listbox" aria-label={m().title}>
          <For each={m().lists}>{(row) => <SideRow row={row} go={row.key} actions={props.actions}><Glyph html={row.icon} /></SideRow>}</For>
          <Show when={m().groups.length || m().newGroup}><h4>{m().groupsSay}</h4></Show>
          <For each={m().groups}>{(row) => <SideRow row={row} go={`group:${row.key}`} actions={props.actions}><GroupMark icon={row.icon} /></SideRow>}</For>
          <Show when={m().newGroup}><button type="button" class="mm-row" data-new-group aria-selected={m().newGroup.on ? "true" : "false"} role="option" onClick={() => props.actions.newGroup()}><Glyph html={m().icons.plus} /><span class="mm-name">{m().newGroup.say}</span></button></Show>
          <Show when={m().people.length}><h4>{m().peopleSay}</h4></Show>
          <For each={m().people}>{(row) => <SideRow row={row} go={`dev:${row.key}`} actions={props.actions}><Raw html={row.face} /></SideRow>}</For>
        </div>
      </Show>
      <Show when={m().view === "wait"}><div class="mm-list"><Waiting shape="list" say={m().waitSay} /></div></Show>
    </aside>
  );
}

function Row(props) {
  const r = () => props.row;
  return (
    <li class="kp-item ta-row" classList={{ done: r().done }} data-task={r().key}>
      <Tick on={r().done} off={!r().canCheck} say={r().checkSay} flip={() => props.actions.toggle(r().key, !r().done)} />
      <button type="button" class="kp-open" onClick={() => props.actions.open(r().key)}>
        <span class="kp-set-text"><b>{r().text}</b><span>{r().said}<Show when={r().talk}>{" · "}<i classList={{ hot: r().hot }}>{r().talk}</i></Show></span></span>
      </button>
      <Links links={r().links} />
      <Show when={r().seat}><Seat seat={r().seat} go={r().goSay && (() => props.actions.openChat(r().key))} say={r().goSay} /></Show>
      <Show when={r().startSay}><button type="button" class="cell-ib" data-task-begin aria-label={r().startSay} title={r().startSay} onClick={() => props.actions.start(r().key)}><Glyph html={props.icon} /></button></Show>
    </li>
  );
}

function List(props) {
  const m = () => props.model;
  return (
    <>
      <header class="kp-head">
        <Show when={m().head.group}><GroupMark icon={m().head.group.icon} big /></Show>
        <div class="kp-set-text"><h1>{m().head.title}</h1><Show when={m().head.facts}><p>{m().head.facts}</p></Show></div>
        <Show when={m().head.group}><button type="button" class="cell-bt" data-edit-group onClick={() => props.actions.editGroup(m().head.group.key)}>{m().head.group.editSay}</button></Show>
      </header>
      <Show when={!m().empty} fallback={<div class="kp-empty ta-none"><b>{m().empty.title}</b><Show when={m().empty.said}><p>{m().empty.said}</p></Show></div>}>
        <ul class="kp-items"><For each={m().rows}>{(row) => <Row row={row} icon={m().icons.begin} actions={props.actions} />}</For></ul>
      </Show>
    </>
  );
}

const Said = (props) => (
  <For each={props.parts}>{(bit) => <Show when={bit.kind !== "text"} fallback={bit.text}><span class="ta-call">{bit.kind === "loose" ? bit.text : `@${bit.text}`}</span></Show>}</For>
);

const People = (props) => (
  <div class="ta-people"><For each={props.people}>{(one) => (
    <label class="ta-person"><input type="checkbox" class="kp-check" checked={one.on} onChange={(ev) => props.pick(one.key, ev.currentTarget.checked)} /><Raw html={one.face} /><span>{one.say}</span></label>
  )}</For></div>
);

function Detail(props) {
  const d = () => props.detail;
  const a = props.actions;
  return (
    <>
      <button type="button" class="kp-back" data-task-back onClick={() => a.back()}><Glyph html={props.icons.back} />{d().back}</button>
      <header class="ta-head">
        <Tick on={d().done} off={!d().canCheck} say={d().checkSay} flip={() => a.toggle(d().key, !d().done)} />
        <div class="kp-set-text"><h1>{d().title}</h1><p>{d().facts}</p></div>
        <Show when={d().removeSay}><button type="button" class="cell-bt txt" data-task-remove onClick={(ev) => a.remove(d().key, ev.currentTarget.getBoundingClientRect())}>{d().removeSay}</button></Show>
      </header>
      <dl class="rt-facts">
        <Show when={d().who}><div>
          <dt>{d().who.say}</dt>
          <dd>
            <Show when={d().who.options} fallback={d().who.value}>
              <div class="kp-seg" role="group" aria-label={d().who.say} data-task-who><For each={d().who.options}>{(one) => <button type="button" data-key={one.key} aria-pressed={one.on ? "true" : "false"} onClick={() => a.share(d().key, one.key)}>{one.say}</button>}</For></div>
              <Show when={d().who.people}><Show when={d().who.people.length} fallback={<span class="rt-note">{d().who.nobody}</span>}><People people={d().who.people} pick={(dev, on) => a.person(d().key, dev, on)} /></Show></Show>
              <Show when={d().who.groups}><select class="kp-select" aria-label={d().who.say} onChange={(ev) => a.pickGroup(d().key, ev.currentTarget.value)}><For each={d().who.groups}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For></select></Show>
              <Show when={!d().who.people && !d().who.groups}><span class="rt-note">{d().who.hint}</span></Show>
            </Show>
          </dd>
        </div></Show>
        <Show when={d().chat}><div>
          <dt>{d().chat.say}</dt>
          <dd>
            <Show when={d().chat.seat} fallback={<span class="ta-quiet">{d().chat.none}</span>}><span class="ta-chat">{d().chat.seat.title}</span><Seat seat={d().chat.seat} /></Show>
            <Show when={d().chat.openSay}><button type="button" class="cell-bt" data-task-chat onClick={() => a.goto(d().chat.seat.name)}>{d().chat.openSay}</button></Show>
            <Show when={d().chat.startSay}><button type="button" class="cell-bt" data-task-start onClick={() => a.start(d().key)}>{d().chat.startSay}</button></Show>
          </dd>
        </div></Show>
        <Show when={d().hand}><div>
          <dt>{d().hand.say}</dt>
          <dd>
            <select class="kp-select" data-task-hand aria-label={d().hand.pick} onChange={(ev) => a.pickSeat(ev.currentTarget.value)}>
              <option value="">{d().hand.pick}</option><For each={d().hand.seats}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For>
            </select>
            <button type="button" class="cell-bt" disabled={!d().hand.ready} onClick={() => a.assign(d().key)}>{d().hand.go}</button>
          </dd>
        </div></Show>
        <Show when={d().links}><div><dt>{d().links.say}</dt><dd><Links links={d().links.rows} /></dd></div></Show>
      </dl>
      <section class="kp-part"><h2>{d().talkSay}</h2>
        <Show when={d().comments.length} fallback={<p class="kp-none">{d().quiet}</p>}>
          <ul class="kp-items"><For each={d().comments}>{(one) => (
            <li class="kp-item ta-comment"><Face html={one.face} icon={props.icons.chat} /><div class="kp-set-text"><b>{one.who}<small>{one.when}</small></b><p><Said parts={one.parts} /></p></div></li>
          )}</For></ul>
        </Show>
      </section>
    </>
  );
}

function GroupForm(props) {
  const f = () => props.form;
  const a = props.actions;
  let file;
  return (
    <div class="ta-form">
      <h1>{f().title}</h1>
      <label class="kp-field"><span>{f().nameSay}</span><input data-group-name autocomplete="off" spellcheck={false} maxlength="40" value={f().name} onInput={(ev) => a.formName(ev.currentTarget.value)} /></label>
      <div class="kp-field"><span>{f().pictureSay}</span>
        <div class="kp-seg" role="group" aria-label={f().pictureSay} data-group-mode><For each={f().modes}>{(one) => <button type="button" data-key={one.key} aria-pressed={one.on ? "true" : "false"} onClick={() => a.formMode(one.key)}>{one.say}</button>}</For></div>
      </div>
      <Show when={f().mode === "image"}>
        <div class="ta-photo"><Show when={f().imageSrc}><img src={f().imageSrc} alt="" /></Show><button type="button" class="cell-bt" onClick={() => file.click()}>{f().pickSay}</button><span class="ta-quiet">{f().pickHint}</span>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(ev) => { a.formPicture(ev.currentTarget.files?.[0]); ev.currentTarget.value = ""; }} /></div>
      </Show>
      <Show when={f().mode === "icon"}><div class="ta-icons"><For each={f().icons}>{(icon) => <button type="button" aria-label={icon.key.slice(2)} aria-pressed={icon.on ? "true" : "false"} onClick={() => a.formIcon(icon.key)}><svg><use href={icon.sprite} /></svg></button>}</For></div></Show>
      <Show when={f().mode !== "image"}>
        <div class="ta-colours"><Show when={f().mode === "letter"}><GroupMark icon={{ kind: "letter", letter: f().letter, colour: f().letterColour }} big /></Show>
          <For each={f().colours}>{(colour) => <button type="button" style={{ "--c": colour.css }} aria-label={colour.key} aria-pressed={colour.on ? "true" : "false"} onClick={() => a.formColour(colour.key)} />}</For></div>
      </Show>
      <div class="kp-field"><span>{f().membersSay}</span><People people={f().members} pick={a.formMember} /></div>
      <p class="mm-facts">{f().warn}</p>
    </div>
  );
}

const Calls = (props) => (
  <div class="ta-calls" role="listbox" aria-label={props.mention.say}>
    <For each={props.mention.items}>{(item) => (
      <button type="button" class="mm-row" role="option" aria-selected={item.on ? "true" : "false"} onMouseDown={(ev) => { ev.preventDefault(); props.actions.mention(item.key); }}><Face html={item.face} icon={props.chat} /><span class="mm-name">{item.name}</span><Show when={item.sub}><span class="mm-said">{item.sub}</span></Show></button>
    )}</For>
  </div>
);

function Composer(props) {
  const m = () => props.model;
  const a = props.actions;
  return (
    <form class="mm-foot ta-foot" onSubmit={(ev) => { ev.preventDefault(); a.submit(); }}>
      <Show when={m().mention}><Calls mention={m().mention} chat={m().icons.chat} actions={a} /></Show>
      <Show when={m().confirm}>
        <div class="ta-ask" role="alertdialog" aria-label={m().confirm.say}><p>{m().confirm.say}</p>
          <button type="button" class="cell-bt txt" onClick={() => a.cancelConfirm()}>{m().confirm.cancelSay}</button>
          <button type="button" class="cell-bt" onClick={() => a.confirmShare(false)}>{m().confirm.justSay}</button>
          <Show when={m().confirm.shareSay}><button type="button" class="cell-bt main" onClick={() => a.confirmShare(true)}>{m().confirm.shareSay}</button></Show></div>
      </Show>
      <input id="tk-in" class="kp-search" spellcheck={false} autocomplete="off" maxlength="2000" placeholder={m().composer.placeholder} aria-label={m().composer.placeholder} readOnly={m().busy}
        onInput={(ev) => a.typed(ev.currentTarget)} onKeyDown={(ev) => a.key(ev)} onBlur={() => setTimeout(() => a.typed({ value: "", selectionStart: 0 }), 120)} />
      <Show when={m().composer.who}><select class="kp-select" aria-label={m().composer.who.say} onChange={(ev) => a.addWho(ev.currentTarget.value)}><For each={m().composer.who.options}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For></select></Show>
      <button type="submit" class="cell-bt main" data-tasks-send disabled={m().busy}>{m().composer.send}</button>
    </form>
  );
}

export function TasksPage(props) {
  const m = () => props.model;
  const a = props.actions;
  return (
    <>
      <Side model={m()} actions={a} />
      <div class="mm-sheet">
        <div class="mm-read" data-tasks-view={m().view}>
          <Show when={m().told}><div class="mm-told"><p role={m().told.bad ? "alert" : "status"} classList={{ "kp-tone": m().told.bad, worry: m().told.bad }}>{m().told.say}</p><button type="button" class="cell-ib" aria-label={m().closeSay} onClick={() => a.hush()}><Glyph html={m().icons.x} /></button></div></Show>
          <Show when={m().view === "wait"}><Waiting shape="rows" /></Show>
          <Show when={m().lost}><Lost lost={m().lost} again={a.again} /></Show>
          <Show when={m().view === "list"}><List model={m()} actions={a} /></Show>
          <Show when={m().detail}><Detail detail={m().detail} icons={m().icons} actions={a} /></Show>
          <Show when={m().form}><GroupForm form={m().form} actions={a} /></Show>
        </div>
        <Show when={m().composer}><Composer model={m()} actions={a} /></Show>
        <Show when={m().form}><footer class="mm-foot"><button type="button" class="cell-bt txt" onClick={() => a.cancelForm()}>{m().form.cancelSay}</button><button type="button" class="cell-bt main" data-group-save disabled={m().busy} onClick={() => a.saveForm()}>{m().form.saveSay}</button></footer></Show>
      </div>
    </>
  );
}
