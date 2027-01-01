import { For, Match, Show, Switch } from "solid-js";
import { mountView } from "./view.jsx";

const Seal = () => <svg class="en-seal" role="img" aria-label="Hive"><use href="#i-hive" /></svg>;

function Send(props) {
  return (
    <button type="submit" class="en-send" aria-label={props.label} title={props.label} disabled={props.busy}>
      <svg aria-hidden="true"><use href="#i-arrow-up" /></svg>
    </button>
  );
}

function CopyButton(props) {
  return <button type="button" class="en-mini" data-copy={props.text} data-label={props.model.copy} data-said={props.model.copied}>{props.model.copy}</button>;
}

function Side(props) {
  return (
    <aside class="en-side">
      <Seal />
      <h1>{props.model.title}</h1>
      <ol class="en-st">
        <For each={props.model.steps}>{(one) => (
          <li data-state={one.state} aria-current={one.state === "now" ? "step" : undefined}><i aria-hidden="true" />{one.label}</li>
        )}</For>
      </ol>
      <Show when={props.model.sandbox}><span class="en-sandbox">{props.model.sandbox}</span></Show>
      <Show when={props.model.skip}><button type="button" class="en-skip" data-en="skip">{props.model.skip}</button></Show>
    </aside>
  );
}

function Opening(props) {
  return (
    <>
      <div class="en-dusk" aria-hidden="true" />
      <div class="en-hush" aria-hidden="true" />
      <form class="en-open" data-act="name">
        <Seal />
        <h2 id="en-asks">{props.model.asks}</h2>
        <div class="en-field">
          <input id="en-name" data-first value={props.model.name} placeholder={props.model.placeholder} maxLength="60" spellcheck={false} autocomplete="off" aria-labelledby="en-asks" aria-invalid={props.model.nameError ? "true" : undefined} aria-describedby={props.model.nameError ? "en-name-error" : undefined} />
          <Send label={props.model.send} />
        </div>
        <p class="en-error" id="en-name-error" role="alert">{props.model.nameError}</p>
        <Show when={props.model.other}><button type="button" class="en-bt txt" data-en="mac">{props.model.other}</button></Show>
      </form>
    </>
  );
}

function Line(props) {
  const line = () => props.line;
  return (
    <Switch>
      <Match when={line().kind === "says"}>
        <div class="en-says">
          {line().text}
          <Show when={line().code}>
            <div class="en-code" classList={{ long: !!line().long }}><code>{line().code}</code><CopyButton text={line().code} model={props.model} /></div>
          </Show>
        </div>
      </Match>
      <Match when={line().kind === "said"}><div class="en-said">{line().text}</div></Match>
      <Match when={line().kind === "row"}>
        <div class="en-row" data-tone={line().tone}><Show when={line().strong}><b>{line().strong}</b></Show><Show when={line().text}><span>{line().text}</span></Show></div>
      </Match>
      <Match when={line().kind === "command"}>
        <div class="en-row en-command" data-tone="fail"><b>{line().strong}</b><span>{line().text}</span><Show when={line().command}><code>{line().command}</code><CopyButton text={line().command} model={props.model} /></Show></div>
      </Match>
      <Match when={line().kind === "terminal"}><div class="en-term"><div id="en-term" data-no-t /></div></Match>
      <Match when={line().kind === "bar"}>
        <div class="en-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={line().percent || undefined} classList={{ unknown: !line().percent }}><i style={{ width: `${line().percent}%` }} /></div>
      </Match>
    </Switch>
  );
}

function Button(props) {
  return <button type="button" class={`en-bt ${props.one.kind}`} data-en={props.one.act} data-value={props.one.value} disabled={props.one.busy}>{props.one.label}</button>;
}

function Actions(props) {
  return (
    <>
      <Show when={props.reply.paste}>
        <form class="en-field en-paste" data-act={props.reply.paste.act}>
          <input id={props.reply.paste.id} placeholder={props.reply.paste.label} aria-label={props.reply.paste.label} spellcheck={false} autocomplete="off" />
          <Send label={props.model.send} />
        </form>
      </Show>
      <For each={props.reply.buttons}>{(one) => <Button one={one} />}</For>
    </>
  );
}

