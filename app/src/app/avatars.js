import { offerFace } from "./brand-face.js";
import { FRAME_MS } from "/assets/frame-rate.mjs";
import { startIdleClock } from "/assets/avatar/idle-clock.mjs";
import { $, BLOB_FACE, MOOD_BREATH, STAYS, avatarFor, avatarKey, avatarSvg, every, fleetMood, holdOf, lookDeltas, mountPlayer, nearestFree, playOfMood, st, wearKey } from "./core.js";
import { paintRail } from "./mirror.js";
import { personFace } from "./person-face.js";
import { calmly } from "./pure-helpers.js";
import { devFace, faceSvg, holdingKeyboard, takenSlots, wearsBlob } from "./team.js";
import { brandKey, ownerOfSlot, paintBrandAvatar, wAvatar, wb } from "./welcome.js";

st.mugPlayer = null;

/* a blobatar has no robot plays: a play is an event that flashes an expression for its hold, and
   a feeling in STAYS is a state whose expression stays until the fleet changes */
const PLAY_LOOK = {
  sleep: "sleepy", wide: "surprised", alert: "scared", exclaim: "surprised", notify: "surprised",
  burst: "happy", egg: "sleepy", wink: "wink", orbit: "thinking", play: "happy", comet: "happy", swirl: "happy"
};

/* a focused fleet is most of the day, and a face surprised all day says nothing */
const HELD_LOOK = { wide: "thinking" };

st.mugLook = "";

st.mugHeld = "";

const mugFace = () => ({ ...(st.myFace || (wb.dev ? avatarFor(wb.dev) : null) || avatarFor(st.team?.me || "")), wear: st.myWear || {} });

function fleetFeeling() {
  const mine = st.data.sessions || [];
  if (!mine.length) return "sleepy";
  return fleetMood(mine.map((s) => s.mood));
}

function mugMood() {
  const feeling = fleetFeeling();
  if (feeling !== "sleepy") return playOfMood(feeling);
  return (st.data.sessions || []).length ? "idle" : "sleep";
}

function mugBreath(feeling) {
  const slot = $("brand-mug");
  if (slot) slot.style.setProperty("--av-breath", MOOD_BREATH[feeling] || "4s");
}

let restTimer = 0;

const REST_WALK = 0.9;

function mugRest() {
  window.clearTimeout(restTimer);
  st.mugLook = st.mugHeld;
  if (st.mugPlayer) {
    st.mugPlayer.play("idle", { hold: false });
    restTimer = window.setTimeout(paintBrandAvatar, 1000 * REST_WALK);
    return;
  }
  paintBrandAvatar();
}

function mugPlay(state, { hold = true } = {}) {
  const slot = $("brand-mug");
  if (!slot || !slot.isConnected || slot.hidden || calmly()) return;
  /* a mood arriving during the walk back cancels it, or the face would snap to still mid-pose */
  window.clearTimeout(restTimer);
  if (state === "idle") { mugRest(); return; }
  if (st.myBlob) {
    const look = (!hold && HELD_LOOK[state]) || PLAY_LOOK[state] || "";
    if (!hold) st.mugHeld = look;
    st.mugLook = look;
    paintBrandAvatar();
    if (hold) restTimer = window.setTimeout(mugRest, 1000 * holdOf(state));
    return;
  }
  if (!st.mugPlayer) {
    st.mugPlayer = mountPlayer(slot, mugFace(), { salt: "brand", onRest: () => mugRest() });
    slot.classList.remove("av-alive");
  }
  st.mugPlayer.play(state, { hold });
}

st.lastMood = "";

st.lastKnockCount = 0;

let hadKeyboard = false;

const seenDevs = new Set();

st.wasFailing = null;

st.wasBehind = null;

st.brandDrawn = "";

function avatarPulse() {
  /* the config is read before the team is, so the name we belong to may not be known yet:
     the ask waits here until it is, and then only happens once. */
  offerFace();
  if (st.team.me && !st.mugPlayer) {
    const now = brandKey();
    if (now !== st.brandDrawn) { st.brandDrawn = now; paintBrandAvatar(); }
  }
  /* `hold` in the player means "hand the face back after a couple of seconds", so a mood that
     STAYS is the one that asks for hold:false. reading it the other way round is the easy
     mistake here, and it is the difference between a face that says something and one that does
     not. a fleet holds one mood for minutes: flashed, it is two seconds of movement an hour. */
  const feeling = fleetFeeling();
  const mood = mugMood();
  const stays = STAYS.has(feeling);
  /* the second condition is the one this cost an evening: `first` used to swallow the mood the
     fleet was already in when you launched, because a flash at startup is a moment nobody is
     looking at. that is true of a moment and false of a state — and a fleet that is working when
     you open the window and goes on working never changes mood, so the pose never went on at all.
     a state is also re-armed if anything took the player away from us since the last poll. */
  if (mood !== st.lastMood || (stays && !st.mugPlayer && !st.myBlob)) {
    const first = st.lastMood === "";
    st.lastMood = mood;
    if (!stays) st.mugHeld = "";
    if (mood === "idle") mugRest();
    else if (first && !stays) mugRest();
    else mugPlay(mood, { hold: !stays });
  }
  mugBreath(feeling);

  const failing = st.alerts.state === "fail";
  if (st.wasFailing === false && failing) mugPlay("alert");
  st.wasFailing = failing;

  const behind = st.updateState.behind > 0;
  if (st.wasBehind === false && behind) mugPlay("wide");
  st.wasBehind = behind;

  const knocks = (st.knocksOpen || []).length;
  if (knocks > st.lastKnockCount) mugPlay("exclaim");
  st.lastKnockCount = knocks;

  const lent = holdingKeyboard();
  if (lent && !hadKeyboard) mugPlay("wink");
  hadKeyboard = lent;

  for (const d of st.team.devs || []) {
    if (seenDevs.has(d.dev)) continue;
    seenDevs.add(d.dev);
    if (seenDevs.size > st.team.devs.length) teamFlash(d.dev, "comet");
  }
  if (st.team.sharing && !(st.team.devs || []).length) teamWaiting();

}

