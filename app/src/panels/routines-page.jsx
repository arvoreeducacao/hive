import { For, Show } from "solid-js";
import { Glyph, Lost, Nothing, Switch } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

const Pick = (props) => (
  <label class="kp-field"><span>{props.say}</span>
    <select class="kp-select" data-rt={props.name} onChange={(ev) => props.pick(ev.currentTarget.value)}>
      <For each={props.options}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For>
    </select>
  </label>
);

const Either = (props) => (
  <div class="kp-field"><span>{props.say}</span>
    <div class="kp-seg" role="group" aria-label={props.say} data-rt={props.name}>
      <For each={props.options}>{(one) => <button type="button" data-key={one.key} aria-pressed={one.on ? "true" : "false"} onClick={() => { if (!one.on) props.pick(one.key); }}>{one.say}</button>}</For>
    </div>
  </div>
);

const Line = (props) => (
  <label class="kp-field" classList={{ [props.size]: !!props.size }}><span>{props.say}</span>
    <input data-rt={props.name} type={props.type || "text"} min={props.min} maxlength={props.max} autocomplete="off" spellcheck={false} placeholder={props.hint || ""} value={props.value} onInput={(ev) => props.write(ev.currentTarget.value)} />
    <Show when={props.note}><small>{props.note}</small></Show>
  </label>
);

function FormPage(props) {
  const f = () => props.form;
  const s = () => props.says;
  const set = (key) => (value) => props.actions.draft({ [key]: value });
  return (
    <form class="rt-page" data-rt-form={f().id || "new"} onSubmit={(ev) => { ev.preventDefault(); props.actions.save(); }}>
      <div class="mm-read rt-edit">
        <h1>{f().title}</h1>
        <Line name="name" say={s().name} max="60" value={f().name} write={set("name")} />
        <label class="kp-field mm-area rt-area"><span>{s().mission}</span><textarea data-rt="prompt" placeholder={s().missionHint} value={f().prompt} onInput={(ev) => set("prompt")(ev.currentTarget.value)} /></label>
        <div class="rt-line">
          <Pick name="trigger" say={s().when} options={f().triggers} pick={set("trigger")} />
          <Show when={f().weekday}><Pick name="weekday" say={s().day} options={f().weekday} pick={(value) => set("weekday")(Number(value))} /></Show>
          <Show when={f().date}><Line name="date" size="day" type="date" say={s().date} min={f().date.min} value={f().date.value} write={set("date")} /></Show>
          <Show when={f().time !== null}><Line name="time" size="short" say={s().time} hint="09:00" value={f().time} write={set("time")} /></Show>
          <Show when={f().cron !== null}><Line name="cron" size="mid" say={s().cron} hint="0 18 * * 1-5" value={f().cron} write={set("cron")} /></Show>
        </div>
        <Show when={f().hook}><p class="mm-facts">{f().hook}</p></Show>
        <Show when={f().chats}><Either name="chat" say={s().chat} options={f().chats} pick={(key) => set("chat")(key === "same" ? "continue" : "new")} /></Show>
        <Show when={f().seats}>
          <div class="rt-line">
            <Pick name="seat" say={s().which} options={f().seats} pick={set("seat")} />
            <Either name="context" say={s().context} options={f().contexts} pick={set("chat")} />
          </div>
        </Show>
        <div class="rt-line">
          <Show when={f().places}><Either name="where" say={s().where} options={f().places} pick={set("where")} /></Show>
          <Show when={f().cloud}><Line name="repo" size="mid" say={s().repo} value={f().repo} write={set("repo")} /></Show>
          <Pick name="agent" say={s().agent} options={f().agents} pick={set("agent")} />
        </div>
        <Line name="precheck" say={s().check} note={s().checkHint} value={f().precheck} write={set("precheck")} />
      </div>
      <footer class="mm-foot">
        <p class="mm-hint" classList={{ "kp-tone": !!f().error, worry: !!f().error }} role="alert">{f().error}</p>
        <button type="button" class="cell-bt txt" data-rt-cancel onClick={() => props.actions.shut()}>{s().cancel}</button>
        <button type="submit" class="cell-bt main" data-rt-save disabled={f().saving}>{s().save}</button>
      </footer>
    </form>
  );
}

