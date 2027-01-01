import { api, apiGet, apiPost } from "/assets/api.mjs";
import { cellOn } from "./cell-on.js";
import { $, esc, phrase, solidMounts } from "./core.js";
import { goTo } from "./focus-navigation.js";
import { ask } from "./pod.js";
import { slackIcons, slackPlaceModel } from "./slack-place.js";
import { toClipboard } from "./terminal-history.js";
import { closeHelp } from "./themes.js";

const LOOK_AGAIN = 2500;

const COPIED_FOR = 1600;

const MISSES_BEFORE_SAYING = 3;

let missed = 0;

let watching = null;

let place = null;

const held = { state: null, failed: false, busy: false, copied: false, unreached: false };

function paintPlace(next) {
  Object.assign(held, next);
  if (cellOn()) place?.show(slackPlaceModel(held));
}

export function slackStateSaid(state) {
  const link = state?.link || {};
  if (state?.relayed === false && state?.running) return { text: phrase("connected with this machine's own slack keys"), worry: false };
  if (link.pending) return { text: phrase("waiting for the code on slack…"), worry: false };
  if (link.linked && state?.running) return { text: `${phrase("connected")} · <b>${esc(link.linked)}</b>`, worry: false };
  if (link.linked) return { text: phrase("connected, but the bot cannot be reached right now"), worry: true };
  if (link.trouble) return { text: esc(link.trouble), worry: true };
  if (!link.relay) return { text: phrase("this hive does not know where the team's bot lives"), worry: true };
  return { text: phrase("not connected"), worry: false };
}

function paint(state) {
  const said = slackStateSaid(state);
  $("slack-state").innerHTML = said.worry ? `<span class="worry">${said.text}</span>` : said.text;
  const link = state?.link || {};
  const pending = link.pending;
  $("slack-code-box").hidden = !pending;
  $("slack-code").textContent = pending ? pending.code : "";
  const ownKeys = state?.relayed === false && state?.running;
  $("slack-connect").hidden = !!link.linked || !!pending || ownKeys || !link.relay;
  $("slack-forget").hidden = !link.linked;
}

async function look() {
  try {
    const state = await apiGet("/api/slack");
    missed = 0;
    paint(state);
    paintPlace({ state, failed: false });
  } catch {
    $("slack-state").innerHTML = `<span class="worry">${phrase("the hive did not answer")}</span>`;
    missed += 1;
    paintPlace({ failed: !held.state || missed >= MISSES_BEFORE_SAYING });
  }
}

function keepLooking() {
  if (watching) return;
  watching = setInterval(() => {
    if (!$("help").classList.contains("on")) { clearInterval(watching); watching = null; return; }
    look();
  }, LOOK_AGAIN);
}

document.addEventListener("hive:pref-pane", (e) => {
  if (e.detail !== "slack") return;
  look();
  keepLooking();
});

async function connect() {
  $("slack-connect").disabled = true;
  paintPlace({ busy: true, unreached: false });
  try {
    await apiPost("/api/slack/link", {});
  } catch {
    $("slack-state").innerHTML = `<span class="worry">${phrase("the team's bot did not answer — try again in a moment")}</span>`;
    paintPlace({ unreached: true });
  } finally {
    $("slack-connect").disabled = false;
    paintPlace({ busy: false });
  }
  await look();
  keepLooking();
}

async function forget() {
  try { await api("/api/slack/link", { method: "DELETE" }); } catch {}
  await look();
}

$("slack-connect").addEventListener("click", connect);

$("slack-forget").addEventListener("click", forget);

document.addEventListener("hive:look", () => paintPlace());

solidMounts.push((hive) => {
  place = hive.mountSlack($("slack-place"), {
    icons: slackIcons(),
    act: {
      connect,
      cancel: forget,
      again: look,
      forget: async () => { if (await ask(phrase("Disconnect from Slack?"), phrase("What you write to the bot stops opening chats here."), phrase("Disconnect"))) await forget(); },
      copy: async (code) => {
        await toClipboard(code);
        paintPlace({ copied: true });
        setTimeout(() => paintPlace({ copied: false }), COPIED_FOR);
      },
      open: (name) => { closeHelp(); goTo(name); }
    }
  });
  paintPlace();
});
