import { followPointer, follower } from "./avatars.js";
import { $, BLOB_FACE, COLOURS, FACES, SHAPES, WEAR, WEAR_SLOTS, avatarFor, avatarKey, avatarSvg, faceSlot, fitsBody, phrase, solidMounts, st, wearKey } from "./core.js";
import { faceSheetOpen, paintFaceSheet, toggleFaceSheet } from "./face-door.js";
import { personFace } from "./person-face.js";
import { brandWanted } from "./preferences.js";
import { devFace, reDeal, wroteFace } from "./team.js";

const wb = { dev: "", s: null };

const welcomeOn = () => !$("welcome").hidden;

const wServed = (s) => s.wantsServer === false || (!!s.server?.answers && !!s.signature?.ok && !!s.claudeOnServer?.loggedIn);

const wAllEssential = (s) => !!s?.machine?.ok && !!s.setup?.ok && wServed(s);

function wAvatar() {
  return st.myFace || avatarFor(wb.dev || st.team.me || "");
}

function rollAvatar() {
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  return { shape: any(SHAPES), face: any(FACES), colour: any(COLOURS) };
}

/* who you are and what you wear travel together on screen, apart in the config, and only the
   first one enters the deal: a shape and colour are one each, a hat is anybody's. */
const wWear = () => st.myWear || {};

const wDressed = () => ({ ...wAvatar(), wear: wWear() });

const dressedKey = (spec) => `${avatarKey(spec)} ${wearKey(spec?.wear)}`.trim();

const myName = () => wb.dev || st.team.me || "";

const faceChoiceKey = () => (st.myBlob ? BLOB_FACE : avatarKey(wAvatar()));

const myFaceSvg = (salt) => (st.myBlob ? personFace(myName()) : avatarSvg(wDressed(), { salt }));

const brandKey = () => (st.myBlob ? `${BLOB_FACE} ${st.team.me}` : dressedKey(devFace(st.team.me)));

const WEAR_SLOT_WORD = { glasses: "glasses", hat: "hat", extra: "extra bits" };

const WEAR_WORD = {
  none: "none", round: "round", square: "square",
  cap: "cap", beanie: "beanie", bucket: "bucket hat", headband: "headband", tophat: "top hat", crown: "crown", party: "party hat", wizard: "wizard hat", fedora: "fedora hat", cowboy: "cowboy hat",
  bowtie: "bow tie", bow: "bow", scarf: "scarf", tie: "tie", moustache: "moustache"
};


function ownerOfSlot(spec) {
  reDeal();
  for (const [dev, other] of st.dealt) if (dev !== st.team.me && wroteFace(dev) && faceSlot(other) === faceSlot(spec)) return dev;
  return "";
}

/* the face first — shape, expression, colour, a shape and colour somebody else wears greyed
   out — and the wardrobe under it, one row per slot with "none" first. every option is drawn on
   your own face over what you already wear, so the combination is seen before it is clicked.
   nothing in the wardrobe is ever taken: clothes are not part of the deal. */
function facePickerViewModel() {
  const me = wAvatar();
  const worn = wWear();
  const style = {
    key: "style", cap: phrase("style"), part: "style",
    opts: [
      { key: "robot", value: "robot", taken: false, worn: !st.myBlob, title: phrase("robot"), svg: avatarSvg(wDressed(), { salt: "style-robot" }) },
      { key: BLOB_FACE, value: BLOB_FACE, taken: false, worn: !!st.myBlob, title: BLOB_FACE, svg: personFace(myName()) }
    ]
  };
  if (st.myBlob) return [style];
  const face = (cap, part, list) => ({
    key: part, cap, part,
    opts: list.map((value) => {
      const spec = { ...me, [part]: value, wear: worn };
      const owner = part === "face" ? "" : ownerOfSlot(spec);
      return {
        key: value, value, taken: !!owner, worn: me[part] === value,
        title: owner ? `${value} — ${owner} already wears it` : value,
        svg: avatarSvg(spec, { salt: `${part}-${value}` })
      };
    })
  });
  const wardrobe = (slot) => ({
    key: slot, cap: phrase(WEAR_SLOT_WORD[slot]), part: slot,
    opts: ["none", ...WEAR[slot].filter((value) => fitsBody(me.shape, slot, value))].map((value) => ({
      key: value, value, taken: false, worn: (worn[slot] || "none") === value,
      title: phrase(WEAR_WORD[value]),
      svg: avatarSvg({ ...me, wear: { ...worn, [slot]: value === "none" ? undefined : value } }, { salt: `${slot}-${value}` })
    }))
  });
  return [style, face("body", "shape", SHAPES), face("screen", "face", FACES), face("colour", "colour", COLOURS), ...WEAR_SLOTS.map(wardrobe)].filter((row) => row.opts.length > 1);
}

