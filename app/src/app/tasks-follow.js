const FOLLOW_EVERY = 1000;

const FOLLOW_FOR = 15000;

function createRefreshFollower({
  pull,
  isOpen,
  every = FOLLOW_EVERY,
  limit = FOLLOW_FOR,
  now = () => Date.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (timer) => clearTimeout(timer)
}) {
  let follow = null;

  const stop = () => {
    if (follow?.timer) cancel(follow.timer);
    follow = null;
  };

  const later = () => {
    follow.timer = schedule(() => {
      if (!follow) return;
      follow.timer = 0;
      if (!isOpen() || now() >= follow.until) return stop();
      pull();
    }, every);
  };

  const heard = (said) => {
    if (!follow) {
      if (!said?.refreshing || !isOpen()) return;
      follow = { since: Number(said.pulledAt) || 0, until: now() + limit, timer: 0 };
      later();
      return;
    }
    const newer = (Number(said?.pulledAt) || 0) > follow.since;
    if (!said?.refreshing || newer || !isOpen() || now() >= follow.until) return stop();
    if (!follow.timer) later();
  };

  return { heard, stop, active: () => !!follow };
}

export { FOLLOW_EVERY, FOLLOW_FOR, createRefreshFollower };
