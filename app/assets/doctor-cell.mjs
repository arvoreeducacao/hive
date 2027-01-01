import { phrase } from "/assets/i18n.mjs";

export const PLAIN = {
  config: ["This computer is not set up yet", "Until it is, the chats on the team server do not open here."],
  key: ["This computer has no key for the server", "Without it, the chats on the server do not open here."],
  deps: ["A program the Hive needs is missing", "Chats may not open until it is installed."],
  android: ["The phone emulator cannot open", "Only the phone beside a chat needs it."],
  leftovers: ["Closed chats left programs running", "They use memory for nothing."],
  clock: ["The clock of this computer is off", "The server refuses this computer while the time is wrong."],
  pod: ["The server is off", "The chats that live on it wait until it is back."],
  "cloud-door": ["This computer does not reach the server", "The chats that live there do not open here."],
  "last-boot": ["The server had trouble the last time it started", "Part of it may be missing."],
  "allowed-signers": ["The server does not know this computer", "It refuses what you send from here."],
  credential: ["The server lost its Claude account", "The chats there may stop answering."],
  flags: ["New chats on the server stop at a question", "They wait for an answer nobody sees."],
  "cloud-sessions": ["The conversations on the server have no fresh copy", "If its disk is lost, they go with it."],
  "remote-control": ["The remote control of the server is off", "The Claude app does not reach the chats there."],
  repos: ["Projects are missing on the server", "The chats there cannot work on them."],
  "hub-context": ["The chats on the server follow old instructions", "They have not received the latest ones from the team."],
  "hub-contract": ["The chats on the server follow old instructions", "They have not received the latest ones from the team."],
  gh: ["The server is signed out of GitHub", "The chats there cannot open pull requests."],
  "mcp-env": ["Tools on the server are missing keys", "Some of them do not answer in the chats there."],
  disk: ["The server is running out of room", "The chats there may stop working when it is full."]
};