function Field(props) {
  return (
    <>
      <form class="en-field" data-act={props.reply.act}>
        <input id={props.reply.id} data-first value={props.reply.value || ""} placeholder={props.reply.label} aria-label={props.reply.label} spellcheck={false} autocomplete="off" aria-invalid={props.reply.error ? "true" : undefined} aria-describedby={props.reply.error ? "en-field-error" : undefined} />
        <Send label={props.model.send} busy={props.reply.busy} />
      </form>
      <Show when={props.reply.error}><p class="en-error" id="en-field-error" role="alert">{props.reply.error}</p></Show>
      <Show when={props.reply.open}><button type="button" class="en-bt" data-en="server-open">{props.reply.open}</button></Show>
      <Show when={props.reply.back}><button type="button" class="en-bt txt" data-en="back">{props.reply.back}</button></Show>
    </>
  );
}

function List(props) {
  return (
    <div class="en-list">
      <input id="en-find" class="en-find" data-first value={props.reply.find} placeholder={props.reply.label} aria-label={props.reply.label} role="combobox" aria-expanded="true" aria-controls="en-rows" aria-activedescendant={props.reply.rows.length ? `en-row-${props.reply.at}` : undefined} spellcheck={false} autocomplete="off" />
      <div class="en-rows" id="en-rows" role="listbox" aria-label={props.reply.label}>
        <For each={props.reply.rows} fallback={<p class="en-none">{props.reply.none}</p>}>{(one, at) => (
          <button type="button" class="en-it" id={`en-row-${at()}`} role="option" tabIndex={-1} aria-selected={at() === props.reply.at} data-en="choose" data-value={one.key}><span>{one.name}</span><small>{one.note}</small></button>
        )}</For>
      </div>
      <button type="button" class="en-it en-alt" data-en="folder">{props.reply.other}</button>
    </div>
  );
}

function First(props) {
  return (
    <>
      <form class="en-field full" data-act="first">
        <textarea id="en-first" data-first rows="1" placeholder={props.reply.label} aria-label={props.reply.label} />
        <div>
          <Show when={props.reply.model.options.length}>
            <select id="en-model" aria-label={props.reply.modelLabel}>
              <For each={props.reply.model.options}>{(one) => <option value={one.value} selected={one.value === props.reply.model.value}>{one.label}</option>}</For>
            </select>
          </Show>
          <Send label={props.model.send} />
        </div>
      </form>
      <button type="button" class="en-bt" data-en="tour">{props.reply.tour}</button>
    </>
  );
}

function Reply(props) {
  const reply = () => props.model.reply;
  return (
    <Switch>
      <Match when={reply().kind === "actions"}><Actions reply={reply()} model={props.model} /></Match>
      <Match when={reply().kind === "field"}><Field reply={reply()} model={props.model} /></Match>
      <Match when={reply().kind === "list"}><List reply={reply()} model={props.model} /></Match>
      <Match when={reply().kind === "first"}><First reply={reply()} model={props.model} /></Match>
    </Switch>
  );
}

function Entrance(props) {
  return (
    <Show when={props.model.title}>
      <Side model={props.model} />
      <div class="en-sheet">
        <Show when={!props.model.opening} fallback={<Opening model={props.model} />}>
          <div class="en-scroll">
            <div class="en-col en-talk" role="log" aria-live="polite">
              <For each={props.model.lines}>{(line) => <Line line={line} model={props.model} />}</For>
            </div>
          </div>
          <div class="en-col en-reply" tabIndex={-1}><Reply model={props.model} /></div>
        </Show>
      </div>
    </Show>
  );
}

export function mountEntrance(host) {
  return mountView(host, Entrance, { title: "", opening: true, steps: [], lines: [], reply: { key: "", kind: "" } });
}
