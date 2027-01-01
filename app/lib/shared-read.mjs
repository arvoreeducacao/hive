export async function inTime(work, ms, { onLate = () => {}, later = setTimeout, forget = clearTimeout } = {}) {
  let timer;
  const late = new Promise((_, refuse) => {
    timer = later(() => {
      onLate();
      refuse(new Error(`no answer in ${ms / 1000} s`));
    }, ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    forget(timer);
  }
}

export function createSharedRead({ load, freshFor = 0, limit, onLate = () => {}, now = Date.now, later = setTimeout, forget = clearTimeout }) {
  let kept = null;
  let running = null;

  async function start() {
    const waitingOn = new Set();
    const step = async (name, work) => {
      waitingOn.add(name);
      try {
        return await work;
      } finally {
        waitingOn.delete(name);
      }
    };
    try {
      const value = await inTime(Promise.resolve().then(() => load(step)), limit, { onLate: () => onLate([...waitingOn]), later, forget });
      kept = { at: now(), value };
      return value;
    } finally {
      running = null;
    }
  }

  return {
    read: (force = false) => {
      if (!force && kept && now() - kept.at < freshFor) return Promise.resolve(kept.value);
      running ||= start();
      return running;
    },
    forget: () => { kept = null; },
  };
}
