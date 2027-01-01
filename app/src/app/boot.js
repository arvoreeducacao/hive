import { reloadConfig } from "./brand-face.js";
import { arriveOnADraft } from "./draft-seat.js";
import { enter } from "./entry.js";
import { flushDrafts } from "./kept-drafts.js";
import { PAGE_BEAT, openPopupTab, pullPages } from "./chat-and-panes.js";
import { DEFAULT_SOUNDS, SWITCHED, VOLUME_DEFAULT, ensureAudio, flipNotice, playSound, setAnswered, setKnocks, setSound, setSounds, setVolume } from "./chimes-and-notices.js";
import { $, every, st } from "./core.js";
import { driveHive } from "./fleet-socket.js";
import { goTo, pull } from "./focus-navigation.js";
import { pullHistory } from "./history.js";
import { disarmLeader, paintKeys } from "./leader-key.js";
import { LIMIT_BEAT, pullLimits } from "./limit-chip.js";
import { RESOURCES_BEAT, pullResources } from "./resources.js";
import { bootPlane } from "./plane.js";
import { bootBrandFace, bootGaze, bootLanguage, bootLook, bootPet } from "./preferences.js";
import { pullThreads } from "./prs.js";
import { CALM_KEY, DIM_KEY, paintCalm, paintPrefs } from "./pure-helpers.js";
import { bootLayout } from "./seat-layout.js";
import { bootSolid, wearKept } from "./shared.js";
import { bootSttPrefs } from "./stt-prefs.js";
import { DICTATION_BEAT, pullDictation } from "./stt.js";
import { structPool } from "./structured-seats.js";
import { ART_WEBVIEW } from "./subagents-dock.js";
import { KNOCKS_TICK, paceTeam, pullKnocks, pullTeam } from "./team.js";
import { HiveSocket } from "./terminal-history.js";
import { PR_BEAT_AWAY, pullPrs } from "./thread.js";
import { bootWelcome, pullUpdate } from "./tour.js";

window.__hiveSeats = () => structPool;

if (ART_WEBVIEW) window.seatBrowser?.onPopup?.((wcId, url) => openPopupTab(wcId, url));

try {
  const d = localStorage.getItem(DIM_KEY); if (d !== null) st.dimOn = !!d;
  const c = localStorage.getItem(CALM_KEY); if (c !== null) st.calmOn = c !== "full";
} catch {}

paintPrefs();

paintCalm();

for (const kind of SWITCHED) {
  $(`s-${kind}`).addEventListener("change", (e) => {
    setSounds({ ...st.sounds, [kind]: e.target.value });
    playSound(st.sounds[kind]);
  });
  $(`p-${kind}`).addEventListener("click", () => { ensureAudio(); playSound($(`s-${kind}`).value); });
  $(`t-${kind}`).addEventListener("click", () => flipNotice(kind));
}
$("t-knocks").addEventListener("click", () => setKnocks(!st.teamKnocks));

bootWelcome();

window.hiveGoTo = goTo;

setSounds(DEFAULT_SOUNDS, true);

setVolume(VOLUME_DEFAULT, true);

setSound(false, true);

setAnswered(false, true);

wearKept();

bootLayout();

bootPlane();

bootLanguage();

bootSolid();

bootLook();

bootPet();

bootBrandFace();

bootGaze();

paintKeys();

window.addEventListener("blur", disarmLeader);

reloadConfig();

const openFleetSocket = (path) => (window.hiveLink ? new HiveSocket(path) : new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${path}`));

const hive = driveHive({ pull, every, open: openFleetSocket, sessions: () => st.data?.sessions || [] });

hive.pull().then(() => arriveOnADraft());

enter();

document.addEventListener("visibilitychange", () => { if (document.hidden) flushDrafts(); });

window.addEventListener("beforeunload", flushDrafts);

pullPrs();

st.prBeat = PR_BEAT_AWAY;

every("prs", PR_BEAT_AWAY, pullPrs);

pullPages();

every("pages", PAGE_BEAT, pullPages);

pullThreads(false);

pullHistory(true);

pullUpdate();

every("update", 15000, pullUpdate);

pullTeam(false);

paceTeam();

pullKnocks();

every("knocks", KNOCKS_TICK, pullKnocks, { background: true });

pullLimits();

every("limits", LIMIT_BEAT, () => pullLimits());

pullResources();

every("resources", RESOURCES_BEAT, () => pullResources());

bootSttPrefs();

pullDictation();

every("dictation", DICTATION_BEAT, pullDictation);

