import { For, Show } from "solid-js";
import { BesideSheet, BesideTabs, Details } from "./beside.jsx";
import { Glyph, Lost, Nothing } from "./page-parts.jsx";
import { Waiting } from "./waiting.jsx";

function Pick(props) {
  return (
    <select class="mm-pick" aria-label={props.say} data-mem-pick={props.name} onChange={(ev) => props.pick(ev.currentTarget.value)}>
      <For each={props.rows}>{(one) => <option value={one.key} selected={one.on}>{one.say}</option>}</For>
    </select>
  );
}

const Find = (props) => (
  <input class="kp-search" type="search" data-mem-search spellcheck={false} autocomplete="off" placeholder={props.say} aria-label={props.say} value={props.value} onInput={(ev) => props.find(ev.currentTarget.value)} />
);

const None = (props) => (
  <div class="mm-none"><p>{props.none.say}</p><Show when={props.none.go}><button type="button" class="cell-bt" onClick={() => props.go()}>{props.none.go}</button></Show></div>
);

function MineSide(props) {
  const m = () => props.mine;
  return (
    <>
      <Find say={m().findSay} value={m().search.value} find={props.actions.search} />
      <div class="mm-picks">
        <Show when={m().folders.length}><Pick name="folder" say={props.model.folderSay} rows={m().folders} pick={props.actions.project} /></Show>
        <Pick name="filter" say={props.model.filterSay} rows={m().filters} pick={props.actions.filter} />
      </div>
      <div class="mm-list" classList={{ choosing: m().choosing }} role="listbox" aria-label={props.model.title}>
        <For each={m().rows}>{(row) => (
          <div class="mm-row" role="option" tabindex="-1" data-memory={row.id} aria-selected={row.here ? "true" : "false"} title={row.name} onClick={() => props.actions.pick(row.id)}>
            <span class="mm-name">{row.name}</span>
            <Show when={row.held}><span class="kp-tone worry" title={row.held} /></Show>
            <Show when={m().canChoose}><input type="checkbox" class="kp-check" data-mem-choose aria-label={m().chooseSay} checked={row.chosen} onClick={(ev) => ev.stopPropagation()} onChange={() => props.actions.choose(row.id)} /></Show>
          </div>
        )}</For>
        <Show when={m().none}><None none={m().none} go={props.actions.everything} /></Show>
      </div>
      <Show when={m().choosing || m().sortSay}>
        <div class="mm-under">
          <Show when={m().choosing}><button type="button" class="cell-bt main" data-mem-send disabled={!m().canSend} onClick={() => props.actions.send()}>{m().sending ? m().sendingSay : m().sendSay}</button></Show>
          <Show when={!m().choosing && m().sortSay}><button type="button" class="cell-bt" data-mem-classify-start title={m().sortHint} disabled={!!m().classify} onClick={() => props.actions.classify()}>{m().sortSay}</button></Show>
        </div>
      </Show>
    </>
  );
}

function TeamSide(props) {
  const t = () => props.team;
  return (
    <>
      <Show when={!t().whole}><Find say={t().findSay} value={t().search.value} find={props.actions.teamSearch} /></Show>
      <div class="mm-list" role="listbox" aria-label={props.model.title}>
        <For each={t().rows}>{(row) => (
          <button type="button" class="mm-row" role="option" data-mem-team={row.file} aria-selected={row.here ? "true" : "false"} title={row.name} onClick={() => props.actions.pickTeam(row.file)}><span class="mm-name">{row.name}</span></button>
        )}</For>
        <Show when={t().none}><None none={t().none} /></Show>
      </div>
    </>
  );
}

const HistorySide = (props) => (
  <div class="mm-list" role="listbox" aria-label={props.model.title}>
    <For each={props.history.rows}>{(row) => (
      <button type="button" class="mm-row two" role="option" data-mem-entry={row.id} aria-selected={row.here ? "true" : "false"} onClick={() => props.actions.pickEntry(row.id)}>
        <span class="mm-name">{row.title}</span><span class="mm-said">{row.said}</span>
      </button>
    )}</For>
  </div>
);

