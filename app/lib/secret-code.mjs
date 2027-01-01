import { FILL_FIELDS } from "./secret-items.mjs";

export const ONE_TIME_CODE = "one-time code";
export const CODE_LEAST = 4;
export const CODE_MOST = 8;

export function codeSize(asked) {
  const size = Number(asked);
  return Number.isInteger(size) && size >= CODE_LEAST && size <= CODE_MOST ? size : 0;
}

const couldBeCode = (name) => name === ONE_TIME_CODE || !Object.hasOwn(FILL_FIELDS, name);

export function fieldsToAsk(names, spots) {
  const fields = [];
  for (const [at, spot] of spots.entries()) {
    const name = names[at];
    const whole = Number.isInteger(spot.joins) ? fields.find((one) => one.at === spot.joins) : null;
    if (whole?.code && couldBeCode(name)) {
      whole.name = ONE_TIME_CODE;
      continue;
    }
    const boxes = couldBeCode(name) ? codeSize(spot.boxes) : 0;
    const code = boxes || (name === ONE_TIME_CODE ? codeSize(spot.room) : 0);
    fields.push({ name, said: spot.said, host: spot.host, at, ...(code ? { code } : {}) });
  }
  return fields;
}
