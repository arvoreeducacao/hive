export const systemSwipesBack = ({ userAgent = "", platform = "", maxTouchPoints = 0 } = {}) => /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);

const TAP_REACH = 10;
const TAP_MS = 500;

export const isTap = (from, to) => Boolean(from && to) && to.at - from.at < TAP_MS && Math.hypot(to.x - from.x, to.y - from.y) < TAP_REACH;
