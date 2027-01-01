import { cellOn } from "./cell-on.js";

const FIELD_FLOOR = ".sv-composer, .sv-box, .sv-well, .sv-bar, .sv-bar-fill, .sv-btns";

function writeFromTheFloor(form, textarea) {
  form.addEventListener("mousedown", (ev) => {
    if (ev.button !== 0 || !cellOn() || !ev.target.matches(FIELD_FLOOR)) return;
    ev.preventDefault();
    if (textarea.disabled) return;
    textarea.focus();
  });
}

export { FIELD_FLOOR, writeFromTheFloor };
