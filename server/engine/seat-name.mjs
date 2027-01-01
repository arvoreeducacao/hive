import { seatNameNote } from "./protocol.mjs";

export function nameOnTheWay({ name, nameless = false, told = "", keep = () => {} } = {}) {
  let said = told === name;
  return {
    forgotten() {
      if (!nameless || !said) return;
      said = false;
      keep("");
    },
    note() {
      if (!nameless || said) return "";
      said = true;
      keep(name);
      return seatNameNote(name);
    },
  };
}
