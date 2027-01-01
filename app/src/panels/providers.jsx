import { For, Show } from "solid-js";
import { mountView } from "../view.jsx";
import { AccountsPlace } from "./accounts.jsx";

function Mark(props) {
  return (
    <span class="pv-mark" style={{ "--pv-color": props.color }}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><use href={`#i-${props.icon}`} /></svg>
    </span>
  );
}

function Switch(props) {
  return (
    <button type="button" class="pv-switch" role="switch" aria-checked={String(props.on)} aria-label={props.label} title={props.title} disabled={props.can === false}
      data-pv-toggle={props.id} onClick={(ev) => { ev.stopPropagation(); props.actions.toggle(props.id, !props.on); }}>
      <i class="tog" aria-hidden="true"></i>
    </button>
  );
}

function Item(props) {
  return (
    <button type="button" class="pv-item" classList={{ here: props.row.here, off: !props.row.enabled, missing: !props.row.installed }}
      data-pv-item={props.row.id} onClick={() => props.actions.select(props.row.id)}>
      <Mark icon={props.row.id} color={props.row.color} />
      <span class="pv-item-body">
        <span class="pv-item-top">
          <b>{props.row.name}</b>
          <Show when={props.row.version}><span class="chip" classList={{ behind: props.row.behind }}>{props.row.version}</span></Show>
        </span>
        <small classList={{ ok: props.row.tone === "ok", warn: props.row.tone === "warn", dim: props.row.tone === "dim" }}>{props.row.status}</small>
      </span>
      <Switch id={props.row.id} on={props.row.toggleOn} can={props.row.canToggle} label={props.row.toggleSay} title={props.row.toggleTitle} actions={props.actions} />
    </button>
  );
}

function AccountDrawer(props) {
  return (
    <>
      <Show when={props.row.drawer === "rename"}>
        <form class="pv-drawer" data-pv-rename-form={props.row.name}>
          <div class="pv-acc-field">
            <label for={`pv-rn-${props.row.name}`}>{props.row.labelFieldSay}</label>
            <input id={`pv-rn-${props.row.name}`} data-pv-rename-input={props.row.name} value={props.row.label || (props.row.isDefault ? "" : props.row.name)} placeholder={props.row.displayName} maxlength="32" autocomplete="off" spellcheck="false" />
            <p class="hint">{props.row.labelHintSay}</p>
          </div>
          <div class="pv-drawer-acts">
            <button type="button" class="nbtn" onClick={() => props.actions.closeDrawer()}>{props.row.cancelSay}</button>
            <button type="submit" class="btn">{props.row.saveLabelSay}</button>
          </div>
        </form>
      </Show>
      <Show when={props.row.drawer === "edit-api"}>
        <form class="pv-drawer" data-pv-api-form={props.row.name}>
          <div class="pv-add-grid">
            <div class="pv-acc-field">
              <label for={`pv-bg-${props.row.name}`}>{props.row.budgetFieldSay}</label>
              <input id={`pv-bg-${props.row.name}`} data-pv-budget-input={props.row.name} type="number" min="1" step="1" value={props.row.budgetUsd} />
            </div>
            <div class="pv-acc-field">
              <label for={`pv-rnw-${props.row.name}`}>{props.row.renewsFieldSay}</label>
              <input id={`pv-rnw-${props.row.name}`} data-pv-renews-input={props.row.name} type="number" min="1" max="28" step="1" value={props.row.renewsOn} />
            </div>
          </div>
          <div class="pv-drawer-foot">
            <p class="hint">{props.row.limitHintSay}</p>
            <div class="pv-drawer-acts">
              <button type="button" class="nbtn" onClick={() => props.actions.closeDrawer()}>{props.row.cancelSay}</button>
              <button type="submit" class="btn">{props.row.saveLimitSay}</button>
            </div>
          </div>
        </form>
      </Show>
    </>
  );
}