function lentFace(dev) {
  return `<span class="team-av face av-alive">${faceSvg(dev, `lent-${dev}`)}</span>`;
}

function flashBlob(host, dev, state) {
  host.innerHTML = personFace(dev, PLAY_LOOK[state]);
  window.setTimeout(() => { if (host.isConnected) host.innerHTML = personFace(dev); }, 1000 * holdOf(state));
}

const lentPlayers = new Map();

function lentFlash(seat, dev) {
  if (calmly()) return;
  const host = document.querySelector(`[data-take="${CSS.escape(seat)}"] .team-av`);
  if (!host || !dev) return;
  if (wearsBlob(dev)) return flashBlob(host, dev, "notify");
  let player = lentPlayers.get(seat);
  if (!player) {
    player = mountPlayer(host, devFace(dev), {
      salt: `lent-${dev}`,
      onRest: () => {
        player.stop();
        lentPlayers.delete(seat);
        if (!host.isConnected) return;
        host.classList.add("av-alive");
        host.innerHTML = avatarSvg(devFace(dev), { salt: `lent-${dev}`, title: dev });
      }
    });
    lentPlayers.set(seat, player);
    host.classList.remove("av-alive");
  }
  player.play("notify");
}

const teamPlayers = new Map();

function teamFlash(dev, state) {
  if (calmly()) return;
  const row = $("rail-team")?.querySelector(`.item.team[data-dev="${CSS.escape(dev)}"] .team-av`);
  if (!row) return;
  if (wearsBlob(dev)) return flashBlob(row, dev, state);
  let player = teamPlayers.get(dev);
  if (!player) {
    player = mountPlayer(row, devFace(dev), {
      salt: `team-${dev}`,
      onRest: () => {
        player.stop();
        teamPlayers.delete(dev);
        row.classList.add("av-alive");
        row.innerHTML = avatarSvg(devFace(dev), { salt: `team-${dev}`, title: dev });
      }
    });
    teamPlayers.set(dev, player);
    row.classList.remove("av-alive");
  }
  player.play(state);
}

let waitingPlayer = null;

let orbited = false;

function teamWaiting() {
  if (orbited || !$("brand-mug")) return;
  orbited = true;
  mugPlay("orbit");
}

const followReach = () => Math.hypot(innerWidth, innerHeight);

const follower = { slot: null, spec: null };

const idleClock = startIdleClock({ doc: document, win: window });

function followPointer(slot, spec) {
  follower.slot = slot;
  follower.spec = spec;
}

function aimFace(x, y) {
  const slot = follower.slot;
  if (!slot || !slot.isConnected) return;
  const box = slot.getBoundingClientRect();
  if (!box.width) return;
  const dx = x - (box.left + box.width / 2);
  const dy = y - (box.top + box.height / 2);
  const reach = followReach();
  if (Math.hypot(dx, dy) >= reach) {
    idleClock.aim(slot, null);
    return;
  }
  const yaw = clampAim(dx / (reach / 2)) * 15;
  const pitch = -clampAim(dy / (reach / 2)) * 11;
  idleClock.aim(slot, lookDeltas(follower.spec, yaw, pitch));
}

const clampAim = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);

st.aimQueued = 0;

let pointerAt = { x: 0, y: 0 };

addEventListener("pointermove", (ev) => {
  if (ev.pointerType === "touch") return;
  pointerAt = { x: ev.clientX, y: ev.clientY };
  if (st.aimQueued) return;
  st.aimQueued = window.setTimeout(() => { st.aimQueued = 0; aimFace(pointerAt.x, pointerAt.y); }, FRAME_MS);
}, { passive: true });

document.addEventListener("pointerleave", () => aimFace(-9999, -9999));

/* the one place the face and its clothes are written down — the gate, the sheet and the
   settings all come through here, so no door can change the face on screen and forget the file.
   `quiet` is for a piece of clothing: the burst is for a new face, not for every hat tried on. */
async function saveAvatar({ quiet = false } = {}) {
  /* the last gate: the picker greys the taken ones and the click refuses them, but a config
     edited by hand or two hives choosing in the same second still arrive here. */
  const wanted = wAvatar();
  const owner = ownerOfSlot(wanted);
  st.myFace = owner ? nearestFree(wanted, takenSlots()) : wanted;
  if (!quiet) mugPlay("burst");
  const key = st.myBlob ? BLOB_FACE : avatarKey(st.myFace);
  const worn = wearKey(st.myWear);
  /* the server answers a write with the config it read back, so the face being in there is the
     one proof the write landed. an unrelated complaint about some other key is not our failure,
     which is why this looks for our own keys and not for `error`. */
  let written = false;
  try {
    const r = await (await fetch("/api/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ config: { avatar: key, wear: worn } }) })).json();
    written = r?.config?.avatar === key && wearKey(r?.config?.wear) === worn;
  } catch {}
  paintRail();
  return written;
}

export { PLAY_LOOK, REST_WALK, aimFace, avatarPulse, clampAim, fleetFeeling, followPointer, followReach, follower, hadKeyboard, lentFace, lentFlash, lentPlayers, mugBreath, mugFace, mugMood, mugPlay, mugRest, orbited, restTimer, saveAvatar, seenDevs, teamFlash, teamPlayers, teamWaiting, waitingPlayer };
