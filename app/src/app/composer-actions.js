import { SV_ASK, SV_ASK_SLIM, esc, phrase, composerShaped } from "./core.js";
import { cellOn } from "./cell-on.js";
import { askPlaceholder } from "./composer-ask.js";
import { onComposerMode } from "./composer-modes.js";

const composerAsk = () => phrase(cellOn() ? "Ask anything. / for commands" : "Ask anything. @ files, / commands");

const placeholders = [];

function addPlaceholder(rule) {
  placeholders.push(rule);
}

addPlaceholder((e, mode) => (mode === "question" ? askPlaceholder(e) : ""));
addPlaceholder((e, mode) => (mode === "edit" ? phrase("Edit the queued message") : ""));

function placeholderOf(e, mode) {
  for (const rule of placeholders) {
    const said = rule(e, mode);
    if (said) return said;
  }
  if (composerShaped()) return composerAsk();
  return phrase(e.host.closest(".tile")?.matches(":not(.focused, .open)") ? SV_ASK_SLIM : SV_ASK);
}

function paintPlaceholder(e, form, mode) {
  const box = form.querySelector("textarea");
  if (!box) return;
  const want = placeholderOf(e, mode);
  if (box.placeholder !== want) box.placeholder = want;
}

onComposerMode({
  paint(e, form, mode) {
    paintPlaceholder(e, form, mode);
  }
});

export { addPlaceholder, composerAsk, placeholderOf };