function AccountRow(props) {
  return (
    <div
      class="acc-row pv-acc"
      classList={{ out: !props.row.loggedIn, primary: !!props.row.isPrimary, paused: !!props.row.paused, dry: !!props.row.room }}
      data-pv-account={props.row.name}
    >
      <div class="pv-acc-main">
        <div class="pv-acc-order">
          <span class="pv-rank">{props.row.rank}</span>
          <div class="pv-arrows">
            <button type="button" class="nbtn tiny" data-pv-up={props.row.name} disabled={!props.row.canUp} title={props.row.upSay} onClick={() => props.actions.move(props.row.name, -1)}>↑</button>
            <button type="button" class="nbtn tiny" data-pv-down={props.row.name} disabled={!props.row.canDown} title={props.row.downSay} onClick={() => props.actions.move(props.row.name, 1)}>↓</button>
          </div>
        </div>
        <div class="pv-acc-body">
          <b>
            <span class="pv-acc-name">{props.row.displayName || props.row.name}</span>
            <Show when={props.row.isPrimary || (props.row.first && !props.row.paused)}>
              <span class="wt-badge live">{props.row.firstSay}</span>
            </Show>
            <Show when={props.row.isDefault}>
              <span class="wt-badge cli" title={props.row.defaultSay}>{props.row.cliBadgeSay}</span>
            </Show>
            <Show when={props.row.tier}>
              <span class="wt-badge plan">{props.row.tier}</span>
            </Show>
            <Show when={props.row.paused}>
              <span class="wt-badge paused">{props.row.pausedBadgeSay}</span>
            </Show>
          </b>
          <small class={props.row.loggedIn ? "pv-acc-meta" : "out"}>{props.row.meta || props.row.said}</small>
          <Show when={props.row.meter || props.row.room || props.row.chatsSay}>
            <div class="pv-meter-row">
              <Show when={props.row.meter && props.row.meter.kind !== "paused"}>
                <span class="pv-mtrack">
                  <span class={`pv-mfill ${props.row.meter.tone || ""}`} style={{ width: `${Math.max(4, props.row.meter.pct || 0)}%` }}></span>
                </span>
              </Show>
              <Show when={props.row.meter?.text}>
                <small class={props.row.meter.kind === "paused" ? "pv-mpaused" : "pv-mtext"}>{props.row.meter.text}</small>
              </Show>
              <Show when={props.row.room && !props.row.paused}>
                <small class="out">{props.row.room}</small>
              </Show>
              <Show when={props.row.chatsSay}>
                <small class="pv-mchats">· {props.row.chatsSay}</small>
              </Show>
            </div>
          </Show>
        </div>
        <div class="acc-acts">
          <Show when={props.row.canSignIn}>
            <button type="button" class="pv-act primary" data-pv-signin={props.row.name} onClick={() => props.actions.signIn(props.row.name)}>{props.row.signInSay}</button>
          </Show>
          <Show when={props.row.canSwitch}>
            <button type="button" class="pv-act" data-pv-switch={props.row.name} onClick={() => props.actions.switchAccount(props.row.name)}>{props.row.switchSay}</button>
          </Show>
          <Show when={props.row.canEditApi}>
            <button type="button" class="pv-act" data-pv-edit-api={props.row.name} onClick={() => props.actions.openDrawer(props.row.name, "edit-api")}>{props.row.editApiSay}</button>
          </Show>
          <Show when={props.row.canMakePrimary}>
            <button type="button" class="pv-act ghost" data-pv-primary={props.row.name} onClick={() => props.actions.makePrimary(props.row.name)}>{props.row.makePrimarySay}</button>
          </Show>
          <div class="pv-menu-wrap">
            <button
              type="button"
              class="pv-more"
              data-pv-menu={props.row.name}
              aria-expanded={String(!!props.row.menuOpen)}
              aria-label={props.row.moreSay}
              title={props.row.moreSay}
              onClick={(ev) => { ev.stopPropagation(); props.actions.toggleMenu(props.row.name); }}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-more" /></svg>
            </button>
            <Show when={props.row.menuOpen}>
              <div class="pv-row-menu" classList={{ up: !!props.row.menuUp }} role="menu">
                <Show when={props.row.canMakePrimaryInMenu}>
                  <button type="button" class="pv-rm-item" role="menuitem" data-pv-menu-primary={props.row.name} onClick={() => props.actions.makePrimary(props.row.name)}>{props.row.makePrimaryMenuSay}</button>
                </Show>
                <button type="button" class="pv-rm-item" role="menuitem" data-pv-menu-rename={props.row.name} onClick={() => props.actions.openDrawer(props.row.name, "rename")}>{props.row.renameSay}</button>
                <Show when={props.row.canSwitch}>
                  <button type="button" class="pv-rm-item" role="menuitem" data-pv-menu-switch={props.row.name} onClick={() => props.actions.switchAccount(props.row.name)}>{props.row.switchSay}</button>
                </Show>
                <Show when={props.row.canReauth}>
                  <button type="button" class="pv-rm-item" role="menuitem" data-pv-menu-reauth={props.row.name} onClick={() => props.actions.switchAccount(props.row.name)}>{props.row.reauthSay}</button>
                </Show>
                <Show when={props.row.canEditApi}>
                  <button type="button" class="pv-rm-item" role="menuitem" data-pv-menu-edit-api={props.row.name} onClick={() => props.actions.openDrawer(props.row.name, "edit-api")}>{props.row.editApiSay}</button>
                </Show>
                <Show when={props.row.canPause}>
                  <button type="button" class="pv-rm-item" role="menuitem" data-pv-menu-pause={props.row.name} onClick={() => props.actions.togglePause(props.row.name)}>{props.row.pauseSay}</button>
                </Show>
                <Show when={props.row.canSignOut || props.row.canRemove}>
                  <div class="pv-rm-sep"></div>
                </Show>
                <Show when={props.row.canSignOut}>
                  <button type="button" class="pv-rm-item danger" role="menuitem" data-pv-signout={props.row.name} onClick={() => props.actions.signOut(props.row.name)}>{props.row.signOutSay}</button>
                </Show>
                <Show when={props.row.canRemove}>
                  <button type="button" class="pv-rm-item danger" role="menuitem" data-pv-remove={props.row.name} onClick={() => props.actions.remove(props.row.name)}>{props.row.removeSay}</button>
                </Show>
              </div>
            </Show>
          </div>
        </div>
      </div>
      <AccountDrawer row={props.row} actions={props.actions} />
    </div>
  );
}

