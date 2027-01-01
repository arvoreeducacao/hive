const OPEN_MS = 90;
const CLOSE_MS = 260;

export function hoverCard({ shown, open, close, stays = () => false }) {
  let opens = 0;
  let closes = 0;
  let pinned = false;
  const rest = () => { clearTimeout(opens); clearTimeout(closes); };
  return {
    rest,
    isPinned: () => pinned,
    pin: (on = true) => { pinned = on; },
    keep: () => clearTimeout(closes),
    came() {
      rest();
      if (!shown()) opens = setTimeout(() => { if (!shown()) open(); }, OPEN_MS);
    },
    left() {
      rest();
      if (pinned || stays()) return;
      closes = setTimeout(() => { if (!pinned && !stays()) close(); }, CLOSE_MS);
    }
  };
}