function Told(props) {
  const p = () => props.page;
  return (
    <>
      <Show when={p().error}>
        <div class="mm-told" role="alert" data-mem-error>
          <div><b class="kp-tone worry">{p().error.head}</b><Show when={p().error.lines.length}><ul><For each={p().error.lines}>{(line) => <li>{line}</li>}</For></ul></Show></div>
          <button type="button" class="cell-ib" aria-label={props.dismissSay} onClick={() => props.actions.dismiss()}><Glyph html={props.icons.x} /></button>
        </div>
      </Show>
      <Show when={p().notice}>
        <div class="mm-told" role="status" data-mem-notice><p>{p().notice.say}</p>
          <button type="button" class="cell-ib" aria-label={props.dismissSay} onClick={() => props.actions.dismiss()}><Glyph html={props.icons.x} /></button></div>
      </Show>
      <Show when={p().undo}>
        <div class="mm-told" role="status" data-mem-undo-bar><p>{p().undo.say}</p>
          <button type="button" class="cell-bt" data-mem-undo onClick={() => props.actions.undo()}>{p().undo.undoSay}</button>
          <button type="button" class="cell-ib" aria-label={props.dismissSay} onClick={() => props.actions.keepUndone()}><Glyph html={props.icons.x} /></button></div>
      </Show>
    </>
  );
}

const Who = (props) => (
  <div class="kp-seg" role="group" aria-label={props.say}>
    <For each={props.who}>{(one) => <button type="button" data-mem-set-scope={one.key} aria-pressed={one.on ? "true" : "false"} disabled={props.busy} onClick={() => { if (!one.on) props.pick(one.key); }}>{one.say}</button>}</For>
  </div>
);

const Text = (props) => (
  <Show when={props.waiting} fallback={<Show when={props.html}><div class="mm-body md" innerHTML={props.html} /></Show>}><div class="mm-body"><Waiting shape="text" /></div></Show>
);

const Split = (props) => (
  <>
    <BesideTabs beside={props.beside} say={props.say} pick={props.actions.side} />
    <Show when={props.beside?.on === "details"} fallback={props.children}><div class="bs-in"><Details beside={props.beside} go={props.actions.go} /></div></Show>
  </>
);

function MinePage(props) {
  const d = () => props.detail;
  return (
    <>
      <article class="mm-read" data-mem-detail={d().id}>
        {props.told}
        <h1>{d().title}</h1>
        <Show when={d().description}><p class="mm-lead">{d().description}</p></Show>
        <Show when={d().held}><p class="kp-tone worry" role="alert" data-mem-held-why>{d().held}</p></Show>
        <Split beside={d().beside} say={props.besideSay} actions={props.actions}>
          <Show when={!d().lost} fallback={<div class="mm-body"><Lost lost={d().lost} again={() => props.actions.reopen(d().id)} /></div>}><Text html={d().html} waiting={d().loading} /></Show>
        </Split>
      </article>
      <footer class="mm-foot">
        <span class="mm-ask">{d().whoSay}</span>
        <Who who={d().who} say={d().whoSay} busy={d().busy} pick={(scope) => props.actions.scope(d().id, scope)} />
        <Show when={d().noServer}><p class="mm-hint" data-mem-no-server>{d().noServer}</p></Show>
        <button type="button" class="cell-bt txt" data-mem-delete disabled={d().busy} onClick={() => props.actions.remove(d().id)}>{d().deleteSay}</button>
        <Show when={d().canSend}>
          <Show when={d().held} fallback={<button type="button" class="cell-bt main" data-mem-send-one disabled={d().busy} onClick={() => props.actions.send([d().id])}>{d().sendSay}</button>}>
            <button type="button" class="cell-bt main" data-mem-force disabled={d().busy} onClick={() => props.actions.force(d().id)}>{d().forceSay}</button>
          </Show>
        </Show>
      </footer>
    </>
  );
}