function Accounts(props) {
  return (
    <div class="pv-accounts">
      <div class="pv-queue-bar">
        <div class="pv-queue-copy">
          <Show when={props.tab.title}><h3>{props.tab.title}</h3></Show>
          <p class="panel-sub">{props.tab.sub}</p>
        </div>
        <Show when={props.tab.canAdd}>
          <button
            type="button"
            class="pv-add-btn"
            classList={{ open: !!props.tab.addOpen }}
            data-pv-add-toggle="1"
            aria-expanded={String(!!props.tab.addOpen)}
            onClick={() => props.actions.toggleAdd()}
          >
            {props.tab.addSay}
          </button>
        </Show>
      </div>
      <div id="pv-add" data-no-t></div>
      <div id="pv-login" data-no-t></div>
      <div class="acc-list"><For each={props.tab.rows}>{(row) => <AccountRow row={row} actions={props.actions} />}</For></div>
      <Show when={props.tab.toast}><p class="pv-toast" role="status" aria-live="polite">{props.tab.toast}</p></Show>
    </div>
  );
}

function Configuration(props) {
  return (
    <div class="pv-config">
      <p class="panel-sub">{props.tab.sub}</p>
      <div id="pv-form" data-no-t></div>
    </div>
  );
}

function Models(props) {
  return (
    <div class="pv-models">
      <p class="panel-sub">{props.tab.sub}</p>
      <Show when={!props.tab.hint} fallback={<p class="wt-none">{props.tab.hint}</p>}>
        <For each={props.tab.groups}>{(group) => (
          <div class="pv-group">
            <Show when={group.name}><p class="cap">{group.name}</p></Show>
            <For each={group.rows}>{(row) => (
              <div class="pv-model" classList={{ chosen: row.isDefault }}>
                <b>{row.label}</b>
                <Show when={row.isDefault}><span class="wt-badge live">{row.defaultSay}</span></Show>
                <Show when={row.isNew}><span class="wt-badge live">{row.newSay}</span></Show>
                <Show when={row.legacy}><span class="chip">{row.legacySay}</span></Show>
                <Show when={row.context}><span class="chip">{row.context}</span></Show>
                <small>{row.description || row.value}</small>
              </div>
            )}</For>
          </div>
        )}</For>
      </Show>
      <Show when={props.tab.update}><p class="wt-none">{props.tab.update}</p></Show>
    </div>
  );
}