function paintAvatar() {
  paintBrandAvatar();
  paintFaceSheet();
  paintSettingsFace();
}

st.cfgFaceOpen = false;

function paintSettingsFace() {
  const said = settingsFaceViewModel();
  const mug = $("cfg-mug");
  if (mug) mug.innerHTML = said.mug;
  const way = $("cfg-open");
  if (way) {
    way.textContent = said.way;
    way.setAttribute("aria-expanded", said.open ? "true" : "false");
  }
  const box = $("cfg-pick");
  if (box) box.hidden = !said.open;
  cfgFaceSolid.show({ rows: said.rows });
}

let cfgFaceSolid = null;

function settingsFaceViewModel() {
  return {
    mug: myFaceSvg("cfg"),
    way: phrase(st.cfgFaceOpen ? "done" : "change"),
    open: st.cfgFaceOpen,
    rows: st.cfgFaceOpen ? facePickerViewModel() : []
  };
}

solidMounts.push((hive) => {
  const pick = $("cfg-face");
  if (pick) cfgFaceSolid = hive.mountFacePicker(pick);
});

function toggleSettingsFace(on) {
  st.cfgFaceOpen = on === undefined ? !st.cfgFaceOpen : !!on;
  paintSettingsFace();
  if (st.cfgFaceOpen) $("cfg-pick")?.scrollIntoView({ block: "nearest" });
}

function paintBrandAvatar() {
  const slot = $("brand-mug");
  if (!slot) return;
  /* the setting decides whether there is a face here at all. hiding it also closes the sheet it
     opens: the picker lives in the settings too, so nothing is trapped behind a button that left. */
  slot.hidden = !brandWanted();
  if (slot.hidden) {
    st.mugPlayer?.stop();
    st.mugPlayer = null;
    if (faceSheetOpen()) toggleFaceSheet(false);
    if (follower.slot === slot) follower.slot = null;
    slot.innerHTML = "";
    return;
  }
  /* whoever was playing here is done: its loop runs until the pose is idle, and it would keep
     drawing over this face sixty times a second. */
  st.mugPlayer?.stop();
  st.mugPlayer = null;
  /* the same face the rest of the hive draws for you. the deal is what settles a clash, and it
     can move you: reading myFace here would show you a face nobody else sees. */
  if (st.myBlob) {
    st.brandDrawn = st.team.me ? brandKey() : "";
    slot.innerHTML = personFace(myName(), st.mugLook);
    slot.classList.add("av-alive");
    if (follower.slot === slot) follower.slot = null;
    return;
  }
  const me = (st.team.me && devFace(st.team.me)) || st.myFace || (wb.dev ? avatarFor(wb.dev) : null) || avatarFor(st.team?.me || "");
  st.brandDrawn = st.team.me ? dressedKey(me) : "";
  slot.innerHTML = avatarSvg(me, { salt: "brand", title: wb.dev ? `${wb.dev}: your face in the Hive` : "your face in the Hive" });
  /* mounting a mood took the breath, the sway and the blink away, because the engine was drawing
     every frame itself and the two would have fought. handing the face back has to hand those
     back with it — without this the first mood of the session is the last time the face moves. */
  slot.classList.add("av-alive");
  followPointer(slot, me);
}

export { WEAR_SLOT_WORD, WEAR_WORD, brandKey, cfgFaceSolid, dressedKey, faceChoiceKey, facePickerViewModel, myFaceSvg, ownerOfSlot, paintAvatar, paintBrandAvatar, paintSettingsFace, rollAvatar, settingsFaceViewModel, toggleSettingsFace, wAllEssential, wAvatar, wDressed, wWear, wb, welcomeOn };
