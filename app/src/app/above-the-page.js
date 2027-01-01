const GAP = 4;
const open = new Map();

function place(box, button) {
  const at = button.getBoundingClientRect();
  Object.assign(box.style, { position: "fixed", inset: "auto", margin: "0", top: `${Math.round(at.bottom + GAP)}px`, right: `${Math.max(GAP, Math.round(window.innerWidth - at.right))}px` });
}

function standAbove(box, button, shown) {
  box.hidden = !shown;
  if (typeof box.showPopover !== "function") return;
  if (!shown) {
    open.delete(box);
    if (box.matches(":popover-open")) box.hidePopover();
    return;
  }
  box.popover = "manual";
  place(box, button);
  if (!box.matches(":popover-open")) box.showPopover();
  open.set(box, button);
}

function placeAgain() {
  for (const [box, button] of open) {
    if (box.isConnected) place(box, button);
    else open.delete(box);
  }
}

window.addEventListener("resize", placeAgain);

export { placeAgain, standAbove };
