import { $, phrase } from "./core.js";
import { hud } from "./hud.js";

const SWITCHES = { code: "t-finder-code", folders: "t-finder-folders" };

const finder = typeof window === "undefined" ? null : window.hiveFinder || null;

let now = null;

function paintFinderSwitches() {
  const group = $("set-finder");
  if (!group) return;
  group.hidden = !now;
  for (const [what, id] of Object.entries(SWITCHES)) {
    const flip = $(id);
    const on = !!now?.[what];
    flip.textContent = phrase(on ? "on" : "off");
    flip.classList.toggle("on", on);
    flip.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

async function setFinder(what, on) {
  if (!finder || !now) return;
  const before = now;
  now = { ...now, [what]: on };
  paintFinderSwitches();
  const said = await finder.set(what, on, phrase("Open a Hive chat here")).catch(() => null);
  now = said?.now || before;
  paintFinderSwitches();
  if (!said?.ok) hud({ icon: "i-warn", tone: "warn", text: phrase("The Finder did not take the change"), mono: said?.error || "" });
}

async function startFinderSettings() {
  for (const [what, id] of Object.entries(SWITCHES)) $(id)?.addEventListener("click", () => setFinder(what, !now?.[what]));
  document.addEventListener("hive:language", () => (now?.folders ? setFinder("folders", true) : paintFinderSwitches()));
  now = (await finder?.now?.().catch(() => null)) || null;
  paintFinderSwitches();
}

startFinderSettings();

export { paintFinderSwitches, setFinder, startFinderSettings };
