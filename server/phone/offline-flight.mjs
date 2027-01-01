export const GAP = { x: 81.6, y: 70.6 };

export const GAP_R = 9.5;

export const SEEK_FROM = 0.14;

export const BALL = 8;

const GRAVITY = 2600;

const STEP = 1 / 60;

const clamp = (k) => Math.max(0, Math.min(1, k));

const smooth = (k) => k * k * (3 - 2 * k);

const springy = (k) => 1 - Math.exp(-6 * k) * Math.cos(9 * k);

const mix = (from, to, k) => ({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });

export function dropOf(from, floor, hops) {
  const first = Math.sqrt((2 * Math.max(1, floor.y - from.y)) / GRAVITY);
  let speed = GRAVITY * first;
  const leaps = hops.map((keeps) => {
    speed *= keeps;
    return { speed, lasts: (2 * speed) / GRAVITY };
  });
  const lasts = first + leaps.reduce((all, one) => all + one.lasts, 0);
  const at = (t) => {
    const x = from.x + (floor.x - from.x) * (1 - (1 - clamp(t / lasts)) ** 1.6);
    if (t <= first) return { x, y: from.y + (GRAVITY * t * t) / 2 };
    let left = t - first;
    for (const one of leaps) {
      if (left <= one.lasts) return { x, y: floor.y - (one.speed * left - (GRAVITY * left * left) / 2) };
      left -= one.lasts;
    }
    return { x: floor.x, y: floor.y };
  };
  return { lasts, at };
}

function filmed(lasts, look) {
  const count = Math.max(1, Math.round(lasts / STEP));
  return Array.from({ length: count + 1 }, (_, at) => {
    const { x, y, size } = look((at / count) * lasts);
    return { offset: at / count, transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${size.toFixed(3)})` };
  });
}

const HOP = 0.42;

export function fallFilm({ home, floor, start, small, size, leap, hops = [0.52, 0.42, 0.34] }) {
  const drop = dropOf(home, floor, hops);
  const lasts = drop.lasts + HOP;
  const frames = filmed(lasts, (t) => {
    if (t < drop.lasts) return { ...drop.at(t), size: small + (size - small) * clamp((t / drop.lasts) * 2) };
    const k = clamp((t - drop.lasts) / HOP);
    const { x, y } = mix(floor, start, smooth(k));
    return { x, y: y - leap * Math.sin(Math.PI * k), size };
  });
  return { frames, ms: lasts * 1000 };
}

export function snapFilm({ from, gap, size }) {
  const lasts = 0.5;
  const frames = filmed(lasts, (t) => {
    const k = t / lasts;
    return { ...mix(from, gap, springy(k)), size: size * (1 + 0.55 * Math.sin(Math.PI * clamp(k * 1.1))) };
  });
  return { frames, ms: lasts * 1000 };
}

export function homeFilm({ gap, home, small, size }) {
  const lasts = 0.62;
  const frames = filmed(lasts, (t) => {
    const k = clamp(t / lasts);
    const { x, y } = mix(gap, home, smooth(k));
    return { x: x + 18 * Math.sin(Math.PI * k), y, size: size + (small - size) * k };
  });
  return { frames, ms: lasts * 1000 };
}
