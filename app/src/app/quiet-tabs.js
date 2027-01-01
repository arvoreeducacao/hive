const mute = (frame, quiet) => { try { frame?.setAudioMuted?.(quiet); } catch {} };

function hushTab(tab, frame) {
  if (!tab) return;
  tab.quiet = true;
  mute(frame, true);
}

function letTabSound(tab, frame) {
  if (!tab?.quiet) return;
  tab.quiet = false;
  mute(frame, false);
}

function keepTabHush(frame, tab) {
  const tune = () => mute(frame, !!tab.quiet);
  frame.addEventListener("did-attach", tune);
  frame.addEventListener("dom-ready", tune);
}

export { hushTab, keepTabHush, letTabSound };