const Fact = (props) => (
  <div>
    <dt>{props.row.say}</dt>
    <dd>
      <Show when={props.row.code}><code>{props.row.code}</code></Show>
      <span classList={{ "kp-tone": !!props.row.worry, worry: !!props.row.worry, "rt-note": !!props.row.code }}>{props.row.value}</span>
      <Show when={props.row.seat}><button type="button" class="rt-seat" data-rt-seat={props.row.seat} onClick={() => props.actions.goto(props.row.seat)}>{props.row.seatSay}</button></Show>
      <Show when={props.row.copy}><button type="button" class="cell-bt" data-rt-copy onClick={() => props.actions.copy(props.row.code)}>{props.row.copy}</button></Show>
    </dd>
  </div>
);

function RoutinePage(props) {
  const d = () => props.routine;
  return (
    <>
      <article class="mm-read" data-rt-page={d().id}>
        {props.told}
        <header class="kp-head"><div class="kp-set-text"><h1>{d().title}</h1><p>{d().facts}</p></div><Switch on={d().on} label={d().switchSay} title={d().switchSay} flip={() => props.actions.toggle(d().id, !d().on)} /></header>
        <p class="mm-body rt-words">{d().mission}</p>
        <dl class="rt-facts"><For each={d().rows}>{(row) => <Fact row={row} actions={props.actions} />}</For></dl>
      </article>
      <footer class="mm-foot">
        <button type="button" class="cell-bt txt" data-rt-remove onClick={(ev) => props.actions.remove(d().id, ev.currentTarget.getBoundingClientRect())}>{props.says.remove}</button>
        <button type="button" class="cell-bt" data-rt-edit onClick={() => props.actions.edit(d().id)}>{props.says.edit}</button>
        <button type="button" class="cell-bt main" data-rt-run onClick={() => props.actions.run(d().id)}>{props.says.run}</button>
      </footer>
    </>
  );
}

export function RoutinesPage(props) {
  const m = () => props.model;
  const told = () => (
    <Show when={m().told}><div class="mm-told" role="alert"><p class="kp-tone worry">{m().told}</p><button type="button" class="cell-ib" aria-label={m().says.close} onClick={() => props.actions.hush()}><Glyph html={m().icons.x} /></button></div></Show>
  );
  return (
    <>
      <aside class="mm-side">
        <h2>{m().title}</h2>
        <Show when={m().some}>
          <button type="button" class="cell-bt main rt-new" data-rt-new disabled={m().creating} onClick={() => props.actions.create()}>{m().says.create}</button>
          <input class="kp-search" type="search" data-rt-search aria-label={m().says.search} placeholder={m().says.search} autocomplete="off" spellcheck={false} value={m().query} onInput={(ev) => props.actions.search(ev.currentTarget.value)} />
        </Show>
        <div class="mm-list" role="listbox" aria-label={m().title}>
          <Show when={!m().waiting} fallback={<Waiting shape="list" say={m().waiting} />}>
            <Show when={!m().nothing} fallback={<div class="mm-none"><p>{m().nothing}</p></div>}>
              <For each={m().rows}>{(row) => (
                <button type="button" class="mm-row two" classList={{ quiet: row.off }} role="option" data-routine={row.key} aria-selected={row.here ? "true" : "false"} onClick={() => props.actions.pick(row.key)}>
                  <span class="mm-name">{row.name}</span><span class="mm-said" classList={{ "kp-tone": row.worry, worry: row.worry }}>{row.said}</span>
                </button>
              )}</For>
            </Show>
          </Show>
        </div>
        <Show when={m().service}>
          <div class="mm-under rt-service"><div class="kp-set-text"><b>{m().service.title}</b><p>{m().service.said}</p></div>
            <Switch on={m().service.on} label={m().service.title} flip={() => props.actions.service(!m().service.on)} /></div>
        </Show>
        <Show when={m().closedNote}><p class="mm-under rt-closed">{m().closedNote}</p></Show>
      </aside>
      <div class="mm-sheet">
        <Show when={m().page} fallback={
          <div class="mm-read">
            <Show when={!m().waiting} fallback={<Waiting shape="read" />}>
              {told()}
              <Show when={m().lost}><Lost lost={m().lost} again={props.actions.again} /></Show>
              <Show when={m().empty}><Nothing empty={m().empty} go={props.actions.create} /></Show>
            </Show>
          </div>
        }>
          <Show when={m().page.kind === "form"} fallback={<RoutinePage routine={m().page} says={m().says} told={told()} actions={props.actions} />}>
            <FormPage form={m().page} says={m().says} actions={props.actions} />
          </Show>
        </Show>
      </div>
    </>
  );
}