function SortPage(props) {
  const c = () => props.classify;
  return (
    <>
      <article class="mm-read" data-mem-classify>
        <h1>{c().title}</h1>
        <Show when={c().busy ? c().say : c().head}>{(say) => <p class="mm-lead">{say()}</p>}</Show>
        <Show when={!c().busy} fallback={<Waiting shape="rows" />}>
          <Show when={c().failed}><p class="kp-tone worry">{c().failed}</p></Show>
          <Show when={c().error}><p class="kp-tone worry" role="alert">{c().error}</p></Show>
          <ul class="kp-items"><For each={c().rows}>{(row) => (
            <li class="kp-item" data-mem-verdict={row.id} classList={{ quiet: !row.keep }}>
              <input type="checkbox" class="kp-check" checked={row.keep} aria-label={row.name} onChange={() => props.actions.classifyKeep(row.id)} />
              <div class="kp-set-text"><b>{row.name}</b><p>{row.reason}</p></div>
              <Who who={row.who} say={row.name} pick={() => props.actions.classifyFlip(row.id)} />
            </li>
          )}</For></ul>
        </Show>
      </article>
      <footer class="mm-foot">
        <button type="button" class="cell-bt txt" onClick={() => props.actions.classifyCancel()}>{c().cancelSay}</button>
        <Show when={!c().busy}><button type="button" class="cell-bt main" data-mem-classify-save disabled={!c().canSave} onClick={() => props.actions.classifySave()}>{c().saveSay}</button></Show>
      </footer>
    </>
  );
}

function EditPage(props) {
  const e = () => props.editor;
  return (
    <>
      <article class="mm-read mem-editor" data-mem-editor={e().file}>
        <h1>{props.title}</h1>
        <label class="kp-field"><span>{e().descriptionSay}</span><input data-mem-edit="description" spellcheck={false} value={e().description} onInput={(ev) => props.actions.teamField("description", ev.currentTarget.value)} /></label>
        <label class="kp-field mm-area"><span>{e().bodySay}</span><textarea data-mem-edit="body" spellcheck={false} value={e().body} onInput={(ev) => props.actions.teamField("body", ev.currentTarget.value)} /></label>
        <Show when={e().error}><p class="kp-tone worry" role="alert">{e().error}</p></Show>
        <Show when={e().held}><p class="kp-tone worry" role="alert" data-mem-held-why>{e().held}</p></Show>
      </article>
      <footer class="mm-foot">
        <button type="button" class="cell-bt txt" disabled={e().busy} onClick={() => props.actions.teamCancel()}>{e().cancelSay}</button>
        <Show when={e().held} fallback={<button type="button" class="cell-bt main" data-mem-team-save disabled={e().busy} onClick={() => props.actions.teamSave()}>{e().saveSay}</button>}>
          <button type="button" class="cell-bt main" data-mem-team-force disabled={e().busy} onClick={() => props.actions.teamForce()}>{e().forceSay}</button>
        </Show>
      </footer>
    </>
  );
}

function TeamPage(props) {
  const d = () => props.detail;
  return (
    <>
      <article class="mm-read" data-mem-team-detail={d().file}>
        {props.told}
        <h1>{d().name}</h1>
        <Show when={d().description}><p class="mm-lead">{d().description}</p></Show>
        <Show when={d().held}><p class="kp-tone worry">{d().held}</p></Show>
        <Split beside={d().beside} say={props.besideSay} actions={props.actions}><Text html={d().html} /></Split>
      </article>
      <footer class="mm-foot">
        <button type="button" class="cell-bt txt" data-mem-team-delete disabled={d().busy} onClick={(ev) => props.actions.teamDropAsk({ title: d().confirmSay, said: d().dropNote, yes: d().confirmYes }, ev.currentTarget)}>{d().busy ? d().busySay : d().deleteSay}</button>
        <button type="button" class="cell-bt" data-mem-team-edit disabled={d().busy} onClick={() => props.actions.teamEdit()}>{d().editSay}</button>
      </footer>
    </>
  );
}

