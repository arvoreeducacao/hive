export const LOST_AFTER_MS = 2500;

export const SURE_AFTER_MS = 600;

export const BACK_FOR_MS = 2600;

export const STUCK_FOR_MS = 12 * 60 * 60 * 1000;

const SAME_WORDS_MS = 10000;

export function createNet({ moved, seen = () => true, online = () => true, later = setTimeout, drop = clearTimeout }) {
  let up = false;
  let everUp = false;
  let lost = false;
  let back = false;
  let waits = null;
  let rests = null;

  function look() {
    waits = null;
    if (up || lost || !seen()) return;
    drop(rests);
    back = false;
    lost = true;
    moved({ lost, first: !everUp });
  }

  function wait() {
    if (up || lost || waits !== null) return;
    waits = later(look, online() ? LOST_AFTER_MS : SURE_AFTER_MS);
  }

  function settle() {
    back = false;
    moved({ lost: false, settled: true });
  }

  return {
    get lost() { return lost; },
    get back() { return back; },
    get up() { return up; },
    get says() { return lost ? (online() ? "no connection" : "no internet") : back ? "back online" : ""; },
    stream(isUp) {
      up = isUp;
      if (!isUp) return wait();
      everUp = true;
      drop(waits);
      waits = null;
      if (!lost) return;
      lost = false;
      back = true;
      moved({ lost });
      rests = later(settle, BACK_FOR_MS);
    },
    woke() {
      drop(waits);
      waits = null;
      wait();
    }
  };
}

export function stuckWithoutComputer({ seat, midway, at, now = Date.now() }) {
  return !!seat && !seat.closedAt && !seat.online && seat.runnerKind !== "pod" && now - at < STUCK_FOR_MS && midway();
}

const filesNamed = (files) => JSON.stringify((files || []).map(({ name, size }) => [name, size]));

export function alreadyArrived(held, one) {
  return (held?.intents || []).some((each) => each.mine && each.intent?.type === "say" && each.intent.text === one.text && filesNamed(each.intent.files) === filesNamed(one.files) && (each.at || 0) >= one.at - SAME_WORDS_MS);
}