function Detail(props) {
  return (
    <div class="pv-detail">
      <div class="pv-head">
        <Mark icon={props.detail.id} color={props.detail.color} />
        <div class="pv-head-say">
          <h2>{props.detail.name}<Show when={props.detail.version}> <span class="chip" classList={{ behind: props.detail.behind }}>{props.detail.version}</span></Show></h2>
          <p classList={{ ok: props.detail.tone === "ok", warn: props.detail.tone === "warn" }}>{props.detail.who}</p>
          <Show when={props.detail.update}>
            <p class="pv-update" classList={{ busy: props.detail.update.busy }} data-no-t>
              <Show when={props.detail.update.say}><span>{props.detail.update.say}</span></Show>
              <Show when={props.detail.update.go}>
                <button type="button" class="nbtn" data-pv-update={props.detail.id} onClick={() => (props.detail.update.install ? props.actions.install : props.actions.update)(props.detail.id)}>{props.detail.update.go}</button>
              </Show>
              <Show when={props.detail.update.said}><small>{props.detail.update.said}</small></Show>
            </p>
          </Show>
        </div>
        <div class="pv-head-acts">
          <span class="pv-checked" title={props.detail.checkedTitle}>{props.detail.checked}</span>
          <button class="nbtn" data-pv-check="1" title={props.detail.checkTitle} onClick={() => props.actions.check()}>{props.detail.checkSay}</button>
          <Switch id={props.detail.id} on={props.detail.toggleOn} can={props.detail.canToggle} label={props.detail.toggleSay} title={props.detail.toggleTitle} actions={props.actions} />
        </div>
      </div>
      <div class="pv-tabs" role="tablist">
        <For each={props.detail.tabs}>{(tab) => (
          <button type="button" role="tab" class="pv-tab" classList={{ on: tab.on }} aria-selected={String(tab.on)} data-pv-tab={tab.key} onClick={() => props.actions.tab(tab.key)}>
            {tab.label}<Show when={tab.count !== ""}><span class="pv-count">{tab.count}</span></Show>
          </button>
        )}</For>
      </div>
      <div class="pv-body">
        <Show when={props.detail.tab === "accounts"}><Accounts tab={props.detail.accounts} actions={props.actions} /></Show>
        <Show when={props.detail.tab === "configuration"}><Configuration tab={props.detail.configuration} /></Show>
        <Show when={props.detail.tab === "models"}><Models tab={props.detail.models} /></Show>
      </div>
    </div>
  );
}

function ChatsItem(props) {
  return (
    <button type="button" class="pv-item pv-chats-item" classList={{ here: props.item.here }} data-pv-item={props.item.id} onClick={() => props.actions.select(props.item.id)}>
      <span class="pv-mark pv-chats-mark"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-swap" /></svg></span>
      <span class="pv-item-body">
        <span class="pv-item-top"><b>{props.item.name}</b></span>
        <small>{props.item.status}</small>
      </span>
    </button>
  );
}

function LoginPick(props) {
  return (
    <Show when={!props.row.locked} fallback={<span class="cl-locked" title={props.row.lockedTitle}>{props.row.lockedSay}</span>}>
      <select class="cl-pick" aria-label={props.row.pickSay} value={props.row.current} data-cl-pick={props.row.name}
        onChange={(ev) => props.actions.chatsMove(props.row.name, ev.currentTarget.value)}>
        <For each={props.row.options}>{(opt) => <option value={opt.value} selected={opt.value === props.row.current}>{opt.label}</option>}</For>
      </select>
    </Show>
  );
}

function ChatRow(props) {
  return (
    <div class="cl-row" classList={{ root: props.row.depth === 0, kid: props.row.depth > 0 }} style={{ "--cl-depth": props.row.depth }} data-cl-row={props.row.name}>
      <div class="cl-who">
        <i class={`rc-dot ${props.row.dot}`} aria-hidden="true"></i>
        <span class="cl-who-say">
          <b>{props.row.title}</b>
          <small>{props.row.name}</small>
        </span>
      </div>
      <div class="cl-prov">
        <span class="pv-mark cl-mark" style={{ "--pv-color": props.row.providerColor }}><svg viewBox="0 0 16 16" aria-hidden="true"><use href={`#i-${props.row.agent}`} /></svg></span>
        <span>{props.row.providerName}<Show when={props.row.model}> · {props.row.model}</Show></span>
      </div>
      <div class={`cl-state ${props.row.stateTone}`}>{props.row.stateSay}</div>
      <div class="cl-login">
        <div class="cl-line">
          <LoginPick row={props.row} actions={props.actions} />
          <Show when={props.row.kidsCount > 0 && !props.row.locked}>
            <button type="button" class="cl-kids" aria-pressed={String(props.row.along)} aria-label={props.row.alongSay} title={props.row.alongTitle} data-cl-along={props.row.name}
              onClick={() => props.actions.chatsAlong(props.row.name, !props.row.along)}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-fork" /></svg>
              <span>+{props.row.kidsCount}</span>
            </button>
          </Show>
        </div>
        <Show when={props.row.pending}>
          <div class="cl-note pending">
            <svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-clock" /></svg>
            <span>{props.row.pendingSay}</span>
            <button type="button" class="cl-undo" data-cl-undo={props.row.name} onClick={() => props.actions.chatsUndo(props.row.name)}>{props.row.undoSay}</button>
          </div>
        </Show>
        <Show when={props.row.said}><div class="cl-note" classList={{ warn: props.row.saidTone === "warn", ok: props.row.saidTone === "ok" }} role="status">{props.row.said}</div></Show>
      </div>
    </div>
  );
}

