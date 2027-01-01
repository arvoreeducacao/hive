import { cellOn } from "./cell-on.js";
import { IS_MAC } from "./core.js";

const PLACES = ".sv-scroll, .sp-pane, .pr-win-body, .modal";

const DOCUMENTS = ".fx-doc, .fx-body, .sp-diff, .cp-pv-code, .cp-pv-md, .sv-paste-body, pre";

const FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

const KEEPS_PICK = 'button, a, [role="button"], [role="menu"], .menu, .md-menu, .sv-quote-pop';

let pressedOn = null;

const elementOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement) || null;

function keepToOnePlace(ev) {
  if (!cellOn()) return;
  const own = elementOf(ev.target)?.closest(PLACES);
  if (!own) return;
  for (const place of document.querySelectorAll(PLACES)) place.classList.toggle("pick-elsewhere", place !== own && !place.contains(own) && !own.contains(place));
}

function letGo(ev) {
  if (ev.button !== 0 || !cellOn()) return;
  pressedOn = elementOf(ev.target);
  for (let place = pressedOn?.closest(".pick-elsewhere"); place; place = place.parentElement?.closest(".pick-elsewhere")) place.classList.remove("pick-elsewhere");
  const picked = document.getSelection();
  if (!picked || picked.isCollapsed || pressedOn?.closest(`${FIELDS}, ${KEEPS_PICK}`)) return;
  if (pressedOn && getComputedStyle(pressedOn).userSelect === "none") picked.removeAllRanges();
}

const selectsAll = (ev) => (IS_MAC ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.code === "KeyA";

function selectOnlyWhatIsRead(ev) {
  if (ev.defaultPrevented || !cellOn() || !selectsAll(ev) || elementOf(ev.target)?.closest(FIELDS)) return;
  ev.preventDefault();
  const page = pressedOn?.isConnected ? pressedOn.closest(DOCUMENTS) : null;
  if (page) document.getSelection()?.selectAllChildren(page);
}

function watchSelection() {
  document.addEventListener("selectstart", keepToOnePlace, true);
  document.addEventListener("pointerdown", letGo, true);
  window.addEventListener("keydown", selectOnlyWhatIsRead);
}

export { DOCUMENTS, PLACES, keepToOnePlace, letGo, selectOnlyWhatIsRead, watchSelection };