function HistoryPage(props) {
  const d = () => props.detail;
  return (
    <>
      <article class="mm-read" data-mem-entry-detail={d().id}>
        {props.told}
        <h1>{d().title}</h1>
        <p class="mm-lead">{d().said}</p>
        <Split beside={d().beside} say={props.besideSay} actions={props.actions}><For each={d().notes}>{(note) => <p class="mm-facts">{note}</p>}</For></Split>
        <Show when={d().error}><p class="kp-tone worry" role="alert">{d().error}</p></Show>
      </article>
      <footer class="mm-foot">
        <p class="mm-hint">{d().undoHint}</p>
        <button type="button" class="cell-bt" data-mem-history-undo disabled={!d().canUndo} onClick={() => props.actions.undoEntry(d().id)}>{d().undoSay}</button>
      </footer>
    </>
  );
}

function Sheet(props) {
  const m = () => props.model;
  const page = () => m()[m().tab];
  const told = () => <Told page={page()} icons={m().icons} dismissSay={m().dismissSay} actions={props.actions} />;
  const alone = () => page()?.lost || page()?.whole;
  return (
    <div class="mm-sheet">
      <Show when={!m().loading} fallback={<div class="mm-read"><Waiting shape="read" say={m().loadingSay} /></div>}>
        <Show when={!alone()} fallback={
          <div class="mm-read">{told()}
            <Show when={page().lost} fallback={<Nothing empty={page().whole} go={() => props.actions[page().whole.act || "all"]()} />}><Lost lost={page().lost} again={props.actions.retry} /></Show></div>
        }>
          <Show when={m().tab === "mine"}>
            <Show when={!m().mine.classify} fallback={<SortPage classify={m().mine.classify} actions={props.actions} />}>
              <Show when={m().mine.detail} fallback={<div class="mm-read">{told()}</div>}><MinePage detail={m().mine.detail} besideSay={m().besideSay} told={told()} actions={props.actions} /></Show>
            </Show>
          </Show>
          <Show when={m().tab === "team"}>
            <Show when={!m().team.editor} fallback={<EditPage editor={m().team.editor} title={m().team.detail?.name} actions={props.actions} />}>
              <Show when={m().team.detail} fallback={<div class="mm-read">{told()}</div>}>
                <TeamPage detail={m().team.detail} besideSay={m().besideSay} actions={props.actions} told={<>
                  {told()}
                  <Show when={m().team.importBar}><div class="mm-told" role="status" data-mem-import-bar><p>{m().team.importBar.say}</p>
                    <button type="button" class="cell-bt" data-mem-import disabled={m().team.importBar.busy} onClick={() => props.actions.teamImport()}>{m().team.importBar.button}</button></div></Show>
                </>} />
              </Show>
            </Show>
          </Show>
          <Show when={m().tab === "history" && m().history.detail}><HistoryPage detail={m().history.detail} besideSay={m().besideSay} told={told()} actions={props.actions} /></Show>
        </Show>
      </Show>
    </div>
  );
}

export function MemoriesPage(props) {
  const m = () => props.model;
  const ready = () => !m().loading && !m()[m().tab]?.lost;
  const beside = () => {
    if (m().loading) return m().waitingBeside;
    const page = m()[m().tab];
    return page?.lost || page?.whole || page?.classify || page?.editor ? null : page?.detail?.beside;
  };
  return (
    <>
      <aside class="mm-side">
        <h2>{m().title}</h2>
        <div class="kp-seg" role="tablist" aria-label={m().title}>
          <For each={m().tabs}>{(tab) => <button type="button" role="tab" data-mem-tab={tab.key} aria-selected={tab.on ? "true" : "false"} onClick={() => props.actions.tab(tab.key)}>{tab.say}</button>}</For>
        </div>
        <Show when={m().loading}><Waiting shape="list" /></Show>
        <Show when={ready() && m().tab === "mine" && !m().mine.whole}><MineSide model={m()} mine={m().mine} actions={props.actions} /></Show>
        <Show when={ready() && m().tab === "team"}><TeamSide model={m()} team={m().team} actions={props.actions} /></Show>
        <Show when={ready() && m().tab === "history"}><HistorySide model={m()} history={m().history} actions={props.actions} /></Show>
      </aside>
      <Sheet model={m()} actions={props.actions} />
      <BesideSheet beside={beside()} go={props.actions.go} />
    </>
  );
}