export const NAMES = {
  config: "Settings of this computer",
  key: "Key of this computer",
  deps: "Programs the Hive needs",
  android: "Phone emulator",
  leftovers: "Programs of closed chats",
  clock: "Clock",
  pod: "Server on",
  "cloud-door": "Way to the server",
  "last-boot": "Last start of the server",
  "allowed-signers": "Permission of this computer",
  credential: "Claude account of the server",
  flags: "New chats on the server",
  "cloud-sessions": "Copy of the conversations",
  "remote-control": "Remote control",
  repos: "Projects on the server",
  "hub-context": "Instructions of the team",
  "hub-contract": "Instructions in the chats",
  gh: "GitHub on the server",
  "mcp-env": "Keys of the tools",
  disk: "Room on the server"
};

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const lucide = (paths) => `<svg class="lu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICONS = {
  warning: lucide('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  down: lucide('<path d="m6 9 6 6 6-6"/>'),
  check: lucide('<path d="M20 6 9 17l-5-5"/>'),
  minus: lucide('<path d="M5 12h14"/>'),
  alert: lucide('<path d="M12 8v5"/><path d="M12 16.5v.01"/>')
};

export const plainTitle = (model) => phrase(PLAIN[model?.ids?.[0] || model?.id]?.[0] || model?.title || "");

const plainSaid = (model) => phrase(PLAIN[model?.ids?.[0] || model?.id]?.[1] || "");

export function curesOf(models) {
  const cures = new Map();
  for (const model of models) {
    const how = model.fix?.command || `only:${model.ids.join("+")}`;
    if (cures.has(how)) cures.get(how).push(model);
    else cures.set(how, [model]);
  }
  return [...cures.values()].map((held) => ({
    key: held[0].ids[0],
    ids: held.flatMap((one) => one.ids),
    title: plainTitle(held[0]),
    said: plainSaid(held[0]),
    fix: held[0].fix || null,
    fixId: held[0].fixId || "",
    worst: held.some((one) => one.state === "fail") ? "fail" : "warn",
    found: held.map((one) => ({ title: held.length > 1 ? plainTitle(one) : "", detail: one.detail || "" }))
  }));
}

function stateOf(cure, ctx) {
  const result = cure.ids.map((id) => ctx.resultOf(id)).find(Boolean) || null;
  if (result?.kind === "chat") {
    if (result.name) return { said: phrase("A chat is taking care of it."), button: ["go-chat", phrase("Open the chat"), result.name] };
    if (result.ok) return { said: phrase("Opening a chat."), waiting: phrase("Opening") };
    return { said: phrase("The chat did not open. Try again."), worry: true, chat: true };
  }
  if (result?.running || ctx.busy.has(cure.fixId) || (ctx.fixingAll && cure.fix?.kind === "fix")) return { waiting: phrase("Fixing") };
  if (result && result.ok === false) return { said: phrase("It did not work on its own. A chat can look further."), worry: true, chat: true };
  return { chat: cure.fix?.kind !== "fix" };
}

function mainButton(cure, now, alone) {
  const weight = alone ? "cell-bt main" : "cell-bt";
  if (now.waiting) return `<button type="button" class="cell-bt" disabled>${esc(now.waiting)}</button>`;
  if (now.button) return `<button type="button" class="cell-bt" data-doctor="${now.button[0]}" data-name="${esc(now.button[2])}">${esc(now.button[1])}</button>`;
  if (now.chat) return `<button type="button" class="${weight}" data-doctor="chat-these" data-id="${esc(cure.ids.join(" "))}">${esc(phrase("Fix it in a chat"))}</button>`;
  return `<button type="button" class="${weight}" data-doctor="fix" data-id="${esc(cure.fixId)}">${esc(phrase("Fix"))}</button>`;
}

function details(cure, now, ctx) {
  const lines = cure.found.map((one) => `<p>${one.title ? `<b>${esc(one.title)}</b> ` : ""}${esc(one.detail)}</p>`).join("");
  const results = cure.ids.map((id) => ctx.resultOf(id)).filter((one) => one && one.kind !== "chat" && !one.running && one.ok === false);
  const command = cure.fix?.command ? `<pre>${esc(cure.fix.command)}</pre>` : "";
  const acts = [
    command ? `<button type="button" class="cell-bt" data-doctor="copy-cell" data-id="${esc(cure.key)}">${esc(phrase(ctx.copied === cure.key ? "Copied" : "Copy the command"))}</button>` : "",
    !now.chat && !now.button && !now.waiting ? `<button type="button" class="cell-bt" data-doctor="chat-these" data-id="${esc(cure.ids.join(" "))}">${esc(phrase("Fix it in a chat"))}</button>` : "",
    ctx.canIgnore ? `<button type="button" class="cell-bt txt" data-doctor="ignore-these" data-id="${esc(cure.ids.join(" "))}">${esc(phrase(cure.worst === "fail" ? "Ignore for 7 days" : "Ignore"))}</button>` : ""
  ].join("");
  return `<div class="dc-more">${lines}${results.map((one) => `<p class="worry">${esc(one.text)}</p>`).join("")}${command}<span class="dc-acts">${acts}</span></div>`;
}

const moreButton = (cure, open) => `<button type="button" class="dc-link dc-tog" data-doctor="expand" data-id="${esc(cure.key)}" aria-expanded="${open}" aria-label="${esc(phrase("Details of {what}", { what: cure.title }))}">${esc(phrase("Details"))}${ICONS.down}</button>`;

const saidOf = (cure, now) => {
  const said = now.said || cure.said;
  return said ? `<p${now.worry ? ' class="worry"' : ""} role="status">${esc(said)}</p>` : "";
};

function cureRow(cure, ctx, alone) {
  const now = stateOf(cure, ctx);
  const open = ctx.openId === cure.key;
  const title = alone ? `<h3 id="dr-title">${esc(cure.title)}</h3>` : `<b>${esc(cure.title)}</b>`;
  return `<li class="dc-row" data-ids="${esc(cure.ids.join(" "))}">
    <div class="dc-say">${title}${saidOf(cure, now)}</div>
    <div class="dc-acts">${mainButton(cure, now, alone)}${moreButton(cure, open)}</div>
    ${open ? details(cure, now, ctx) : ""}
  </li>`;
}

function checkLine(item, ctx) {
  const muted = ctx.isMuted(item);
  const loud = item.state === "warn" || item.state === "fail";
  const mark = loud ? (muted ? "minus" : "alert") : item.state === "skip" ? "minus" : "check";
  const say = muted ? phrase("Ignored") : loud ? phrase("Needs a fix") : item.state === "skip" ? phrase("Not used here") : phrase("All good");
  const back = muted ? `<button type="button" class="dc-back" data-doctor="bring-back" data-id="${esc(item.id)}" aria-label="${esc(phrase("Stop ignoring: {what}", { what: phrase(NAMES[item.id] || item.title) }))}">${esc(phrase("Show"))}</button>` : "";
  return `<li class="${loud && !muted ? "loud" : item.state === "ok" ? "ok" : "off"}"><span class="kp-i" title="${esc(say)}">${ICONS[mark]}</span><span>${esc(phrase(NAMES[item.id] || item.title))}<span class="sr">, ${esc(say)}</span></span>${back}</li>`;
}

const row = (name) => `<li class="dc-row" aria-hidden="true"><div class="dc-say"><i class="kp-sk" style="width:${name}px"></i><i class="kp-sk low" style="width:${name + 90}px"></i></div><i class="kp-sk pill"></i></li>`;

const badge = (kind) => `<span class="dc-badge ${kind}" aria-hidden="true">${ICONS[kind === "good" ? "check" : "warning"]}</span>`;

const head = (title) => `<h3 class="dc-head" id="dr-title">${esc(title)}</h3>`;

export function doctorCell(ctx) {
  if (ctx.failed) return `${badge("soft")}${head(phrase("Could not check this computer"))}<div class="dc-foot"><button type="button" class="cell-bt main" data-doctor="reload" ${ctx.checking ? "disabled" : ""}>${esc(phrase(ctx.checking ? "Checking" : "Try again"))}</button></div>`;
  if (!ctx.items.length) return `${badge("soft")}${head(phrase("Checking this computer"))}<ul class="dc-list kp-wait" role="status" aria-label="${esc(phrase("Checking this computer"))}">${row(190)}${row(150)}</ul>`;
  const cures = curesOf(ctx.open);
  const ignored = ctx.items.filter((item) => (item.state === "warn" || item.state === "fail") && ctx.isMuted(item)).length;
  const title = !cures.length ? phrase(ignored ? "Nothing to fix" : "Everything is working") : phrase("{n} things to fix", { n: cures.length });
  const solved = ctx.settled.map((model) => `<li class="dc-done"><span class="kp-i">${ICONS.check}</span>${esc(phrase("{what}: fixed", { what: phrase(NAMES[model.ids[0]] || model.title) }))}</li>`).join("");
  const left = cures.filter((one) => !stateOf(one, ctx).button);
  const all = left.length > 1 ? `<button type="button" class="cell-bt main dc-all" data-doctor="solve-all" ${ctx.fixingAll || ctx.busy.size ? "disabled" : ""}>${esc(phrase(ctx.fixingAll ? "Fixing" : "Fix all"))}</button>` : "";
  return `${badge(cures.length ? "hot" : "good")}${cures.length === 1 ? "" : head(title)}
    ${cures.length ? `<ul class="dc-list">${cures.map((cure) => cureRow(cure, ctx, cures.length === 1)).join("")}</ul>` : ""}
    ${solved ? `<ul class="dc-solved">${solved}</ul>` : ""}
    ${!cures.length && ignored ? `<p class="dc-note">${esc(ignored === 1 ? phrase("You ignored one check. It is in the list.") : phrase("You ignored {n} checks. They are in the list.", { n: ignored }))}</p>` : ""}
    <div class="dc-foot">
      <button type="button" class="dc-link" data-doctor="see-ok" aria-expanded="${ctx.seeAll}">${esc(phrase(ctx.seeAll ? "Hide the checks" : "See the {n} checks", { n: ctx.items.length }))}</button>
      <button type="button" class="dc-link" data-doctor="reload" ${ctx.checking ? "disabled" : ""}>${esc(phrase(ctx.checking ? "Checking" : ctx.still ? "Checked, nothing changed" : "Check again"))}</button>
      ${all}
    </div>
    ${ctx.seeAll ? `<ul class="dc-checks">${ctx.items.map((item) => checkLine(item, ctx)).join("")}</ul>` : ""}`;
}