function ChatsLogins(props) {
  return (
    <div class="pv-detail cl-detail">
      <div class="pv-head">
        <span class="pv-mark pv-chats-mark"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-swap" /></svg></span>
        <div class="pv-head-say">
          <h2>{props.chats.title} <span class="cl-help" tabindex="0" role="img" aria-label={props.chats.helpSay} title={props.chats.help}>?</span></h2>
          <p>{props.chats.sub}</p>
        </div>
      </div>
      <For each={props.chats.strips}>{(strip) => (
        <div class="cl-strip">
          <span class="cl-strip-name">{strip.name}</span>
          <For each={strip.logins}>{(login) => (
            <span class="cl-login-chip"><b>{login.name}</b><span classList={{ ok: login.tone === "ok", warn: login.tone === "warn" }}>{login.room}</span><span class="cl-chip-n">{login.chats}</span></span>
          )}</For>
        </div>
      )}</For>
      <div class="cl-tools">
        <input class="cl-search" type="search" placeholder={props.chats.queryHint} aria-label={props.chats.queryHint} value={props.chats.query} data-cl-search
          onInput={(ev) => props.actions.chatsQuery(ev.currentTarget.value)} />
        <div class="pv-seg" role="tablist">
          <For each={props.chats.filters}>{(f) => (
            <button type="button" role="tab" class="pv-seg-btn" aria-selected={String(f.on)} data-cl-agent={f.key} onClick={() => props.actions.chatsAgent(f.key)}>{f.label} <span class="cl-n">{f.count}</span></button>
          )}</For>
        </div>
      </div>
      <div class="cl-table" role="table">
        <div class="cl-row cl-head" role="row">
          <span>{props.chats.columns.chat}</span><span>{props.chats.columns.provider}</span><span>{props.chats.columns.state}</span><span>{props.chats.columns.login}</span>
        </div>
        <Show when={props.chats.rows.length} fallback={<p class="wt-none">{props.chats.none}</p>}>
          <For each={props.chats.rows}>{(row) => <ChatRow row={row} actions={props.actions} />}</For>
        </Show>
      </div>
    </div>
  );
}

function Providers(props) {
  return (
    <Show when={!props.model.place} fallback={<AccountsPlace model={props.model.place} act={props.actions.place} />}>
      <ProvidersList model={props.model} actions={props.actions} />
    </Show>
  );
}

function ProvidersList(props) {
  return (
    <Show when={!props.model.trouble} fallback={<><div class="usage-top"><h2>{props.model.title}</h2></div><p class="usage-note">{props.model.trouble}</p></>}>
      <div class="pv-list">
        <div class="pv-list-top"><h2>{props.model.title}</h2><span class="hint">{props.model.sub}</span></div>
        <Show when={props.model.chatsItem}>{(item) => <ChatsItem item={item()} actions={props.actions} />}</Show>
        <For each={props.model.rows}>{(row) => <Item row={row} actions={props.actions} />}</For>
        <p class="pv-foot" innerHTML={props.model.foot} />
      </div>
      <Show when={props.model.chats} fallback={
        <Show when={props.model.detail} fallback={<div class="pv-detail"><p class="wt-none">{props.model.none}</p></div>}>
          <Detail detail={props.model.detail} actions={props.actions} />
        </Show>
      }>
        <ChatsLogins chats={props.model.chats} actions={props.actions} />
      </Show>
    </Show>
  );
}

export function mountProviders(host, extras) {
  return mountView(host, Providers, { trouble: "", title: "", sub: "", foot: "", none: "", rows: [], detail: null, chatsItem: null, chats: null, place: null }, extras);
}
