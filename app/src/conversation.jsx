import { For, Match, Show, Switch, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { phrase, spokenNow } from "/assets/i18n.mjs";
import { raycast } from "./raycast.js";
import { mountView } from "./view.jsx";
import { ansiSpans, clockOf, fullTimeOf, liveFor, liveThoughtLine, plainStep, workingSays } from "./app/timeline-rows.js";
import { cellOn } from "./app/cell-on.js";
import { Waiting } from "./panels/waiting.jsx";
import { askWords } from "./app/cell-words.js";
import { personChatOf, personFaceHtml } from "./app/bond-words.js";
import { whenBondsMove } from "./app/bond-moves.js";
import { readlineKeys } from "./app/composer-editing.js";
import { jsonSpans } from "./app/tool-inspector.js";

function Raw(props) {
  const hold = document.createElement("div");
  hold.innerHTML = props.html ?? "";
  props.wire?.(hold);
  return [...hold.childNodes];
}

function Icon(props) {
  return <svg class={props.class} aria-hidden="true"><use href={`#${props.glyph}`} /></svg>;
}

const TL_ICONS = {
  clip: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  pen: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
  terminal: '<path d="M12 19h8"/><path d="m4 17 6-6-6-6"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  brain: '<path d="M12 18V5"/><path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"/><path d="M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5"/><path d="M17.997 5.125a4 4 0 0 1 2.526 5.77"/><path d="M18 18a4 4 0 0 0 2-7.464"/><path d="M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517"/><path d="M6 18a4 4 0 0 1-2-7.464"/><path d="M6.003 5.125a4 4 0 0 0-2.526 5.77"/>',
  hammer: '<path d="m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9"/><path d="m18 15 4-4"/><path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/><path d="M6.38 18.7 4 21"/><path d="M17.64 18.67 20 21"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  alert: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  stop: '<circle cx="12" cy="12" r="10"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  working: '<path d="M10.1 2.182a10 10 0 0 1 3.8 0"/><path d="M13.9 21.818a10 10 0 0 1-3.8 0"/><path d="M17.609 3.721a10 10 0 0 1 2.69 2.7"/><path d="M2.182 13.9a10 10 0 0 1 0-3.8"/><path d="M20.279 17.609a10 10 0 0 1-2.7 2.69"/><path d="M21.818 10.1a10 10 0 0 1 0 3.8"/><path d="M3.721 6.391a10 10 0 0 1 2.7-2.69"/><path d="M6.391 20.279a10 10 0 0 1-2.69-2.7"/>'
};

function TlIcon(props) {
  return <svg class={`tl-i${props.class ? ` ${props.class}` : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" innerHTML={TL_ICONS[props.name] || TL_ICONS.hammer} />;
}

const gone = new Set();

function Favicon(props) {
  const [failed, setFailed] = createSignal(gone.has(props.src));
  return (
    <Show when={!failed()} fallback={props.fallback}>
      <img class={props.class} src={props.src} alt="" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer" on:error={() => { gone.add(props.src); setFailed(true); }} />
    </Show>
  );
}

function TlTime(props) {
  return <Show when={props.at}><span class="tl-time" title={fullTimeOf(props.at, spokenNow())}>{clockOf(Number(props.at), phrase)}</span></Show>;
}

const clockOn = (block) => (cellOn() && !block.streaming && block.at ? clockOf(Number(block.at), phrase) : undefined);

/* the stamp is not the component's: a hover paints it straight into the block, and a run that
   grows takes it off the one that no longer ends the run. so the block keeps whatever was hung on
   it, and lets go of it the moment the model says this is no longer the tail. */
function keepsTheStamp(el, block) {
  createEffect(() => {
    if (block.stamped) return;
    el.classList.remove("lit");
    el.querySelector(":scope > .sv-stamp")?.remove();
  });
}

function EarlierWords(props) {
  return (
    <div class="sv-was-list">
      <For each={props.block.was}>{(one) => (
        <div class="sv-was-one">
          <Show when={one.at}><span class="sv-was-at">{clockOf(Number(one.at), phrase)}</span></Show>
          <For each={one.parts}>{(html) => <Raw html={html} wire={props.wire} />}</For>
        </div>
      )}</For>
    </div>
  );
}

function shotArrived(img) {
  for (const el of [img.closest(".mshot"), img.closest(".mshots")]) el?.setAttribute("data-here", "");
}

function Said(props) {
  const [open, setOpen] = createSignal(false);
  const changed = () => cellOn() && !props.block.streaming && !!props.block.was?.length;
  return (
    <div
      ref={(node) => keepsTheStamp(node, props.block)}
      class="sv-msg md"
      data-clock={changed() ? undefined : clockOn(props.block)}
      data-edited={changed() ? "" : undefined}
      classList={{ streaming: !!props.block.streaming, stamped: !!props.block.stamped, "tl-nometa": !!props.row?.derived && !props.row.meta }}
      data-seq={props.block.seq || undefined}
      data-at={props.block.at || undefined}
      data-said={props.block.said || undefined}
      attr:hidden={props.row?.hidden ? "until-found" : undefined}
      data-fold={props.row?.hidden ? props.row.fold : undefined}
    >
      <Show when={changed() && open()}><EarlierWords block={props.block} wire={props.actions.wire} /></Show>
      <For each={props.block.parts}>{(html) => <Raw html={html} wire={props.actions.wire} />}</For>
      <Show when={props.block.shots?.length}>
        <div class="mshots">
          <For each={props.block.shots}>{(one) => (
            <span class="mshot" classList={{ kept: !!one.kept }}>
              <img
                src={one.src}
                alt={one.alt}
                title={one.title}
                data-path={one.path}
                on:click={(ev) => props.actions.shot(one.path, ev.currentTarget)}
                on:load={(ev) => shotArrived(ev.currentTarget)}
                on:error={(ev) => props.actions.shotGone(ev.currentTarget)}
              />
              <span class="mkeep">
                <Show when={one.kept} fallback={
                  <Show when={one.keeping} fallback={
                    <button type="button" class="mk" title={props.block.words.keepTitle} on:click={() => props.actions.keepAsk(one)}>{props.block.words.keep}</button>
                  }>
                    <Show when={one.keeping === "busy"} fallback={
                      <span class="mk-ask">
                        <input
                          type="text"
                          class="mk-cap"
                          placeholder={props.block.words.caption}
                          maxlength="200"
                          ref={(node) => queueMicrotask(() => node.focus())}
                          on:keydown={(ev) => {
                            if (ev.key === "Enter") { ev.preventDefault(); props.actions.keepPrint(one, ev.currentTarget.value, ev.currentTarget.parentElement.querySelector(".mk-after")?.value ?? "last"); }
                            if (ev.key === "Escape") { ev.preventDefault(); props.actions.keepAsk(one); }
                          }}
                        />
                        <input
                          type="text"
                          class="mk-after"
                          inputmode="numeric"
                          placeholder={props.block.words.after}
                          title={props.block.words.afterTitle}
                          maxlength="4"
                          on:keydown={(ev) => {
                            if (ev.key === "Enter") { ev.preventDefault(); props.actions.keepPrint(one, ev.currentTarget.parentElement.querySelector(".mk-cap")?.value ?? "", ev.currentTarget.value); }
                            if (ev.key === "Escape") { ev.preventDefault(); props.actions.keepAsk(one); }
                          }}
                        />
                      </span>
                    }>
                      <span class="mk-busy">{props.block.words.keeping}</span>
                    </Show>
                    <Show when={one.keepError}><span class="mk-err">{one.keepError}</span></Show>
                  </Show>
                }>
                  <a class="mk-done" href={one.kept} on:click={(ev) => { ev.preventDefault(); props.actions.openKept(one); }}>{props.block.words.kept}</a>
                </Show>
              </span>
            </span>
          )}</For>
        </div>
      </Show>
      <Show when={changed()}>
        <button type="button" class="sv-was" aria-expanded={open() ? "true" : "false"} title={phrase("See what it said before")} on:click={() => setOpen(!open())}>{`${phrase("edited")} ${clockOf(Number(props.block.at), phrase)}`}</button>
      </Show>
    </div>
  );
}

const CHATS_ICON = '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>';

const LONG_LINE = 220;

function PersonLine(props) {
  const [open, setOpen] = createSignal(false);
  const long = () => props.long ?? (String(props.text || "").length > LONG_LINE || String(props.text || "").split("\n").length > 4);
  return (
    <div
      ref={(node) => props.block && keepsTheStamp(node, props.block)}
      class="person-line"
      classList={{ out: !!props.out, bad: !!props.failed, open: open(), "sv-user peer slack-line": !!props.slack, stamped: !!props.slack && !!props.block.stamped, "tl-steer": !!props.steer }}
      data-cid={props.block?.dataset?.cid || undefined}
      data-uuid={(props.slack && props.block.dataset?.uuid) || undefined}
      data-seq={props.block?.seq || undefined}
      data-at={props.block?.at || undefined}
      data-said={(props.slack && props.block.said) || undefined}
    >
      <Show when={props.face} fallback={<Raw html={personFaceHtml(props.person.dev)} />}>{props.face}</Show>
      <div class="person-said">
        <span class="person-who">{props.who}{props.aside}</span>
        <Show when={props.html || props.text}><div class="person-text" classList={{ long: long() && !open() }} data-clock={props.clock}>{props.html ? <Raw html={props.html} wire={props.wire} /> : props.text}{props.marks}</div></Show>
        <Show when={long()}><button type="button" class="person-more" aria-expanded={open() ? "true" : "false"} on:click={() => setOpen(!open())}>{phrase(open() ? "Show less" : "Show full message")}</button></Show>
        {props.foot}
        <Show when={props.failed}><span class="person-bad">{phrase("Not sent: {why}", { why: props.failed })}</span></Show>
      </div>
    </div>
  );
}

const [bondsAt, setBondsAt] = createSignal(0);

whenBondsMove(() => setBondsAt((at) => at + 1));

function chatSays(person, handle) {
  bondsAt();
  const chat = personChatOf(handle)?.chat || person.chat;
  return chat ? `${person.name} · ${chat}` : person.name;
}

function ToPerson(props) {
  const who = () => (props.block.asks ? phrase("Asked {who} to connect", { who: props.block.name }) : phrase("To {who}", { who: chatSays(props.block, props.block.seat) }));
  return <PersonLine out person={props.block} who={who()} text={props.block.text} failed={props.block.failed} />;
}

function ConnectionNote(props) {
  return <div class="person-note" data-seq={props.block.seq || undefined} role="note"><Raw html={personFaceHtml(props.person.dev)} /><span>{props.block.aboutConnection}</span></div>;
}

function PeerBubble(props) {
  return (
    <Show when={props.row.from.person} fallback={<SeatBubble block={props.block} row={props.row} actions={props.actions} />}>
      <Show when={!props.block.aboutConnection} fallback={<ConnectionNote block={props.block} person={props.row.from.person} />}>
        <PersonLine block={props.block} person={props.row.from.person} who={chatSays(props.row.from.person, props.row.from.seat)} text={props.block.text} html={props.block.body} wire={props.actions.wire} />
      </Show>
    </Show>
  );
}

function RequestMarks(props) {
  return (
    <span class="bd-marks" data-clock={clockOn(props.block)}>
      <For each={props.block.marks}>{(mark) => (
        <button type="button" class="bd-mark" data-id={mark.id} data-kind={mark.kind} title={mark.says} aria-label={mark.says}>
          <svg viewBox="0 0 20 23" aria-hidden="true">
            <path class="f" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z" />
            <path class="a" pathLength="100" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z" />
            <path class="k" pathLength="100" d="M6.2 11.8 9 14.4 14 8.8" />
          </svg>
        </button>
      )}</For>
    </span>
  );
}

function SlackFiles(props) {
  return (
    <div class="slack-files">
      <For each={props.names}>{(name) => <span class="slack-file" title={phrase("This file is in the Slack thread")}><TlIcon name="clip" />{name}</span>}</For>
    </div>
  );
}

function SlackLine(props) {
  const note = () => props.row.slack;
  const marked = () => cellOn() && !!props.block.marks?.length;
  const from = () => [note().who || phrase("Someone"), note().place].filter(Boolean).join(" · ");
  return (
    <PersonLine
      block={props.block}
      face={<span class="slack-face" role="img" aria-label="Slack"><Icon glyph="i-slack" /></span>}
      who={from()}
      aside={<Show when={note().link}><a class="slack-open" href={note().link} title={note().link} on:click={(ev) => { ev.preventDefault(); props.actions.openLink?.(note().link, ev); }}>{phrase("Open the thread")}</a></Show>}
      text={props.block.text}
      html={props.block.text ? props.block.body : ""}
      long={!!note().long}
      clock={marked() ? undefined : clockOn(props.block)}
      marks={<Show when={marked()}><RequestMarks block={props.block} /></Show>}
      steer={props.row.steer}
      slack
      wire={props.actions.wire}
      foot={<Show when={note().files.length}><SlackFiles names={note().files} /></Show>}
    />
  );
}

function SeatBubble(props) {
  const from = () => props.row.from;
  return (
    <div
      ref={(node) => keepsTheStamp(node, props.block)}
      class="sv-user peer sv-peer-fold"
      classList={{ stamped: !!props.block.stamped, open: !!props.row.open, "tl-steer": !!props.row.steer }}
      data-cid={props.block.dataset.cid || undefined}
      data-seq={props.block.seq || undefined}
      data-at={props.block.at || undefined}
      data-said={props.block.said || undefined}
    >
      <div class="pf-head">
        <button type="button" class="pf-toggle" aria-expanded={props.row.open ? "true" : "false"} title={from().says} on:click={() => props.actions.toggle?.("users", props.block.key)}>
          <svg class="pf-i" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" innerHTML={CHATS_ICON} />
          <span class="pf-from">{from().name}</span>
          <Show when={!props.row.open}><span class="pf-gist">{props.row.gist}</span></Show>
          <TlIcon name={props.row.open ? "chevronDown" : "chevron"} class="pf-chev" />
        </button>
        <button type="button" class="pf-open" on:click={(ev) => { ev.stopPropagation(); props.actions.openSeat?.(from().seat); }}>{phrase("Open thread")}</button>
      </div>
      <div class="pf-body" hidden={!props.row.open}>
        <Show when={props.block.thumbs.some((thumb) => !thumb.inline)}>
          <span class="uatts">
            <For each={props.block.thumbs.filter((thumb) => !thumb.inline)}>{(thumb) => (
              <span class="uatt" title={thumb.title} data-path={thumb.path} on:click={(ev) => props.actions.shot(thumb.path, ev.currentTarget)}>
                <img src={thumb.src} alt={thumb.alt} />
                <span class="am">{thumb.mark}</span>
                <span class="an">{thumb.name}</span>
              </span>
            )}</For>
          </span>
        </Show>
        <Show keyed when={props.block.body}>{(html) => <Raw html={html} wire={props.actions.wire} />}</Show>
      </div>
    </div>
  );
}

const WAKE_LOOK = {
  "check-failed": { icon: "alert", tone: "bad", says: "check failed" },
  "checks-passed": { icon: "check", tone: "ok", says: "checks passed" },
  approved: { icon: "check", tone: "ok", says: "approved" },
  "changes-requested": { icon: "alert", tone: "warn", says: "changes requested" },
  comment: { icon: "message", tone: "talk", says: "new comment" },
  conflict: { icon: "alert", tone: "warn", says: "conflicts with the base" },
  merged: { icon: "merge", tone: "merged", says: "merged" },
  closed: { icon: "stop", tone: "", says: "closed" }
};

const shortPr = (key) => String(key).split("/").pop();

function wakeTitle(event) {
  if (event.kind === "comment") {
    const who = String(event.detail || "").split(":")[0].trim();
    if (who) return phrase("{who} commented", { who });
  }
  if (event.kind === "checks-passed" && event.detail === "approved") return phrase("checks passed and approved");
  return phrase(WAKE_LOOK[event.kind]?.says || "changed");
}

function wakeDetail(event) {
  if (event.kind === "comment") return String(event.detail || "").replace(/^[^:]*:\s*/, "");
  if (event.kind === "checks-passed") return "";
  return event.detail || "";
}

function WakeNote(props) {
  return (
    <div class="tl-wakes" role="note" aria-label={phrase("The chat woke up because a pull request changed")} data-at={props.block.at || undefined} data-seq={props.block.seq || undefined}>
      <For each={props.row.wake.events}>{(event) => (
        <div class={`tl-wake ${WAKE_LOOK[event.kind]?.tone || ""}`}>
          <TlIcon name={WAKE_LOOK[event.kind]?.icon || "eye"} class="tl-wake-i" />
          <span class="tl-wake-what"><b>{`${shortPr(event.key)} · ${wakeTitle(event)}`}</b>
            <span class="tl-wake-detail">{[wakeDetail(event), phrase("the chat woke up")].filter(Boolean).join(" · ")}</span>
          </span>
          <TlTime at={props.block.at} />
        </div>
      )}</For>
    </div>
  );
}

const PARK_WAKE_SAYS = {
  person: "You woke the chat",
  check: "The chat woke up: what it waited for happened",
  watch: "The chat woke up: what it watches changed",
  reply: "The chat woke up: {who} answered",
  time: "The chat woke up at the time it set",
  call: "The chat called you, and you did not pick up"
};

function ParkNote(props) {
  return (
    <div class="tl-wakes" role="note" hidden={!!props.row.hidden} data-at={props.block.at || undefined} data-seq={props.block.seq || undefined}>
      <div class="tl-wake">
        <TlIcon name="clock" class="tl-wake-i" />
        <span class="tl-wake-what"><b>{phrase(PARK_WAKE_SAYS[props.row.park.how], { who: props.row.park.who || "" })}</b><span class="tl-wake-detail" title={props.row.park.task}>{props.row.park.task}</span></span>
        <TlTime at={props.block.at} />
      </div>
    </div>
  );
}

function Switched(props) {
  return (
    <div class="tl-switch tl-quiet" role="note">
      <span class="tl-switch-line" aria-hidden="true" />
      <span class="tl-switch-label">{props.block.from}<span class="tl-switch-arrow"> → </span>{props.block.to}</span>
      <span class="tl-switch-line" aria-hidden="true" />
    </div>
  );
}

function UnreadLine(props) {
  return <div class="tl-unread tl-quiet" role="separator" aria-label={props.row.label}><span>{props.row.label}</span></div>;
}

function Bubble(props) {
  const marked = () => cellOn() && !!props.block.marks?.length;
  return (
    <Show when={!props.row?.park} fallback={<ParkNote block={props.block} row={props.row} />}>
    <Show when={!props.row?.wake} fallback={<WakeNote block={props.block} row={props.row} />}>
    <Show when={!props.row?.slack} fallback={<SlackLine block={props.block} row={props.row} actions={props.actions} />}>
    <Show when={!props.row?.from || props.block.editing} fallback={<PeerBubble block={props.block} row={props.row} actions={props.actions} />}>
    <Show when={props.block.editing} fallback={
      <div
        ref={(node) => keepsTheStamp(node, props.block)}
        class="sv-user"
        data-clock={marked() ? undefined : clockOn(props.block)}
        classList={{ peer: !!props.block.peer, stamped: !!props.block.stamped, "tl-steer": !!props.row?.steer, "sv-pending": props.block.sending === "pending", "sv-failed": props.block.sending === "failed", "net-held": !!props.block.net }}
        aria-busy={props.block.sending === "pending" ? "true" : undefined}
        data-cid={props.block.dataset.cid || undefined}
        data-uuid={props.block.dataset.uuid || undefined}
        data-seq={props.block.seq || undefined}
        data-turn-start={props.block.turnStart ? "1" : undefined}
        data-at={props.block.at || undefined}
        data-said={props.block.said || undefined}
      >
        <Show when={props.row?.steer}>
          <span
            class="tl-steer-mark"
            classList={{ unread: !!props.row.steerUnread, auto: !!props.row.steerAuto }}
            title={
              props.row.steerAuto
                ? (props.row.steerUnread
                  ? phrase("Auto-steered into the active turn{sure}. Waiting for the agent to read this between steps.", { sure: Number.isFinite(props.row.steerAuto.probability) ? ` (${Math.round(props.row.steerAuto.probability * 100)}%)` : "" })
                  : phrase("Auto-steered into the active turn{sure}{why}", { sure: Number.isFinite(props.row.steerAuto.probability) ? ` (${Math.round(props.row.steerAuto.probability * 100)}%)` : "", why: props.row.steerAuto.reason ? ` · ${props.row.steerAuto.reason}` : "" }))
                : (props.row.steerUnread
                  ? phrase("Waiting for the agent to read this. It reads steers between steps, after a running command finishes.")
                  : phrase("Steered the active turn"))
            }
          >
            <TlIcon name={props.row.steerAuto ? "sparkles" : "redo"} />
            <span>
              {props.row.steerAuto
                ? (props.row.steerUnread ? phrase("Auto-steered · waiting to be read") : phrase("Auto-steered"))
                : (props.row.steerUnread ? phrase("Steer · waiting to be read") : phrase("Steer"))}
            </span>
          </span>
        </Show>
        <Show when={props.block.thumbs.some((thumb) => !thumb.inline)}>
          <span class="uatts">
            <For each={props.block.thumbs.filter((thumb) => !thumb.inline)}>{(thumb) => (
              <span class="uatt" title={thumb.title} data-path={thumb.path} on:click={(ev) => props.actions.shot(thumb.path, ev.currentTarget)}>
                <img src={thumb.src} alt={thumb.alt} />
                <span class="am">{thumb.mark}</span>
                <span class="an">{thumb.name}</span>
              </span>
            )}</For>
          </span>
        </Show>
        <Show when={props.row?.long} fallback={<Show keyed when={props.block.body}>{(html) => <Raw html={html} wire={props.actions.wire} />}</Show>}>
          <div class="tl-ubody" classList={{ "tl-folded": !props.row.open }}>
            <Show keyed when={props.block.body}>{(html) => <Raw html={html} wire={props.actions.wire} />}</Show>
          </div>
          <div class="tl-ufoot">
            <button type="button" class="tl-ubtn" aria-expanded={props.row.open ? "true" : "false"} on:click={() => props.actions.toggle?.("users", props.block.key)}>{props.row.toggle}</button>
          </div>
        </Show>
        <Show when={marked()}>
          <RequestMarks block={props.block} />
        </Show>
        <Show when={props.block.net}>
          <span class="net-mark" data-net={props.block.net} role="img" aria-label={props.block.net === "went" ? phrase("Sent") : phrase("Goes out when the internet is back")}><i></i><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.4 4.2 7.6 8.2 2.8" /></svg></span>
        </Show>
      </div>
    }>
      <EditBubble block={props.block} actions={props.actions} />
    </Show>
    </Show>
    </Show>
    </Show>
    </Show>
  );
}

const EDIT_TALLEST = 320;

function fitEdit(node) {
  node.style.height = "auto";
  node.style.height = `${Math.min(node.scrollHeight, EDIT_TALLEST)}px`;
}

function EditBubble(props) {
  const edit = () => props.block.editing || {};
  let box = null;
  const [revert, setRevert] = createSignal(false);
  const save = () => props.actions.editSave(props.block, box?.value ?? "", !!edit().revert && revert());
  const cancel = () => props.actions.editCancel(props.block);
  return (
    <div class="sv-edit" classList={{ busy: !!edit().busy }}>
      <div class="sv-edit-box">
        <textarea
          ref={(node) => {
            box = node;
            node.value = edit().text || "";
            queueMicrotask(() => {
              node.focus();
              node.setSelectionRange(node.value.length, node.value.length);
              fitEdit(node);
            });
          }}
          class="sv-edit-text"
          rows="1"
          aria-label={edit().label}
          on:input={(ev) => fitEdit(ev.currentTarget)}
          on:keydown={(ev) => {
            ev.stopPropagation();
            if (readlineKeys(ev, ev.currentTarget)) return;
            if (ev.key === "Escape") { ev.preventDefault(); cancel(); }
            else if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); save(); }
          }}
        />
        <Show when={props.block.thumbs.length}>
          <span class="sv-edit-att">
            <For each={props.block.thumbs}>{(thumb) => (
              <span class="sv-edit-chip"><img src={thumb.src} alt={thumb.alt} /><span>{thumb.mark} · {thumb.name}</span></span>
            )}</For>
          </span>
        </Show>
      </div>
      <div class="sv-edit-row">
        <span class="sv-edit-hint" classList={{ bad: !!edit().error }} role={edit().error ? "alert" : undefined}>{edit().error || (edit().revert && revert() ? edit().revertHint : edit().hint)}</span>
        <Show when={edit().revert}>
          <label class="sv-edit-revert">
            <input type="checkbox" checked={revert()} disabled={!!edit().busy} on:change={(ev) => setRevert(ev.currentTarget.checked)} />
            <span>{edit().revert}</span>
          </label>
        </Show>
        <button type="button" class="sv-edit-cancel" on:click={cancel}>{edit().cancel}<kbd>esc</kbd></button>
        <button type="button" class="sv-edit-save" disabled={!!edit().busy} on:click={save}>{edit().save}<kbd>⏎</kbd></button>
      </div>
    </div>
  );
}

const saysRestart = (block) => cellOn() && /(^|\s)sv-restarted(\s|$)/.test(block.cls || "");

const LINKED_FRESH_MS = 2000;

function Linked(props) {
  return (
    <div class={props.block.cls} classList={{ fresh: Date.now() - props.block.linked.at < LINKED_FRESH_MS }}>
      <svg class="lk-mark" viewBox="0 0 20 23" aria-hidden="true">
        <path class="f" d="M10 1.5 18.5 6.4V16.6L10 21.5 1.5 16.6V6.4Z" />
        <path class="k" pathLength="100" d={props.block.linked.ready ? "M6.2 11.8 9 14.4 14 8.8" : "M10 7V12.4M10 16V16.1"} />
      </svg>
      <span class="lk-words"><b>{props.block.linked.name}</b>{` ${props.block.linked.says}`}</span>
    </div>
  );
}

function Meta(props) {
  return (
    <div class={props.block.cls}>
      <Show when={saysRestart(props.block)} fallback={props.block.text}>
        <span class="rs-said">
          <svg class="rs-mark" viewBox="8 6 88 88" aria-hidden="true"><path pathLength="1" d="M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6" /><circle cx="81.6" cy="70.6" r="9.5" /></svg>
          <span class="rs-words">{props.block.text}</span>
        </span>
      </Show>
    </div>
  );
}

function Think(props) {
  return (
    <details class="sv-think" classList={{ timed: !!props.block.dur, "tl-log": !!props.row?.derived }}>
      <Show when={props.block.label !== undefined} fallback={
        <summary><span class="tw c">{props.block.thinking}</span><span class="tw n">{props.block.thought}</span><span class="tdur">{props.block.dur}</span></summary>
      }>
        <summary>{props.block.label}</summary>
      </Show>
      <div class="tk">{props.block.body}</div>
    </details>
  );
}

function Command(props) {
  const spans = createMemo(() => (props.block.whole ? ansiSpans(props.block.out ?? "") : []));
  createEffect(() => { if (!props.block.whole && !props.block.loading && !props.block.loadError) props.actions.output?.(props.block); });
  return (
    <div class="tl-cmd">
      <div class="tl-cmd-line">{props.block.cmd}</div>
      <Switch>
        <Match when={props.block.loadError}><div class="tl-cmd-exit">{phrase("Couldn't load output: {error}", { error: props.block.loadError })}</div></Match>
        <Match when={!props.block.whole}><Show when={cellOn()} fallback={<div class="tl-cmd-note">{phrase("Loading output…")}</div>}><div class="tl-cmd-wait"><Waiting shape="text" say={phrase("Loading output…")} /></div></Show></Match>
        <Match when={!props.block.out}><div class="tl-cmd-note">{props.block.running ? "" : phrase("No output.")}</div></Match>
        <Match when={props.block.out}>
          <Show when={props.block.cut}><div class="tl-cmd-note">{phrase("Earlier output not shown")}</div></Show>
          <div class="tl-cmd-out">
            <For each={spans()}>{(span) => (span.cls || span.css ? <span class={span.cls || undefined} style={span.css || undefined}>{span.text}</span> : span.text)}</For>
          </div>
        </Match>
      </Switch>
      <Show when={props.block.exit !== null && props.block.exit !== undefined && props.block.exit !== 0}>
        <div class="tl-cmd-exit">{phrase("Ended with error {n}", { n: props.block.exit })}</div>
      </Show>
    </div>
  );
}

function JsonText(props) {
  const spans = createMemo(() => jsonSpans(props.text));
  return <For each={spans()}>{(span) => (span.cls ? <span class={span.cls}>{span.text}</span> : span.text)}</For>;
}

function ToolArgs(props) {
  return (
    <div class="tinsp">
      <For each={props.rows}>{(row) => (
        <div class="tinsp-row" classList={{ "tinsp-block": !!row.json || row.text.includes("\n") }}>
          <span class="tinsp-key">{askWords(row.key)}</span>
          <Show when={row.json} fallback={<span class="tinsp-val">{row.text}</span>}>
            <span class="tinsp-val tinsp-json"><JsonText text={row.text} /></span>
          </Show>
        </div>
      )}</For>
    </div>
  );
}

const EXTERNAL_ICON = '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>';

function WebResults(props) {
  return (
    <div class="tweb">
      <div class="tweb-q">{props.web.query}</div>
      <Show when={props.web.links.length}>
        <ul class="tweb-links">
          <For each={props.web.links}>{(one) => (
            <li>
              <a href={one.url} target="_blank" rel="noopener noreferrer" title={one.url} on:click={(ev) => ev.stopPropagation()}>
                <span class="tweb-title">{one.title}</span>
                <svg class="tweb-out" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" innerHTML={EXTERNAL_ICON} />
              </a>
              <Show when={one.snippet}><p class="tweb-snip">{one.snippet}</p></Show>
            </li>
          )}</For>
        </ul>
      </Show>
      <Show when={props.web.rest}><div class="tweb-rest">{props.web.rest}</div></Show>
    </div>
  );
}

function TlThink(props) {
  return (
    <details class="tl-think tl-log tl-quiet">
      <summary class="tl-line">
        <span class="tl-ico"><TlIcon name={props.block.label === undefined ? "brain" : "hammer"} /></span>
        <span class="tl-label"><span class="tl-think-head">{props.block.label ?? phrase("Thought")}</span> {liveThoughtLine(props.block.body || "")}</span>
        <TlIcon name="chevron" class="tl-chev" />
      </summary>
      <div class="tl-think-body">{props.block.body}</div>
    </details>
  );
}

const DETAIL_SHUTS_MS = 260;

function Tool(props) {
  const [open, setOpen] = createSignal(false);
  const shell = () => !!props.row?.derived && !!props.block.cmd;
  const why = () => (cellOn() && props.block.why) || "";
  const stepSays = () => (cellOn() ? why() || plainStep(props.block, phrase) : props.block.name);
  const follow = (el) => {
    if (el.open || !cellOn()) return void setOpen(el.open);
    setTimeout(() => setOpen(el.open), DETAIL_SHUTS_MS);
  };
  return (
    <details
      class="sv-tool"
      classList={{ running: !!props.block.running, "sv-keep": !!props.block.keep, "tl-log": !!props.row?.derived }}
      data-kind={props.block.face}
      data-tool={props.block.tool}
      data-t0={props.block.t0 || undefined}
      data-ms={props.block.ms || undefined}
      data-shot={props.block.shot || undefined}
      on:toggle={(ev) => follow(ev.currentTarget)}
    >
      <summary title={cellOn() ? [stepSays(), props.block.arg].filter(Boolean).join("\n\n") : props.block.title}>
        <Show when={props.block.favicon && !(raycast() && props.block.stat === "bad")} fallback={<Icon class="tico" glyph={raycast() && props.block.stat === "bad" ? "i-warn" : props.block.glyph} />}>
          <Favicon src={props.block.favicon} class="tico tfav" fallback={<Icon class="tico" glyph={props.block.glyph} />} />
        </Show>
        <span class="tname">{stepSays()}</span>
        <span class="tsrv" hidden={!props.block.server}>{props.block.server}</span>
        <span class="targ">{why() ? "" : props.block.arg}</span>
        <span class="tlink">
          <Show when={props.block.link}>
            <a href={props.block.link.url} target="_blank" rel="noopener noreferrer" on:click={(ev) => ev.stopPropagation()}>{props.block.link.label}</a>
          </Show>
        </span>
        <span class="tms">{props.block.took}</span>
        <Show when={props.row?.derived}><TlTime at={props.block.at} /></Show>
        <Show when={raycast()} fallback={
          <Show when={props.block.stat} fallback={<span class="tstat">…</span>}>
            <span class={`tstat ${props.block.stat}`}><Icon glyph={props.block.stat === "bad" ? "i-x" : "i-check"} /></span>
          </Show>
        }>
          <Switch fallback={<span class="tstat"><i class="tspin" /></span>}>
            <Match when={props.block.stat === "bad"}><span class="tstat bad">{props.block.failed}</span></Match>
            <Match when={props.block.stat}><span class={`tstat ${props.block.stat}`}><Icon glyph="i-check" /></span></Match>
          </Switch>
        </Show>
      </summary>
      <Show when={props.block.edit}>
        <div class="tedit" data-file={props.block.edit.file}>
          <span class="tepath">{props.block.edit.path}</span>
          <span class="tedelta"><span class="add">+{props.block.edit.added}</span> <span class="del">-{props.block.edit.removed}</span></span>
          <Show when={props.row?.diff}>
            <button type="button" class="tx-cf-edit" data-act="turn-diff" data-n={props.row.diff.n} data-file={props.row.diff.file} on:click={(ev) => { ev.preventDefault(); ev.stopPropagation(); props.actions.files?.(ev.currentTarget); }}>{props.row.diff.label}</button>
          </Show>
        </div>
      </Show>
      <Show when={shell()} fallback={
        <>
          <Show when={open() && props.block.args?.length && !props.block.web}><ToolArgs rows={props.block.args} /></Show>
          <Show when={open() && props.block.web} fallback={
            <pre class="tbody" classList={{ "has-diff": !!props.block.diff, "tjson": open() && !!props.block.json }}>
              <Show when={open() && props.block.json} fallback={props.block.body}><JsonText text={props.block.json} /></Show>
            </pre>
          }>
            <WebResults web={props.block.web} />
          </Show>
          <Show when={props.block.diff}>
            <div class="tdiff"><For each={props.block.diff}>{(line) => <span class={line.cls}>{line.text || "​"}</span>}</For></div>
          </Show>
        </>
      }>
        <Show when={open()}><Command block={props.block} actions={props.actions} /></Show>
      </Show>
      <Show when={props.block.sub !== undefined}><div class="tsub">{props.block.sub}</div></Show>
      <Show when={props.block.shots?.length}>
        <div class="tshots">
          <For each={props.block.shots}>{(one) => (
            <img
              src={one.src}
              alt={one.alt}
              title={one.title}
              data-path={one.path}
              on:click={(ev) => props.actions.shot(one.path, ev.currentTarget)}
              on:load={(ev) => props.actions.shotSeen(ev.currentTarget)}
              on:error={(ev) => props.actions.shotGone(ev.currentTarget)}
            />
          )}</For>
        </div>
      </Show>
    </details>
  );
}

const SUBAGENT_STATE = { running: "Running", done: "Finished", failed: "Failed", stopped: "Stopped" };

function subagentClock(at, now) {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
}

function SubagentCard(props) {
  const sub = () => props.block.subagent;
  const live = () => sub().state === "running";
  const open = (ev) => props.actions.subagent?.(sub().id, ev);
  const stateSays = () => phrase(SUBAGENT_STATE[sub().state] || "Running");
  const tip = () => [sub().title, stateSays()].join(" · ");
  return (
    <button
      type="button"
      class="tl-sub"
      data-state={sub().state}
      data-use={sub().id}
      title={tip()}
      aria-label={phrase("Open subagent {title}", { title: sub().title })}
      on:click={(ev) => { ev.preventDefault(); open(ev); }}
      on:auxclick={(ev) => { if (ev.button === 1) { ev.preventDefault(); open({ metaKey: true }); } }}
      on:mousedown={(ev) => { if (ev.button === 1) ev.preventDefault(); }}
    >
      <span class="tl-sub-ico"><TlIcon name="bot" /><i class="tl-sub-dot" /></span>
      <span class="tl-sub-main">
        <span class="tl-sub-title">{sub().title}</span>
        <span class="tl-sub-detail">{sub().detail || stateSays()}</span>
      </span>
      <Show when={sub().shot} keyed>{(src) => <img class="tl-sub-shot" src={src} alt="" decoding="async" on:error={(ev) => { ev.currentTarget.hidden = true; }} />}</Show>
      <Show when={sub().detail && !live()}><span class="tl-sub-state">{stateSays()}</span></Show>
      <span class="tl-sub-time" ref={(el) => subagentTick(el, () => (live() ? sub().t0 : 0), () => (sub().t1 && sub().t0 ? subagentClock(sub().t0, sub().t1) : ""))} />
      <TlIcon name="chevron" class="tl-sub-chev" />
    </button>
  );
}

function PeerFrom(props) {
  return (
    <div class="sv-peer-from">
      {props.block.from}
      <b on:click={(ev) => { ev.stopPropagation(); props.actions.seat(props.block.seat || props.block.name); }}>{props.block.name}</b>
      <span class="kind">{props.block.says}</span>
    </div>
  );
}

function MemoryTurn(props) {
  const b = () => props.block;
  return (
    <div class="sv-memturn" data-memory="turn">
      <div class="mh"><Show when={cellOn()} fallback={<span class="mglyph" aria-hidden="true">🧠</span>}><TlIcon name="brain" class="mglyph" /></Show><span>{b().head}</span></div>
      <For each={b().items}>{(one) => (
        <div class="mrow" data-id={one.id} classList={{ gone: one.gone, busy: one.busy }}>
          <button type="button" class="mtext" title={b().openSay} on:click={() => (one.sent ? props.actions.memoryTeam(one.sent.file) : props.actions.memory(one.id))}>
            <span class="mname">{one.shown}</span>
            <Show when={one.description}><span class="mdesc">{one.description}</span></Show>
          </button>
          <Show when={one.reason}><span class="mwhy">{one.reason}</span></Show>
          <Show when={!one.gone} fallback={
            <span class="macts"><span class="mgone">{b().goneSay}</span><button type="button" class="mlink" data-mem-undo disabled={one.busy} on:click={() => props.actions.memoryUndo(b(), one)}>{b().undoSay}</button></span>
          }>
            <span class="macts">
              <span class="mscope" role="group" aria-label={b().scopeSay}>
                <For each={b().scopes}>{(opt) => (
                  <button type="button" data-scope={opt.scope} aria-pressed={one.scope === opt.scope ? "true" : "false"} disabled={one.busy} on:click={() => props.actions.memoryScope(b(), one, opt.scope)}>{opt.say}</button>
                )}</For>
              </span>
              <Show when={one.sorting}><span class="msort">{b().sortingSay}</span></Show>
              <Show when={one.scope === "team" && !one.sorting}>
                <Show when={!one.sent} fallback={<span class="msent" data-mem-sent>{b().sentSay}</span>}>
                  <Show when={b().teamReady} fallback={<span class="mnote" data-mem-no-server>{b().noServerSay}</span>}>
                    <Show when={one.held} fallback={
                      <button type="button" class="mlink msend" data-mem-send disabled={one.busy} on:click={() => props.actions.memorySend(b(), one)}>{one.sending ? b().sendingSay : b().sendSay}</button>
                    }>
                      <button type="button" class="mlink msend" data-mem-force disabled={one.busy} on:click={() => props.actions.memoryForce(b(), one)}>{one.sending ? b().sendingSay : b().forceSay}</button>
                    </Show>
                  </Show>
                </Show>
              </Show>
              <Show when={!one.sent}><button type="button" class="mlink mdrop" data-mem-drop disabled={one.busy} on:click={() => props.actions.memoryDrop(b(), one)}>{b().dropSay}</button></Show>
            </span>
          </Show>
          <Show when={one.held}><span class="mheld" role="status" data-mem-held>{one.held}</span></Show>
          <Show when={one.error}><span class="merr" role="alert">{one.error}</span></Show>
        </div>
      )}</For>
      <div class="mfoot">{b().foot}</div>
    </div>
  );
}

function Work(props) {
  return (
    <details class="sv-work" classList={{ bad: !!props.block.bad }}>
      <summary><Show when={raycast()}><Icon class="wchev" glyph="i-chev" /></Show><span class="wname">{props.block.name}</span><span class="wbad">{props.block.badly}</span><span class="wms">{props.block.ms}</span></summary>
      <div class="wbody"><For each={props.block.items}>{(one) => <Block block={one} actions={props.actions} />}</For></div>
    </details>
  );
}

function Retry(props) {
  return (
    <div class="tl-retry tl-quiet tl-log" data-state={props.block.state} role={props.block.state === "retrying" ? "status" : undefined}>
      <span class="tl-ico"><TlIcon name={props.block.state === "failed" ? "alert" : "refresh"} /></span>
      <span class="tl-label" classList={{ "tl-shine": props.block.state === "retrying" }}>{props.block.label}</span>
      <Show when={props.block.why}><span class="tl-why" title={props.block.code || props.block.why}>· {props.block.why}</span></Show>
    </div>
  );
}

function Stopped(props) {
  const [open, setOpen] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const copy = () => navigator.clipboard.writeText(props.block.raw).then(() => setCopied(true), () => setCopied(false));
  return (
    <section class="cell-trouble" classList={{ past: !!props.block.past }}>
      <p class="trb-title">{phrase("The answer stopped midway")}</p>
      <p class="trb-why">{props.block.why}</p>
      <div class="trb-acts">
        <Show when={!props.block.past}><button type="button" class="cell-bt main" on:click={() => props.actions.goOn?.()}>{phrase("Continue")}</button></Show>
        <button type="button" class="cell-bt txt trb-see" aria-expanded={open() ? "true" : "false"} on:click={() => setOpen(!open())}><span>{phrase(open() ? "Hide the error" : "See the error")}</span><TlIcon name="chevronDown" /></button>
      </div>
      <Show when={open()}>
        <div class="trb-raw"><pre>{props.block.raw}</pre><button type="button" class="cell-bt txt" on:click={copy}>{copied() ? phrase("Copied") : phrase("Copy")}</button></div>
      </Show>
    </section>
  );
}

function Block(props) {
  return (
    <Switch>
      <Match when={props.block.kind === "said"}><Said block={props.block} row={props.row} actions={props.actions} /></Match>
      <Match when={props.block.kind === "bubble"}><Bubble block={props.block} row={props.row} actions={props.actions} /></Match>
      <Match when={props.block.kind === "meta" && props.block.linked}><Linked block={props.block} /></Match>
      <Match when={props.block.kind === "meta"}><Meta block={props.block} /></Match>
      <Match when={props.block.kind === "think"}>
        <Show when={props.row?.derived} fallback={<Think block={props.block} row={props.row} />}><TlThink block={props.block} /></Show>
      </Match>
      <Match when={props.block.kind === "tool" && props.block.subagent}><SubagentCard block={props.block} actions={props.actions} /></Match>
      <Match when={props.block.kind === "tool"}><Tool block={props.block} row={props.row} actions={props.actions} /></Match>
      <Match when={props.block.kind === "retry"}><Retry block={props.block} /></Match>
      <Match when={props.block.kind === "stopped"}><Stopped block={props.block} actions={props.actions} /></Match>
      <Match when={props.block.kind === "peer"}><PeerFrom block={props.block} actions={props.actions} /></Match>
      <Match when={props.block.kind === "outside"}><ToPerson block={props.block} /></Match>
      <Match when={props.block.kind === "switch"}><Switched block={props.block} /></Match>
      <Match when={props.block.kind === "memturn"}><MemoryTurn block={props.block} actions={props.actions} /></Match>
      <Match when={props.block.kind === "work"}><Work block={props.block} actions={props.actions} /></Match>
      <Match when={props.block.kind === "node"}>{props.block.el}</Match>
    </Switch>
  );
}

function TurnFold(props) {
  return (
    <div class="tl-fold tl-quiet" classList={{ open: !!props.row.open }}>
      <button type="button" aria-expanded={props.row.open ? "true" : "false"} on:click={() => props.actions.toggle("unfolded", props.row.fold)}>
        <span>{props.row.label}</span>
        <TlIcon name={props.row.open ? "chevronDown" : "chevron"} class="tl-chev" />
      </button>
      <TlTime at={props.row.at} />
    </div>
  );
}

function WorkToggle(props) {
  return (
    <div class="tl-work tl-quiet tl-log" classList={{ open: !!props.row.open, bad: !!props.row.bad }}>
      <button type="button" class="tl-line" aria-expanded={props.row.open ? "true" : "false"} on:click={() => props.actions.toggle("expanded", props.row.group)}>
        <span class="tl-ico"><TlIcon name={props.row.icon} /></span>
        <span class="tl-label">{props.row.summary}</span>
        <TlTime at={props.row.at} />
      </button>
    </div>
  );
}

function WorkGroup(props) {
  return (
    <div class="tl-group tl-quiet tl-log" data-group={props.row.group || undefined}>
      <For each={props.row.items}>{(item) => <Block block={item.block} row={item} actions={props.actions} />}</For>
    </div>
  );
}

function ThoughtLine(props) {
  return (
    <span class="tl-line tl-thought">
      <span class="tl-ico"><TlIcon name="brain" /></span>
      <span class="tl-label">{props.text}</span>
    </span>
  );
}

const SHOTS_SEEN = 6;

function Step(props) {
  return (
    <div class="tl-step" classList={{ streaming: !!props.row.streaming }}>
      <i class="tl-step-dot" aria-hidden="true" />
      <div class="tl-step-said md"><For each={props.row.parts}>{(html) => <Raw html={html} wire={props.actions.wire} />}</For></div>
      <TlTime at={props.row.at} />
    </div>
  );
}

function StepShots(props) {
  const over = () => props.row.shots.length - SHOTS_SEEN;
  return (
    <div class="tl-shots">
      <For each={props.row.shots.slice(-SHOTS_SEEN)}>{(one) => (
        <img src={one.src} alt={one.alt} title={one.title} data-path={one.path} decoding="async" on:click={(ev) => props.actions.shot(one.path, ev.currentTarget)} on:error={(ev) => ev.currentTarget.remove()} />
      )}</For>
      <Show when={over() > 0}><span class="tl-shots-more">{phrase("and {n} more", { n: over() })}</span></Show>
    </div>
  );
}

function WorkLive(props) {
  return (
    <div class="tl-live tl-quiet tl-log" classList={{ active: !!props.row.active, open: !!props.row.open }}>
      <button type="button" class="tl-live-btn" aria-expanded={props.row.open ? "true" : "false"} on:click={() => props.actions.toggle("expanded", props.row.group)}>
        <Show when={props.row.thought}><ThoughtLine text={props.row.thought} /></Show>
        <span class="tl-line">
          <span class="tl-ico"><Show when={props.row.favicon} fallback={<TlIcon name={props.row.icon} />}><Favicon src={props.row.favicon} class="tl-i tl-fav" fallback={<TlIcon name={props.row.icon} />} /></Show></span>
          <span class="tl-label" classList={{ "tl-shine": !!props.row.active }}>{props.row.label}</span>
        </span>
      </button>
    </div>
  );
}

function ThinkingRow(props) {
  const inside = () => (
    <>
      <Show when={props.row.thought}><ThoughtLine text={props.row.thought} /></Show>
      <span class="tl-line">
        <span class="tl-ico"><TlIcon name="brain" /></span>
        <span class="tl-label tl-shine">{props.row.label}</span>
      </span>
    </>
  );
  return (
    <div class="tl-live tl-quiet tl-log active" classList={{ open: !!props.row.open }}>
      <Show when={props.row.group} fallback={<div class="tl-live-btn">{inside()}</div>}>
        <button type="button" class="tl-live-btn" aria-expanded={props.row.open ? "true" : "false"} on:click={() => props.actions.toggle("expanded", props.row.group)}>{inside()}</button>
      </Show>
    </div>
  );
}

const ticking = new Set();
let tickTimer = 0;

const tickSays = new WeakMap();

function tickAll() {
  const now = Date.now();
  for (const el of ticking) {
    if (!el.dataset.t0) continue;
    const said = (tickSays.get(el) || ((at, at2) => workingSays(at, phrase, at2)))(Number(el.dataset.t0), now);
    if (el.textContent !== said) el.textContent = said;
  }
  if (!ticking.size) {
    clearInterval(tickTimer);
    tickTimer = 0;
  }
}

function tickRef(el, t0) {
  ticking.add(el);
  if (!tickTimer) tickTimer = setInterval(tickAll, 1000);
  onCleanup(() => ticking.delete(el));
  createEffect(() => {
    const at = Number(t0()) || 0;
    if (at) el.dataset.t0 = String(at);
    else delete el.dataset.t0;
    el.textContent = workingSays(at, phrase);
  });
}

function subagentTick(el, t0, still) {
  tickSays.set(el, subagentClock);
  ticking.add(el);
  if (!tickTimer) tickTimer = setInterval(tickAll, 1000);
  onCleanup(() => ticking.delete(el));
  createEffect(() => {
    const at = Number(t0()) || 0;
    if (at) el.dataset.t0 = String(at);
    else delete el.dataset.t0;
    el.textContent = at ? subagentClock(at, Date.now()) : still();
  });
}

const netLine = (net) => (net === "waits" ? phrase("Waiting for the internet") : net === "cloud" ? phrase("Goes on in the cloud") : "");

function Working(props) {
  return (
    <div class="tl-working tl-quiet" data-net={props.row.net || undefined}>
      <Show when={props.row.net || props.row.writing} fallback={<span class="tl-tick" ref={(el) => tickRef(el, () => props.row.t0)} />}><span class="tl-tick">{netLine(props.row.net) || phrase("Writing…")}</span></Show>
    </div>
  );
}

function statusTip(row) {
  if (!row.t0) return row.tip || "";
  return `${row.tip} · ${phrase("running for {d}", { d: liveFor(Date.now() - Number(row.t0)) })}`;
}

function StatusLine(props) {
  const text = () => (
    <>
      {props.row.label}
      <Show when={props.row.detail}>{" "}<span class="tl-status-detail">{props.row.detail}</span></Show>
    </>
  );
  const tipNow = (ev) => { ev.currentTarget.title = statusTip(props.row); };
  return (
    <div class="tl-status tl-quiet" data-tone={props.row.tone || undefined} data-status={props.row.id}>
      <TlIcon name={props.row.icon} />
      <Show when={props.row.open} fallback={<span class="tl-status-label">{text()}</span>}>
        <button type="button" class="tl-status-label tl-status-open" title={statusTip(props.row)} on:pointerenter={tipNow} on:focus={tipNow} on:click={() => props.actions.status?.(props.row.open)}>{text()}</button>
      </Show>
      <Show when={props.row.action}>
        <span aria-hidden="true">·</span>
        <button type="button" class="tl-inline" on:click={() => props.actions.status?.(props.row.act)}>{props.row.action}</button>
      </Show>
      <Show when={props.row.actions?.length}>
        <span class="tl-status-acts">
          <For each={props.row.actions}>{(one) => (
            <button type="button" class="tl-status-icon" data-act={one.act} title={one.label} aria-label={one.label} disabled={!!one.disabled} on:click={() => props.actions.status?.(one.act)}><TlIcon name={one.icon} /></button>
          )}</For>
        </span>
      </Show>
    </div>
  );
}

function Row(props) {
  return (
    <Switch>
      <Match when={props.row.kind === "block"}><Block block={props.row.block} row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "work"}><Work block={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "unread"}><UnreadLine row={props.row} /></Match>
      <Match when={props.row.kind === "turn-fold"}><TurnFold row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "work-toggle"}><WorkToggle row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "work-group"}><WorkGroup row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "step"}><Step row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "step-shots"}><StepShots row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "work-live"}><WorkLive row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "thinking"}><ThinkingRow row={props.row} actions={props.actions} /></Match>
      <Match when={props.row.kind === "working"}><Working row={props.row} /></Match>
      <Match when={props.row.kind === "status"}><StatusLine row={props.row} actions={props.actions} /></Match>
    </Switch>
  );
}

export function Conversation(props) {
  return <For each={props.model.rows}>{(row) => <Row row={row} actions={props.actions} />}</For>;
}

export function mountConversation(host, actions) {
  const view = mountView(host, Conversation, { rows: [] }, { actions });
  const quoteOf = (ev) => ev.target.closest?.(".sv-said-quote[role=button]:not([data-missing])");
  const onClick = (ev) => {
    const quote = quoteOf(ev);
    if (quote) {
      ev.stopPropagation();
      if (!ev.target.ownerDocument.getSelection?.()?.toString()) actions.quote?.(quote);
      return;
    }
    const chip = ev.target.closest?.(".ctx-chip[data-kind=chat], .ctx-chip[data-kind=image][data-path]");
    if (!chip) return;
    ev.stopPropagation();
    if (chip.dataset.kind === "chat") actions.seat(chip.dataset.seat);
    else actions.shot(chip.dataset.path, chip);
  };
  const onKey = (ev) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    const quote = quoteOf(ev);
    if (!quote || ev.target !== quote) return;
    ev.preventDefault();
    ev.stopPropagation();
    actions.quote?.(quote);
  };
  host.addEventListener("click", onClick);
  host.addEventListener("keydown", onKey);
  return {
    show(model) { view.show(model); },
    showRow(at, row) { view.put(["rows", at], row); },
    rows() { return view.model().rows; },
    dispose() { host.removeEventListener("click", onClick); host.removeEventListener("keydown", onKey); view.dispose(); }
  };
}

